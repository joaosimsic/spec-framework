import { describe, expect, test } from "bun:test"
import { RefinementUsageReader, type UsageSessionSource } from "../plugin/opencode/src/usage"

interface FakeSessionInfo {
  id: string
  cost: number
  tokens: {
    input: number
    output: number
    reasoning: number
    cache: { read: number; write: number }
  }
}

function session(cost: number, input: number, output: number): FakeSessionInfo {
  return {
    id: "session",
    cost,
    tokens: { input, output, reasoning: 0, cache: { read: 0, write: 0 } },
  }
}

describe("refinement usage reader", () => {
  test("attributes child session usage deltas to the role being recorded", async () => {
    const children: Record<string, FakeSessionInfo[]> = {
      primary: [{ ...session(1, 10, 5), id: "blind" }],
      blind: [{ ...session(0.5, 4, 2), id: "explore" }],
      explore: [],
    }
    const source = {
      list: async ({ parentID }: { parentID: string }) => ({
        data: children[parentID] ?? [],
      }),
    } as unknown as UsageSessionSource
    const reader = new RefinementUsageReader(source)
    const blind = await reader.capture("RUN-usage", "primary")
    expect(blind?.cost).toBe(1.5)
    expect(blind?.input_tokens).toBe(14)
    expect(blind?.output_tokens).toBe(7)

    children.primary = [
      { ...session(1, 10, 5), id: "blind" },
      { ...session(2, 20, 8), id: "judge" },
    ]
    children.judge = []
    const judged = await reader.capture("RUN-usage", "primary")
    expect(judged?.cost).toBe(2)
    expect(judged?.input_tokens).toBe(20)
    expect(judged?.output_tokens).toBe(8)
  })

  test("retries a zero role delta once a child session reports usage", async () => {
    const reviser = { ...session(0, 0, 0), id: "reviser" }
    const children: Record<string, FakeSessionInfo[]> = {
      primary: [{ ...session(1, 10, 5), id: "blind" }],
      blind: [],
      reviser: [],
    }
    const source = {
      list: async ({ parentID }: { parentID: string }) => ({
        data: children[parentID] ?? [],
      }),
    } as unknown as UsageSessionSource
    const reader = new RefinementUsageReader(source)
    await reader.capture("RUN-usage-delay", "primary")

    children.primary = [{ ...session(1, 10, 5), id: "blind" }, reviser]
    setTimeout(() => {
      reviser.cost = 2
      reviser.tokens.input = 20
      reviser.tokens.output = 8
    }, 100)
    const captured = await reader.capture("RUN-usage-delay", "primary")
    expect(captured?.cost).toBe(2)
    expect(captured?.input_tokens).toBe(20)
    expect(captured?.output_tokens).toBe(8)
  })
})
