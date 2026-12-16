import type { IrFinding } from "../analysis"
import type {
  RuntimeCaptureIntegrity,
  RuntimeCaptureManifest,
  RuntimeCaptureObservationLink,
  RuntimeCaptureScenario,
  RuntimeCaptureSession,
  RuntimeCaptureStaleness,
  RuntimeObservation,
  RuntimeSandboxFailure,
  RuntimeSessionStatus,
} from "../runtime"

export type CaptureLaunchFailureKind =
  "not_found" | "invalid" | "forbidden" | "conflict" | "unavailable"

export interface CaptureLaunchFailure {
  kind: CaptureLaunchFailureKind
  message: string
}

export class CaptureLaunchFailureFactory {
  static notFound(message: string): CaptureLaunchFailure {
    return { kind: "not_found", message }
  }

  static invalid(message: string): CaptureLaunchFailure {
    return { kind: "invalid", message }
  }

  static forbidden(message: string): CaptureLaunchFailure {
    return { kind: "forbidden", message }
  }

  static conflict(message: string): CaptureLaunchFailure {
    return { kind: "conflict", message }
  }

  static unavailable(message: string): CaptureLaunchFailure {
    return { kind: "unavailable", message }
  }

  static fromSandbox(failure: RuntimeSandboxFailure): CaptureLaunchFailure {
    if (failure.code === "unavailable") {
      return CaptureLaunchFailureFactory.unavailable(failure.message)
    }
    if (failure.code === "invalid") {
      return CaptureLaunchFailureFactory.invalid(failure.message)
    }
    return CaptureLaunchFailureFactory.conflict(failure.message)
  }
}

export interface CaptureLaunchGrant {
  scenario_id: string
  token: string
  expires_at: string
}

export interface CaptureLaunchReceipt {
  id: string
  scenario_id: string
  status: RuntimeSessionStatus
  backend: string
  started_at: string
  stopped_at: string | null
}

export type CaptureScenarioSummary = RuntimeCaptureScenario

export interface CaptureSessionSummary {
  id: string
  scenario_id: string
  status: RuntimeSessionStatus | null
  integrity: RuntimeCaptureIntegrity
  staleness: RuntimeCaptureStaleness
  observation_count: number
  reasons: string[]
}

export interface CaptureSessionDetail {
  id: string
  scenario_id: string
  integrity: RuntimeCaptureIntegrity
  staleness: RuntimeCaptureStaleness
  reasons: string[]
  session: RuntimeCaptureSession | null
  observations: RuntimeObservation[]
  manifest: RuntimeCaptureManifest | null
  links: RuntimeCaptureObservationLink[]
  findings: IrFinding[]
}
