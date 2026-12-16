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
}

export interface CaptureLaunchGrant {
  scenario_id: string
  token: string
  expires_at: string
}

export interface CaptureLaunchReceipt {
  id: string
  scenario_id: string
  status: "active" | "stopped"
  backend: string
  started_at: string
  stopped_at: string | null
}
