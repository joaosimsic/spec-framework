import {
  attemptAsync,
  fail,
  ok,
  type RefinementUsage,
  type Result,
} from "@spec-framework/cli/plugin"

interface UsageTotals {
  input_tokens: number
  output_tokens: number
  reasoning_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  cost: number
}

interface UsageSessionInfo {
  id: string
  cost?: number
  tokens?: {
    input?: number
    output?: number
    reasoning?: number
    cache?: {
      read?: number
      write?: number
    }
  }
}

export interface UsageSessionSource {
  get?(input: { sessionID: string }): Promise<UsageSessionInfo>
  list(input: { parentID: string; limit?: number; cursor?: string }): Promise<{
    data: readonly UsageSessionInfo[]
    cursor?: {
      next?: string | null
    }
  }>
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
  private readonly totals = new Map<string, UsageTotals>()

  constructor(private readonly session: UsageSessionSource) {}

  async capture(runId: string, sessionID: string): Promise<RefinementUsage | null> {
    const previous = this.totals.get(runId) ?? ZERO
    let total = await this.captureTotal(sessionID)
    if (total === null) return null
    let delta = this.subtract(total, previous)
    if (this.hasUsage(delta) === false) {
      await Bun.sleep(250)
      total = await this.captureTotal(sessionID)
      if (total === null) return null
      delta = this.subtract(total, previous)
    }
    this.totals.set(runId, total)

    return { ...delta, duration_ms: 0 }
  }

  private async captureTotal(sessionID: string): Promise<UsageTotals | null> {
    const descendants = await this.descendants(sessionID)
    const own = await this.own(sessionID)
    let total = { ...ZERO }
    if (own !== null) total = this.add(total, this.usageOf(own))
    for (const session of descendants) {
      total = this.add(total, this.usageOf(session))
    }

    return total
  }

  private async own(sessionID: string): Promise<UsageSessionInfo | null> {
    const get = this.session.get
    if (get === undefined) return null
    const [session, error] = await attemptAsync(() => get({ sessionID }))
    if (error !== null || session === null) return null
    return session
  }

  private async descendants(sessionID: string): Promise<UsageSessionInfo[]> {
    const pending = [sessionID]
    const seen = new Set<string>([sessionID])
    const values: UsageSessionInfo[] = []
    for (let index = 0; index < pending.length; index++) {
      const id = pending[index]
      if (id === undefined) continue
      const [children, error] = await this.children(id)
      if (error !== null) continue
      for (const child of children) {
        if (seen.has(child.id)) continue
        seen.add(child.id)
        values.push(child)
        pending.push(child.id)
      }
    }

    return values
  }

  private async children(sessionID: string): Promise<Result<UsageSessionInfo[], string>> {
    const values: UsageSessionInfo[] = []
    let cursor: string | undefined
    do {
      const [page, error] = await attemptAsync(() =>
        this.session.list({
          parentID: sessionID,
          limit: 100,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      )
      if (error !== null) return fail(error)
      values.push(...page.data)
      cursor = page.cursor?.next ?? undefined
    } while (cursor !== undefined)

    return ok(values)
  }

  private usageOf(session: UsageSessionInfo): UsageTotals {
    const tokens = session.tokens ?? {}
    const cache = tokens.cache ?? {}

    return {
      input_tokens: this.number(tokens.input),
      output_tokens: this.number(tokens.output),
      reasoning_tokens: this.number(tokens.reasoning),
      cache_read_tokens: this.number(cache.read),
      cache_write_tokens: this.number(cache.write),
      cost: this.number(session.cost),
    }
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
}
