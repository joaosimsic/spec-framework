import { describe, expect, test } from "bun:test"
import { ChecklistProcessGuard } from "../src/checklist"

describe("checklist process guard", () => {
  test("wraps role and gate commands in memory-limited user scopes", () => {
    const guard = new ChecklistProcessGuard({
      enabled: true,
      probe: () => true,
      roleMemoryMb: 2048,
      gateMemoryMb: 1024,
    })
    const role = guard.wrapRole(["setsid", "opencode", "run"])
    expect(role.slice(0, 5)).toEqual(["systemd-run", "--user", "--scope", "--quiet", "--collect"])
    expect(role).toContain("MemoryMax=2048M")
    expect(role).toContain("MemorySwapMax=0")
    expect(role.at(-3)).toBe("setsid")
    const gate = guard.wrapGate(["setsid", "bun", "test"])
    expect(gate).toContain("MemoryMax=1024M")
    expect(gate.at(-3)).toBe("setsid")
  })

  test("falls back to the unwrapped command when disabled or unavailable", () => {
    const disabled = new ChecklistProcessGuard({ enabled: false, probe: () => true })
    expect(disabled.wrapRole(["echo", "ok"])).toEqual(["echo", "ok"])
    const unavailable = new ChecklistProcessGuard({ enabled: true, probe: () => false })
    expect(unavailable.wrapGate(["echo", "ok"])).toEqual(["echo", "ok"])
  })

  test("kills an over-limit child without affecting the host when systemd-run is available", async () => {
    const guard = new ChecklistProcessGuard({ enabled: true, roleMemoryMb: 128 })
    if (!guard.isActive()) return
    const child = Bun.spawn(
      guard.wrapRole([
        "setsid",
        "python3",
        "-c",
        "data = bytearray(300 * 1024 * 1024); print(len(data))",
      ]),
      { stdin: "ignore", stdout: "pipe", stderr: "pipe" },
    )
    const [exitCode] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    expect(exitCode).not.toBe(0)
  })
})
