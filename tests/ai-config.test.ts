import { describe, expect, test } from "bun:test"
import { AiConfigLoader } from "../src/ai/config"

describe("AI config", () => {
  test("can be disabled by environment for deterministic analysis", async () => {
    const [configuration, error] = await new AiConfigLoader({ SPEC_AI_DISABLED: "1" }).load()

    expect(configuration).toBeNull()
    expect(error).toContain("disabled")
  })
})
