import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { InterviewPacketView } from "../src/interview"
import type { PresentedPacket } from "../src/refinement"

function largePacket(text: string): PresentedPacket {
  return {
    version: 1,
    sections: [
      { id: "relations", title: "Relations", text, required: true },
      { id: "findings", title: "Findings", text: "finding", required: true },
    ],
  }
}

describe("interview packet view", () => {
  test("splits oversized sections and freezes the manifest", async () => {
    const packet = largePacket("x".repeat(60 * 1024))
    const built = InterviewPacketView.build(packet)
    expect(built.manifest.sections.length).toBeGreaterThan(1)
    for (const section of built.manifest.sections) {
      expect(section.bytes).toBeLessThanOrEqual(24 * 1024)
    }
    expect(built.manifest.sections.filter((section) => section.required)).toHaveLength(
      built.sections.length,
    )

    const directory = await mkdtemp(join(tmpdir(), "interview-view-"))
    const view = new InterviewPacketView(directory)
    const [manifest, manifestError] = await view.ensure(packet)
    expect(manifestError).toBeNull()
    expect(manifest?.hash).toBe(built.manifest.hash)
    const [read, readError] = await view.read([built.manifest.sections[0]?.id ?? ""])
    expect(readError).toBeNull()
    expect(read?.[0]?.text.length).toBeGreaterThan(0)
    const [served, servedError] = await view.markRead([built.manifest.sections[0]?.id ?? ""])
    expect(servedError).toBeNull()
    expect(served).toEqual([built.manifest.sections[0]?.id ?? ""])

    const [same] = await view.ensure(largePacket("y".repeat(60 * 1024)))
    expect(same?.hash).toBe(manifest?.hash)
  })

  test("changes the hash when section text changes", () => {
    const first = InterviewPacketView.build(largePacket("a"))
    const second = InterviewPacketView.build(largePacket("b"))
    expect(first.manifest.hash).not.toBe(second.manifest.hash)
  })

  test("rejects a batch above the fetch budget", async () => {
    const packet: PresentedPacket = {
      version: 1,
      sections: [
        { id: "a", title: "A", text: "a".repeat(7000), required: true },
        { id: "b", title: "B", text: "b".repeat(7000), required: true },
      ],
    }
    const directory = await mkdtemp(join(tmpdir(), "interview-view-"))
    const view = new InterviewPacketView(directory)
    await view.ensure(packet)
    const [read, error] = await view.read(["a", "b"], 8000)
    expect(read).toBeNull()
    expect(error).toContain("too large")
  })
})
