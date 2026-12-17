import { attempt } from "../core/result"

export interface ChecklistProcessGuardOptions {
  roleMemoryMb?: number
  gateMemoryMb?: number
  enabled?: boolean
  probe?: () => boolean
}

const DEFAULT_ROLE_MEMORY_MB = 6144
const DEFAULT_GATE_MEMORY_MB = 4096

export class ChecklistProcessGuard {
  readonly roleMemoryMb: number
  readonly gateMemoryMb: number
  private readonly enabled: boolean
  private readonly probe: () => boolean
  private availability: boolean | null = null

  constructor(options: ChecklistProcessGuardOptions = {}) {
    this.roleMemoryMb = options.roleMemoryMb ?? DEFAULT_ROLE_MEMORY_MB
    this.gateMemoryMb = options.gateMemoryMb ?? DEFAULT_GATE_MEMORY_MB
    this.enabled = options.enabled ?? process.env["CHECKLIST_MEMORY_GUARD"] !== "0"
    this.probe = options.probe ?? (() => this.systemdAvailable())
  }

  wrapRole(command: string[]): string[] {
    return this.wrap(command, this.roleMemoryMb)
  }

  wrapGate(command: string[]): string[] {
    return this.wrap(command, this.gateMemoryMb)
  }

  isActive(): boolean {
    if (!this.enabled) return false
    if (this.availability === null) this.availability = this.probe()
    return this.availability
  }

  private wrap(command: string[], memoryMb: number): string[] {
    if (!this.isActive()) return command
    return [
      "systemd-run",
      "--user",
      "--scope",
      "--quiet",
      "--collect",
      "-p",
      `MemoryMax=${memoryMb}M`,
      "-p",
      "MemorySwapMax=0",
      "--",
      ...command,
    ]
  }

  private systemdAvailable(): boolean {
    const result = attempt(() =>
      Bun.spawnSync(
        [
          "systemd-run",
          "--user",
          "--scope",
          "--quiet",
          "--collect",
          "-p",
          "MemoryMax=64M",
          "--",
          "true",
        ],
        { stdin: "ignore", stdout: "ignore", stderr: "ignore" },
      ),
    )
    if (result[1] !== null || result[0] === null) return false
    return result[0].exitCode === 0
  }
}
