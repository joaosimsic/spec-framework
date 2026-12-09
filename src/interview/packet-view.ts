import { createHash } from "node:crypto"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { PresentedPacket, PresentedPacketSection } from "../refinement"
import type {
  InterviewPacketManifest,
  InterviewPacketSection,
  InterviewPacketSectionView,
} from "./types"

const MAX_SECTION_BYTES = 24 * 1024
const MAX_FETCH_BYTES = 24 * 1024

interface ServedSections {
  version: 1
  sections: string[]
}

interface StoredSection {
  id: string
  title: string
  text: string
  required: boolean
}

export class InterviewPacketView {
  constructor(
    private readonly directory: string,
    private readonly receipt = "served.json",
  ) {}

  manifestPath(): string {
    return join(this.directory, "manifest.json")
  }

  private sectionPath(id: string): string {
    return join(this.directory, `${id}.txt`)
  }

  private servedPath(): string {
    return join(this.directory, this.receipt)
  }

  async ensure(packet: PresentedPacket): Promise<Result<InterviewPacketManifest, string>> {
    const current = await this.manifest()
    if (current[1] === null && current[0] !== null) return current
    return this.write(packet)
  }

  async manifest(): Promise<Result<InterviewPacketManifest, string>> {
    const [text, readError] = await attemptAsync(() => Bun.file(this.manifestPath()).text())
    if (readError !== null || text === null) return fail("packet view is unavailable")
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null || !this.isManifest(parsed)) {
      return fail("packet view manifest is invalid")
    }
    return ok(parsed)
  }

  async read(
    ids: string[],
    maximumBytes = MAX_FETCH_BYTES,
  ): Promise<Result<InterviewPacketSectionView[], string>> {
    const manifest = await this.manifest()
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet view is unavailable")
    }
    const byId = new Map(manifest[0].sections.map((section) => [section.id, section]))
    const selected: InterviewPacketSection[] = []
    for (const id of ids) {
      const section = byId.get(id)
      if (section === undefined) return fail(`unknown packet section: ${id}`)
      selected.push(section)
    }
    const total = selected.reduce((sum, section) => sum + section.bytes, 0)
    if (total > maximumBytes) {
      return fail(`packet section batch is too large: ${total} bytes; request fewer sections`)
    }
    const views: InterviewPacketSectionView[] = []
    for (const section of selected) {
      const [text, readError] = await attemptAsync(() =>
        Bun.file(this.sectionPath(section.id)).text(),
      )
      if (readError !== null || text === null) {
        return fail(`packet section is unavailable: ${section.id}`)
      }
      if (InterviewPacketView.hash(text) !== section.hash) {
        return fail(`packet section changed after presentation: ${section.id}`)
      }
      views.push({ id: section.id, title: section.title, text, bytes: section.bytes })
    }
    return ok(views)
  }

  async markRead(ids: string[]): Promise<Result<string[], string>> {
    const manifest = await this.manifest()
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet view is unavailable")
    }
    const known = new Set(manifest[0].sections.map((section) => section.id))
    for (const id of ids) {
      if (!known.has(id)) return fail(`unknown packet section: ${id}`)
    }
    const served = await this.served()
    if (served[1] !== null || served[0] === null) {
      return fail(served[1] ?? "packet read receipt is unavailable")
    }
    const merged = [...new Set([...served[0], ...ids])].sort()
    const written = await this.writeJson(this.servedPath(), { version: 1, sections: merged })
    if (written[1] !== null) return fail(written[1])
    return ok(merged)
  }

  async served(): Promise<Result<string[], string>> {
    const [text, readError] = await attemptAsync(() => Bun.file(this.servedPath()).text())
    if (readError !== null || text === null) return ok([])
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null || !this.isServed(parsed)) {
      return fail("packet read receipt is invalid")
    }
    return ok(parsed.sections)
  }

  static build(packet: PresentedPacket): {
    manifest: InterviewPacketManifest
    sections: StoredSection[]
  } {
    const sections = packet.sections.flatMap((section) => this.split(section))
    const manifestSections: InterviewPacketSection[] = sections.map((section) => ({
      id: section.id,
      title: section.title,
      bytes: Buffer.byteLength(section.text, "utf-8"),
      hash: this.hash(section.text),
      required: section.required,
    }))
    const manifest: InterviewPacketManifest = {
      version: 1,
      hash: this.hash(
        JSON.stringify({
          version: 1,
          sections: manifestSections.map((section) => ({
            id: section.id,
            title: section.title,
            bytes: section.bytes,
            hash: section.hash,
            required: section.required,
          })),
        }),
      ),
      total_bytes: manifestSections.reduce((sum, section) => sum + section.bytes, 0),
      sections: manifestSections,
    }
    return { manifest, sections }
  }

  private async write(packet: PresentedPacket): Promise<Result<InterviewPacketManifest, string>> {
    const built = InterviewPacketView.build(packet)
    const manifest = built.manifest
    const stored = built.sections
    const created = await attemptAsync(() => mkdir(this.directory, { recursive: true }))
    if (created[1] !== null) return fail("packet view directory is unavailable")
    for (const section of stored) {
      const written = await attemptAsync(() =>
        Bun.write(this.sectionPath(section.id), section.text),
      )
      if (written[1] !== null || written[0] === 0) {
        return fail(`packet section was not written: ${section.id}`)
      }
    }
    const view = stored.map((section) => `## ${section.title}\n\n${section.text}`).join("\n\n")
    const viewWritten = await attemptAsync(() =>
      Bun.write(join(this.directory, "view.txt"), `${view}\n`),
    )
    if (viewWritten[1] !== null || viewWritten[0] === 0) {
      return fail("packet view was not written")
    }
    const manifestWritten = await this.writeJson(this.manifestPath(), manifest)
    if (manifestWritten[1] !== null) return fail(manifestWritten[1])
    const receiptWritten = await this.writeJson(this.servedPath(), { version: 1, sections: [] })
    if (receiptWritten[1] !== null) return fail(receiptWritten[1])
    return ok(manifest)
  }

  private static split(section: PresentedPacketSection): StoredSection[] {
    const parts = this.splitText(section.text)
    return parts.map((text, index) => ({
      id: parts.length === 1 ? section.id : `${section.id}-${index + 1}`,
      title:
        parts.length === 1 ? section.title : `${section.title} (part ${index + 1}/${parts.length})`,
      text,
      required: section.required,
    }))
  }

  private static splitText(text: string): string[] {
    if (Buffer.byteLength(text, "utf-8") <= MAX_SECTION_BYTES) return [text]
    const parts: string[] = []
    let lines: string[] = []
    let bytes = 0
    for (const line of text.split("\n")) {
      const chunks = this.splitLine(line)
      for (const chunk of chunks) {
        const size = Buffer.byteLength(chunk, "utf-8") + (lines.length === 0 ? 0 : 1)
        if (lines.length > 0 && bytes + size > MAX_SECTION_BYTES) {
          parts.push(lines.join("\n"))
          lines = []
          bytes = 0
        }
        lines.push(chunk)
        bytes += lines.length === 1 ? Buffer.byteLength(chunk, "utf-8") : size
      }
    }
    if (lines.length > 0) parts.push(lines.join("\n"))
    return parts.length === 0 ? ["- none"] : parts
  }

  private static splitLine(line: string): string[] {
    if (Buffer.byteLength(line, "utf-8") <= MAX_SECTION_BYTES) return [line]
    const chunks: string[] = []
    let current: string[] = []
    let bytes = 0
    for (const character of line) {
      const size = Buffer.byteLength(character, "utf-8")
      if (current.length > 0 && bytes + size > MAX_SECTION_BYTES) {
        chunks.push(current.join(""))
        current = []
        bytes = 0
      }
      current.push(character)
      bytes += size
    }
    if (current.length > 0) chunks.push(current.join(""))
    return chunks
  }

  private static hash(value: string): string {
    return createHash("sha256").update(value, "utf-8").digest("hex")
  }

  private async writeJson(path: string, value: unknown): Promise<Result<true, string>> {
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(value, null, 2)}\n`),
    )
    if (writeError !== null || written === 0) return fail(writeError ?? "write failed")
    return ok(true)
  }

  private isManifest(value: unknown): value is InterviewPacketManifest {
    if (!this.isRecord(value)) return false
    if (value["version"] !== 1 || typeof value["hash"] !== "string") return false
    if (typeof value["total_bytes"] !== "number" || !Array.isArray(value["sections"])) return false
    return value["sections"].every((section) => this.isSection(section))
  }

  private isSection(value: unknown): value is InterviewPacketSection {
    return (
      this.isRecord(value) &&
      typeof value["id"] === "string" &&
      typeof value["title"] === "string" &&
      typeof value["bytes"] === "number" &&
      typeof value["hash"] === "string" &&
      typeof value["required"] === "boolean"
    )
  }

  private isServed(value: unknown): value is ServedSections {
    return (
      this.isRecord(value) &&
      value["version"] === 1 &&
      Array.isArray(value["sections"]) &&
      value["sections"].every((section) => typeof section === "string")
    )
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
