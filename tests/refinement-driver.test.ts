import { describe, expect, test } from "bun:test"
import { ok, type RefinementPhase, type RefinementService } from "../src/plugin"
import {
  AutonomousRefinementDriver,
  type RoleSessionHost,
} from "../plugin/opencode/src/autonomous-driver"

interface SessionRecord {
  id: string
  agent: string | null
  removed: boolean
}

class FakeSessions implements RoleSessionHost {
  readonly records: SessionRecord[] = []
  private next = 0

  constructor(private readonly onPrompt: (sessionID: string) => void) {}

  async create(_title: string) {
    this.next++
    const record = { id: `SESSION-${this.next}`, agent: null, removed: false }
    this.records.push(record)
    return { id: record.id }
  }

  async switchAgent(sessionID: string, agent: string) {
    const record = this.records.find((entry) => entry.id === sessionID)
    if (record !== undefined) record.agent = agent
  }

  async prompt(sessionID: string, _text: string) {
    this.onPrompt(sessionID)
  }

  async wait(_sessionID: string) {}

  async remove(sessionID: string) {
    const record = this.records.find((entry) => entry.id === sessionID)
    if (record !== undefined) record.removed = true
  }
}

function status(runId: string, phase: RefinementPhase): unknown {
  return {
    run_id: runId,
    phase,
    revision: 0,
    max_revisions: null,
    attempt: 1,
    max_gate_retries: 1,
    verification_retries: 0,
    max_verification_retries: 1,
    accepted_revision: 0,
    subject_name: "subject",
    subject_commit: "subject-commit",
    tool_base_commit: "tool-commit",
    actionable: 1,
    blockers: 0,
    majors: 1,
    minors: 0,
    criteria: {},
    gate_failures: 0,
    deferred_issues: [],
    worktree: "/tmp/worktree",
    report_path: null,
    diff_path: null,
    finalized: phase === "finished",
  }
}

function fakeService(initial: RefinementPhase, advance: (agent: string) => RefinementPhase) {
  let phase = initial
  let stoppedMessage: string | null = null
  const service = {
    async status(runId: string) {
      return ok(status(runId, phase))
    },
    async gate() {
      phase = "verify-blind"
      return ok(status("RUN-driver", phase))
    },
    async finish(runId: string) {
      phase = "finished"
      return ok(status(runId, phase))
    },
    async stop(_runId: string, message: string) {
      stoppedMessage = message
      phase = "failed"
      return ok(status("RUN-driver", phase))
    },
  } as unknown as RefinementService

  return {
    service,
    setPhase(next: RefinementPhase) {
      phase = next
    },
    advance(agent: string) {
      phase = advance(agent)
    },
    stoppedMessage: () => stoppedMessage,
  }
}

describe("autonomous refinement driver", () => {
  test("runs each role in a fresh session, gates deterministically, and finalizes", async () => {
    const phases: Record<string, RefinementPhase> = {
      "spec-blind-reader": "judge",
      "spec-judge": "refiner",
      "spec-refiner": "reviser",
      "spec-reviser": "gated",
    }
    const judgments: RefinementPhase[] = ["refiner", "passed"]
    let judgeCalls = 0
    const fake = fakeService("blind", (agent) => {
      if (agent === "spec-judge") {
        const next = judgments[judgeCalls] ?? "passed"
        judgeCalls++
        return next
      }
      return phases[agent] ?? "failed"
    })
    const sessions = new FakeSessions((sessionID) => {
      const record = sessions.records.find((entry) => entry.id === sessionID)
      if (record?.agent !== null && record?.agent !== undefined) {
        fake.advance(record.agent)
      }
    })
    const driver = new AutonomousRefinementDriver(fake.service, sessions)
    const [finished, error] = await driver.run("RUN-driver")

    expect(error).toBeNull()
    expect(fake.stoppedMessage()).toBeNull()
    expect(finished?.phase).toBe("finished")
    expect(sessions.records.map((record) => record.agent)).toEqual([
      "spec-blind-reader",
      "spec-judge",
      "spec-refiner",
      "spec-reviser",
      "spec-blind-reader",
      "spec-judge",
    ])
    expect(sessions.records.every((record) => record.removed)).toBe(true)
    expect(new Set(sessions.records.map((record) => record.id)).size).toBe(6)
    expect(fake.stoppedMessage()).toBeNull()
  })

  test("stops after two fresh role sessions fail to advance the phase", async () => {
    const fake = fakeService("blind", () => "blind")
    const sessions = new FakeSessions(() => {})
    const driver = new AutonomousRefinementDriver(fake.service, sessions)
    const [stopped, error] = await driver.run("RUN-driver")

    expect(error).toBeNull()
    expect(stopped?.phase).toBe("failed")
    expect(sessions.records).toHaveLength(2)
    expect(sessions.records.every((record) => record.removed)).toBe(true)
    expect(fake.stoppedMessage()).toContain("without advancing phase blind")
  })
})
