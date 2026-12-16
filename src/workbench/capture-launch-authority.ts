import { randomBytes } from "node:crypto"
import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureScenarioValidator } from "../runtime"
import { CaptureLaunchFailureFactory, type CaptureLaunchFailure } from "./capture-launch-types"

export interface CaptureLaunchAuthorityOptions {
  now?: () => number
  tokenTtlMs?: number
  maxConcurrentSessions?: number
}

export interface IssuedCaptureLaunchToken {
  token: string
  expiresAt: number
}

interface StoredLaunchToken {
  scenarioId: string
  expiresAt: number
}

export class WorkbenchCaptureLaunchAuthority {
  private readonly now: () => number
  private readonly tokenTtlMs: number
  private readonly maxConcurrentSessions: number
  private readonly tokens = new Map<string, StoredLaunchToken>()
  private readonly active = new Map<string, string>()

  constructor(options: CaptureLaunchAuthorityOptions = {}) {
    this.now = options.now ?? (() => Date.now())
    this.tokenTtlMs = options.tokenTtlMs ?? 60000
    this.maxConcurrentSessions = Math.max(1, options.maxConcurrentSessions ?? 2)
  }

  issue(scenarioId: string): Result<IssuedCaptureLaunchToken, CaptureLaunchFailure> {
    if (!RuntimeCaptureScenarioValidator.validScenarioId(scenarioId)) {
      return fail(CaptureLaunchFailureFactory.invalid("runtime capture scenario id is invalid"))
    }
    this.prune()
    const token = randomBytes(32).toString("hex")
    const expiresAt = this.now() + this.tokenTtlMs
    this.tokens.set(token, { scenarioId, expiresAt })
    return ok({ token, expiresAt })
  }

  consume(scenarioId: string, token: string): Result<true, CaptureLaunchFailure> {
    const stored = this.tokens.get(token)
    if (stored === undefined) {
      return fail(CaptureLaunchFailureFactory.forbidden("launch token is invalid or already used"))
    }
    if (stored.expiresAt <= this.now()) {
      this.tokens.delete(token)
      return fail(CaptureLaunchFailureFactory.forbidden("launch token has expired"))
    }
    if (stored.scenarioId !== scenarioId) {
      return fail(
        CaptureLaunchFailureFactory.forbidden("launch token is not valid for this scenario"),
      )
    }
    this.tokens.delete(token)
    return ok(true)
  }

  acquire(scenarioId: string, sessionId: string): Result<true, CaptureLaunchFailure> {
    if ([...this.active.values()].includes(scenarioId)) {
      return fail(
        CaptureLaunchFailureFactory.conflict(
          `scenario ${scenarioId} already has an active capture session`,
        ),
      )
    }
    if (this.active.size >= this.maxConcurrentSessions) {
      return fail(
        CaptureLaunchFailureFactory.conflict("capture concurrency limit has been reached"),
      )
    }
    if (this.active.has(sessionId)) {
      return fail(CaptureLaunchFailureFactory.conflict("capture session id is already active"))
    }
    this.active.set(sessionId, scenarioId)
    return ok(true)
  }

  release(sessionId: string): boolean {
    return this.active.delete(sessionId)
  }

  activeCount(): number {
    return this.active.size
  }

  activeSessionIds(): string[] {
    return [...this.active.keys()].sort()
  }

  private prune(): void {
    const current = this.now()
    for (const [token, stored] of this.tokens) {
      if (stored.expiresAt <= current) this.tokens.delete(token)
    }
  }
}
