import { fail, ok, type Result } from "../../../core/result"
import { EvidenceLabels } from "../../../evidence"
import type {
  WorkbenchCaptureInput,
  WorkbenchCaptureObservationLink,
  WorkbenchCaptureScenario,
  WorkbenchCaptureSessionSummary,
} from "../../types"
import { HumanLabel } from "./human-label"

export type RunSelection = { kind: "scenario"; id: string } | { kind: "session"; id: string }

export const RUN_HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
] as const

export interface RunActionState {
  enabled: boolean
  reason: string | null
}

export interface HttpInputDraft {
  method: string
  url: string
  headers: string
  body: string
}

export interface QueueInputDraft {
  topic: string
  headers: string
  body: string
}

export interface RunSelectionResolution {
  scenario: WorkbenchCaptureScenario | null
  session: WorkbenchCaptureSessionSummary | null
}

export class RunModel {
  static resolve(
    scenarios: WorkbenchCaptureScenario[],
    sessions: WorkbenchCaptureSessionSummary[],
    selection: RunSelection | null,
  ): RunSelectionResolution {
    if (selection === null) return { scenario: scenarios[0] ?? null, session: null }
    if (selection.kind === "session") {
      const session = sessions.find((item) => item.id === selection.id) ?? null
      if (session === null) return { scenario: scenarios[0] ?? null, session: null }
      return {
        scenario: scenarios.find((item) => item.id === session.scenario_id) ?? null,
        session,
      }
    }
    return {
      scenario: scenarios.find((item) => item.id === selection.id) ?? null,
      session: null,
    }
  }

  static launchState(
    scenario: WorkbenchCaptureScenario,
    sessions: WorkbenchCaptureSessionSummary[],
    hasSnapshot: boolean,
  ): RunActionState {
    if (!hasSnapshot) {
      return { enabled: false, reason: "Analyze the repository before launching capture." }
    }
    if (
      sessions.some((session) => session.scenario_id === scenario.id && session.status === "active")
    ) {
      return { enabled: false, reason: "A capture session is already active for this scenario." }
    }
    return { enabled: true, reason: null }
  }

  static inputState(
    scenario: WorkbenchCaptureScenario | null,
    status: string | null,
    integrity: string,
    adapter: "cli" | "http" | "queue",
  ): RunActionState {
    if (integrity !== "valid") {
      return { enabled: false, reason: "Capture artifacts could not be verified." }
    }
    if (status !== "active") return { enabled: false, reason: "This session is not active." }
    if (scenario === null) {
      return { enabled: false, reason: "The scenario declaration is unavailable." }
    }
    if (!scenario.adapters.includes(adapter)) {
      return { enabled: false, reason: `The scenario does not declare the ${adapter} adapter.` }
    }
    return { enabled: true, reason: null }
  }

  static stopState(status: string | null): RunActionState {
    if (status !== "active") return { enabled: false, reason: "This session is not active." }
    return { enabled: true, reason: null }
  }

  static promoteState(status: string | null, integrity: string): RunActionState {
    if (integrity !== "valid") {
      return { enabled: false, reason: "Only verified capture artifacts can be promoted." }
    }
    if (status === "active") {
      return { enabled: false, reason: "Stop the session before promotion." }
    }
    return { enabled: true, reason: null }
  }

  static cliInput(value: string): Result<WorkbenchCaptureInput, string> {
    if (value.length === 0) return fail("Enter a CLI input.")
    return ok({ adapter: "cli", input: value })
  }

  static httpInput(draft: HttpInputDraft): Result<WorkbenchCaptureInput, string> {
    const method = draft.method.trim().toUpperCase()
    if (!(RUN_HTTP_METHODS as readonly string[]).includes(method)) {
      return fail("Choose an HTTP method.")
    }
    const url = draft.url.trim()
    if (url === "") return fail("Enter a request URL.")
    const headers = RunModel.parseHeaders(draft.headers)
    if (headers[1] !== null) return fail(headers[1])
    if (draft.body !== "" && (method === "GET" || method === "HEAD")) {
      return fail(`${method} requests cannot include a body.`)
    }
    const request: Record<string, unknown> = { method, url }
    if (headers[0] !== null) request["headers"] = headers[0]
    if (draft.body !== "") request["body"] = draft.body
    return ok({ adapter: "http", request })
  }

  static queueInput(draft: QueueInputDraft): Result<WorkbenchCaptureInput, string> {
    const topic = draft.topic.trim()
    if (topic === "") return fail("Enter an event topic.")
    if (topic.length > 256) return fail("Event topic exceeds 256 characters.")
    if (RunModel.containsControl(topic)) return fail("Event topic contains control characters.")
    const headers = RunModel.parseHeaders(draft.headers, "Event headers")
    if (headers[1] !== null) return fail(headers[1])
    if (new TextEncoder().encode(draft.body).length > 65536) {
      return fail("Event body exceeds 65536 bytes.")
    }
    const event: Record<string, unknown> = { topic }
    if (headers[0] !== null) event["headers"] = headers[0]
    if (draft.body !== "") event["body"] = draft.body
    return ok({ adapter: "queue", event })
  }

  static allowsBody(method: string): boolean {
    const normalized = method.toUpperCase()
    return normalized !== "GET" && normalized !== "HEAD"
  }

  static statusLabel(status: string | null): string {
    switch (status) {
      case "active":
        return "Active"
      case "completed":
        return "Completed"
      case "stopped":
        return "Stopped"
      case "failed":
        return "Failed"
      default:
        return "Unverified"
    }
  }

  static integrityLabel(integrity: string): string {
    if (integrity === "valid") return "Artifacts intact"
    if (integrity === "tampered") return "Artifacts tampered"
    return "Artifacts missing"
  }

  static integrityTone(integrity: string): "ok" | "warning" | "danger" {
    if (integrity === "valid") return "ok"
    return integrity === "tampered" ? "danger" : "warning"
  }

  static stalenessLabel(staleness: string): string {
    if (staleness === "current") return "Current snapshot"
    if (staleness === "stale") return "Older snapshot"
    return "Snapshot unknown"
  }

  static stalenessTone(staleness: string): "ok" | "warning" {
    return staleness === "current" ? "ok" : "warning"
  }

  static sessionTitle(
    session: WorkbenchCaptureSessionSummary,
    scenarios: WorkbenchCaptureScenario[],
  ): string {
    const scenario = scenarios.find((item) => item.id === session.scenario_id)
    return scenario === undefined ? "Undeclared scenario capture" : scenario.name
  }

  static sessionSubtitle(session: WorkbenchCaptureSessionSummary): string {
    const parts = [
      RunModel.statusLabel(session.status),
      `${session.observation_count} observation${session.observation_count === 1 ? "" : "s"}`,
    ]
    if (session.integrity !== "valid") parts.push(RunModel.integrityLabel(session.integrity))
    if (session.staleness !== "current") parts.push(RunModel.stalenessLabel(session.staleness))
    return parts.join(" · ")
  }

  static formatCommand(scenario: WorkbenchCaptureScenario): string {
    return [scenario.command, ...scenario.args].map(RunModel.quoteArgument).join(" ")
  }

  static adapterLabel(adapter: string): string {
    if (adapter === "http") return "HTTP"
    if (adapter === "cli") return "CLI"
    if (adapter === "queue") return "Queue"
    return adapter
  }

  static readinessLabel(scenario: WorkbenchCaptureScenario): string {
    switch (scenario.readiness.kind) {
      case "log":
        return `Log marker: ${scenario.readiness.target}`
      case "tcp":
        return `TCP ready: ${scenario.readiness.target}`
      case "http":
        return `HTTP ready: ${scenario.readiness.target}`
    }
  }

  static networkLabel(scenario: WorkbenchCaptureScenario): string {
    const allowlist = scenario.sandbox.network_allowlist
    return allowlist.length === 0 ? "Loopback only" : allowlist.join(", ")
  }

  static confidenceLabel(confidence: string): string {
    return EvidenceLabels.displayConfidence(confidence)
  }

  static unknownLabel(unknown: string): string {
    return HumanLabel.unknown(unknown)
  }

  static linkLabels(link: WorkbenchCaptureObservationLink): string[] {
    return [...new Set([...link.entry_point_labels, ...link.component_labels])]
  }

  static stepKindLabel(kind: string): string {
    switch (kind) {
      case "call":
        return "Call"
      case "branch":
        return "Branch"
      case "state":
        return "State"
      case "data_access":
        return "Data access"
      case "sink_crossing":
        return "Sink crossing"
      case "result":
        return "Result"
      case "error":
        return "Error"
      default:
        return "Unknown"
    }
  }

  static resultLabel(status: string): string {
    if (status === "ok") return "Succeeded"
    if (status === "error") return "Failed"
    return "Unknown outcome"
  }

  private static parseHeaders(
    value: string,
    label = "Request headers",
  ): Result<Record<string, string> | null, string> {
    if (value.trim() === "") return ok(null)
    let parsed: unknown
    try {
      parsed = JSON.parse(value) as unknown
    } catch {
      return fail(`${label} must be valid JSON.`)
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return fail(`${label} must be a JSON object with string values.`)
    }
    const headers: Record<string, string> = {}
    for (const [name, item] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof item !== "string") {
        return fail(`${label} must be a JSON object with string values.`)
      }
      headers[name] = item
    }
    return ok(headers)
  }

  private static containsControl(value: string): boolean {
    for (const character of value) {
      const code = character.codePointAt(0) ?? 0
      if (code < 32 || code === 127) return true
    }
    return false
  }

  private static quoteArgument(argument: string): string {
    return /^[A-Za-z0-9_./:=@+-]+$/.test(argument) ? argument : JSON.stringify(argument)
  }
}
