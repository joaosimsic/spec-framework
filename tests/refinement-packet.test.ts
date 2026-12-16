import { describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { ok, type Result } from "../src/core/result"
import { EvidenceLabelSummaryFactory, type GeneratedSpec } from "../src/spec"
import { PacketPresenter } from "../src/refinement/packet-presenter"
import { WorkbenchPacketBuilder } from "../src/refinement/packet-builder"
import { SubjectAnalyzer } from "../src/refinement/subject-analyzer"
import { SubjectPreparer } from "../src/refinement/subject"
import type { CapturedView, ViewCapture } from "../src/refinement/types"

class FakeCapture implements ViewCapture {
  async capture(_url: string, outputDirectory: string): Promise<Result<CapturedView, string>> {
    await mkdir(outputDirectory, { recursive: true })
    const files: string[] = []
    for (const name of ["map.png", "node.png", "review.png"]) {
      const path = join(outputDirectory, name)
      await writeFile(path, name)
      files.push(path)
    }
    const text = join(outputDirectory, "map-text.txt")
    await writeFile(text, "Map\nArchitecture\n")
    files.push(text)
    return ok({ files })
  }
}

const fixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")

describe("refinement packet", () => {
  test("builds a blind packet from the workbench api without source payloads", async () => {
    const runDirectory = await mkdtemp(join(tmpdir(), "refinement-packet-"))
    const [subject, subjectError] = await new SubjectPreparer(runDirectory).prepare(fixture)
    expect(subjectError).toBeNull()
    if (subject === null) throw new Error("subject unavailable")
    const toolRoot = resolve(import.meta.dir, "..")
    const analyzed = await new SubjectAnalyzer(toolRoot).analyze(subject.root)
    expect(analyzed[1]).toBeNull()
    const output = join(runDirectory, "packet")
    const [packet, packetError] = await new WorkbenchPacketBuilder(
      join(toolRoot, "missing-assets"),
      new FakeCapture(),
    ).build({
      subjectRoot: subject.root,
      subjectName: subject.name,
      subjectCommit: subject.commit,
      toolRoot,
      toolCommit: "tool",
      outputDirectory: output,
    })

    expect(packetError).toBeNull()
    expect(packet?.files.some((path) => path.endsWith("architecture.json"))).toBe(true)
    expect(packet?.files.some((path) => path.endsWith("graph-depth-2.json"))).toBe(true)
    expect(packet?.files.some((path) => path.endsWith("boundaries.json"))).toBe(true)
    expect(packet?.files.some((path) => path.endsWith("lineage.json"))).toBe(true)
    expect(packet?.files.some((path) => path.endsWith("evidence-labels.json"))).toBe(true)
    expect(packet?.files.some((path) => path.endsWith("view/map.png"))).toBe(true)
    const manifest = await Bun.file(join(output, "packet.json")).text()
    expect(manifest).not.toContain(subject.root)
    expect(manifest).toContain("spec_hash")
    if (packet === null) throw new Error("packet unavailable")
    const subjectSpec = JSON.parse(
      await Bun.file(join(subject.root, "spec", "generated", "spec.gen.json")).text(),
    ) as GeneratedSpec
    const expectedSummary = EvidenceLabelSummaryFactory.summarize(subjectSpec)
    const packetSummary = JSON.parse(
      await Bun.file(join(output, "evidence-labels.json")).text(),
    ) as { data: unknown }
    expect(packetSummary.data).toEqual(expectedSummary)
    const [presented, presentError] = await PacketPresenter.present(packet)
    expect(presentError).toBeNull()
    const text = (presented?.sections ?? [])
      .map((section) => `## ${section.title}\n\n${section.text}`)
      .join("\n\n")
    expect(text).toContain("## Packet Metadata")
    expect(text).toContain("TypeScript basic")
    expect(text).toContain("- tool: tool")
    expect(text).toContain("## Flows")
    expect(text).toContain("## Directional Boundaries")
    expect(text).toContain("- endpoints:")
    expect(text).toContain("## Source-to-Sink Lineage")
    expect(text).toContain("- paths:")
    expect(text).toContain("## Evidence Labels")
    expect(text).toContain(EvidenceLabelSummaryFactory.lines(expectedSummary).join("\n"))
    expect(text).toContain("## Unknowns")
    expect(text).toContain("## Workbench text view")
    expect(text).toContain("## Coverage")
    expect(text).toContain("coverage.mapped")
    expect(text).not.toContain(subject.root)
    expect(presented?.attachments).toHaveLength(3)

    const nextOutput = join(runDirectory, "packet-next")
    const [next, nextError] = await new WorkbenchPacketBuilder(
      join(toolRoot, "missing-assets"),
      new FakeCapture(),
    ).build({
      subjectRoot: subject.root,
      subjectName: subject.name,
      subjectCommit: subject.commit,
      toolRoot,
      toolCommit: "tool",
      outputDirectory: nextOutput,
      previousDirectory: output,
    })
    expect(nextError).toBeNull()
    expect(next?.files.some((path) => path.endsWith("delta.json"))).toBe(true)
    if (next === null) throw new Error("next packet unavailable")
    const delta = JSON.parse(await Bun.file(join(nextOutput, "delta.json")).text()) as {
      changed_sections: string[]
    }
    expect(delta.changed_sections).toEqual([])
    const [nextPresented, nextPresentError] = await PacketPresenter.present(next)
    expect(nextPresentError).toBeNull()
    expect(nextPresented?.sections.some((section) => section.id === "changes")).toBe(true)
  }, 60000)
})
