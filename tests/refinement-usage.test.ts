import { describe, expect, test } from "bun:test"
import type { PluginInput } from "../plugin/opencode/src/compat"
import { RefinementUsageReader } from "../plugin/opencode/src/usage"

interface FakeSession {
  id: string
}

interface FakeMessage {
  info: {
    role: string
    cost: number
    tokens: {
      input: number
      output: number
      reasoning: number
      cache: { read: number; write: number }
    }
  }
}

function message(cost: number, input: number, output: number): FakeMessage {
  return {
    info: {
      role: "assistant",
      cost,
      tokens: { input, output, reasoning: 0, cache: { read: 0, write: 0 } },
    },
  }
}

describe("refinement usage reader", () => {
  test("attributes child session usage deltas to the role being recorded", async () => {
    const children: Record<string, FakeSession[]> = {
      primary: [{ id: "blind" }],
      blind: [{ id: "explore" }],
      explore: [],
    }
    const messages: Record<string, FakeMessage[]> = {
      blind: [message(1, 10, 5)],
      explore: [message(0.5, 4, 2)],
    }
    const client = {
      session: {
        children: async ({ path }: { path: { id: string } }) => ({ data: children[path.id] ?? [] }),
        messages: async ({ path }: { path: { id: string } }) => ({ data: messages[path.id] ?? [] }),
      },
    } as unknown as PluginInput["client"]
    const reader = new RefinementUsageReader(client)
    const blind = await reader.capture("RUN-usage", "primary")
    expect(blind?.cost).toBe(1.5)
    expect(blind?.input_tokens).toBe(14)
    expect(blind?.output_tokens).toBe(7)

    children.primary = [{ id: "blind" }, { id: "judge" }]
    children.judge = []
    messages.judge = [message(2, 20, 8)]
    const judged = await reader.capture("RUN-usage", "primary")
    expect(judged?.cost).toBe(2)
    expect(judged?.input_tokens).toBe(20)
    expect(judged?.output_tokens).toBe(8)
  })

  test("retries a zero role delta once a child session reports usage", async () => {
    const children: Record<string, FakeSession[]> = {
      primary: [{ id: "blind" }],
      blind: [],
    }
    const messages: Record<string, FakeMessage[]> = {
      blind: [message(1, 10, 5)],
    }
    const client = {
      session: {
        children: async ({ path }: { path: { id: string } }) => ({ data: children[path.id] ?? [] }),
        messages: async ({ path }: { path: { id: string } }) => ({ data: messages[path.id] ?? [] }),
      },
    } as unknown as PluginInput["client"]
    const reader = new RefinementUsageReader(client)
    await reader.capture("RUN-usage-delay", "primary")

    children.primary = [{ id: "blind" }, { id: "reviser" }]
    children.reviser = []
    messages.reviser = []
    setTimeout(() => {
      messages.reviser = [message(2, 20, 8)]
    }, 100)
    const captured = await reader.capture("RUN-usage-delay", "primary")
    expect(captured?.cost).toBe(2)
    expect(captured?.input_tokens).toBe(20)
    expect(captured?.output_tokens).toBe(8)
  })
})
