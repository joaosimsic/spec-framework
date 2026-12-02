import { attemptAsync, type RefinementUsage } from "@spec-framework/cli/plugin"
import type { PluginInput } from "./compat"

type Client = PluginInput["client"]

interface UsageTotals {
  input_tokens: number
  output_tokens: number
  reasoning_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  cost: number
}

const ZERO: UsageTotals = {
  input_tokens: 0,
  output_tokens: 0,
  reasoning_tokens: 0,
  cache_read_tokens: 0,
  cache_write_tokens: 0,
  cost: 0,
}

export class RefinementUsageReader {
  private readonly sessions = new Map<string, UsageTotals>()
  private readonly totals = new Map<string, UsageTotals>()

  constructor(private readonly client: Client) {}

  async capture(runId: string, sessionID: string): Promise<RefinementUsage | null> {
    const previous = this.totals.get(runId) ?? ZERO
    let total = await this.captureTotal(sessionID)
    if (total === null) return null
    let delta = this.subtract(total, previous)
    if (this.hasUsage(delta) === false) {
      await Bun.sleep(250)
      this.sessions.clear()
      total = await this.captureTotal(sessionID)
      if (total === null) return null
      delta = this.subtract(total, previous)
    }
    this.totals.set(runId, total)

    return { ...delta, duration_ms: 0 }
  }

  private async captureTotal(sessionID: string): Promise<UsageTotals | null> {
    const [sessions, sessionsError] = await attemptAsync(() => this.descendants(sessionID))
    if (sessionsError !== null || sessions === null) return null
    let total = { ...ZERO }
    for (const id of sessions) {
      const [usage] = await attemptAsync(() => this.sessionUsage(id))
      if (usage === null) continue
      total = this.add(total, usage)
    }

    return total
  }

  private hasUsage(value: UsageTotals): boolean {
    return (
      value.input_tokens > 0 ||
      value.output_tokens > 0 ||
      value.reasoning_tokens > 0 ||
      value.cache_read_tokens > 0 ||
      value.cache_write_tokens > 0 ||
      value.cost > 0
    )
  }

  private async descendants(sessionID: string): Promise<string[]> {
    const pending = [sessionID]
    const seen = new Set<string>()
    const values: string[] = []
    for (let index = 0; index < pending.length; index++) {
      const id = pending[index]
      if (id === undefined || seen.has(id)) continue
      seen.add(id)
      const [response, error] = await attemptAsync(() =>
        this.client.session.children({ path: { id } }),
      )
      if (error !== null || response === null) continue
      const data = this.payload(response)
      if (!Array.isArray(data)) continue
      for (const item of data) {
        const child = this.sessionId(item)
        if (child === null || seen.has(child)) continue
        values.push(child)
        pending.push(child)
      }
    }

    return values
  }

  private async sessionUsage(sessionID: string): Promise<UsageTotals> {
    const cached = this.sessions.get(sessionID)
    if (cached !== undefined) return cached
    const [response, error] = await attemptAsync(() =>
      this.client.session.messages({ path: { id: sessionID } }),
    )
    if (error !== null || response === null) return { ...ZERO }
    const data = this.payload(response)
    if (!Array.isArray(data)) return { ...ZERO }
    const usage = data.reduce((total, item) => this.add(total, this.messageUsage(item)), {
      ...ZERO,
    })
    this.sessions.set(sessionID, usage)

    return usage
  }

  private messageUsage(value: unknown): UsageTotals {
    if (!this.isRecord(value) || !this.isRecord(value["info"])) return { ...ZERO }
    const info = value["info"]
    if (info["role"] !== "assistant") return { ...ZERO }
    const tokens = this.isRecord(info["tokens"]) ? info["tokens"] : {}
    const cache = this.isRecord(tokens["cache"]) ? tokens["cache"] : {}

    return {
      input_tokens: this.number(tokens["input"]),
      output_tokens: this.number(tokens["output"]),
      reasoning_tokens: this.number(tokens["reasoning"]),
      cache_read_tokens: this.number(cache["read"]),
      cache_write_tokens: this.number(cache["write"]),
      cost: this.number(info["cost"]),
    }
  }

  private payload(value: unknown): unknown {
    if (!this.isRecord(value)) return null

    return value["data"] ?? value
  }

  private sessionId(value: unknown): string | null {
    if (!this.isRecord(value) || typeof value["id"] !== "string") return null

    return value["id"]
  }

  private add(left: UsageTotals, right: UsageTotals): UsageTotals {
    return {
      input_tokens: left.input_tokens + right.input_tokens,
      output_tokens: left.output_tokens + right.output_tokens,
      reasoning_tokens: left.reasoning_tokens + right.reasoning_tokens,
      cache_read_tokens: left.cache_read_tokens + right.cache_read_tokens,
      cache_write_tokens: left.cache_write_tokens + right.cache_write_tokens,
      cost: left.cost + right.cost,
    }
  }

  private subtract(left: UsageTotals, right: UsageTotals): UsageTotals {
    return {
      input_tokens: Math.max(0, left.input_tokens - right.input_tokens),
      output_tokens: Math.max(0, left.output_tokens - right.output_tokens),
      reasoning_tokens: Math.max(0, left.reasoning_tokens - right.reasoning_tokens),
      cache_read_tokens: Math.max(0, left.cache_read_tokens - right.cache_read_tokens),
      cache_write_tokens: Math.max(0, left.cache_write_tokens - right.cache_write_tokens),
      cost: Math.max(0, left.cost - right.cost),
    }
  }

  private number(value: unknown): number {
    return typeof value === "number" && Number.isFinite(value) ? value : 0
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
