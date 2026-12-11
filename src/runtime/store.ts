import { createHash } from "node:crypto"
import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { RuntimeEvidence } from "./types"

export class RuntimeStore {
  static path(root: string): string {
    return join(root, ".spec", "runtime", "latest", "runtime.json")
  }

  static fingerprint(evidence: RuntimeEvidence): string {
    return createHash("sha256").update(JSON.stringify(evidence), "utf8").digest("hex")
  }

  static async read(root: string): Promise<Result<RuntimeEvidence | null, string>> {
    const path = this.path(root)
    const [text, readError] = await attemptAsync(async () => {
      const file = Bun.file(path)
      return (await file.exists()) ? file.text() : null
    })
    if (readError !== null || text === null) {
      return readError === null ? ok(null) : fail(readError)
    }
    const [value, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || value === null) return fail("runtime evidence is invalid JSON")
    if (!this.isEvidence(value)) return fail("runtime evidence shape is invalid")

    return ok(value)
  }

  static async write(root: string, evidence: RuntimeEvidence): Promise<Result<string, string>> {
    const path = this.path(root)
    const written = await attemptAsync(async () => {
      await mkdir(dirname(path), { recursive: true })
      await Bun.write(path, `${JSON.stringify(evidence, null, 2)}\n`)
      return path
    })
    if (written[1] !== null || written[0] === null) {
      return fail(written[1] ?? "runtime evidence was not written")
    }

    return ok(written[0])
  }

  private static isEvidence(value: unknown): value is RuntimeEvidence {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false
    const record = value as Record<string, unknown>
    return (
      record["version"] === 1 &&
      typeof record["snapshot_id"] === "string" &&
      typeof record["source_hash"] === "string" &&
      typeof record["inventory_hash"] === "string" &&
      typeof record["scenario"] === "object" &&
      record["scenario"] !== null &&
      Array.isArray(record["files"]) &&
      Array.isArray(record["callables"]) &&
      Array.isArray(record["behavior_nodes"]) &&
      typeof record["metrics"] === "object" &&
      record["metrics"] !== null
    )
  }
}
