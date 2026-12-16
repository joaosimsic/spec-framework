import { useCallback, useEffect, useState } from "react"
import type { ApiFailure } from "../api"
import { getCaptureScenarios, getCaptureSessions } from "../api"
import type { WorkbenchCaptureScenario, WorkbenchCaptureSessionSummary } from "../../types"

export interface RunDataState {
  scenarios: WorkbenchCaptureScenario[]
  scenariosLoading: boolean
  scenariosFailure: ApiFailure | null
  sessions: WorkbenchCaptureSessionSummary[]
  sessionsLoading: boolean
  sessionsFailure: ApiFailure | null
  reloadScenarios(): Promise<void>
  reloadSessions(): Promise<void>
}

export function useRunData(projectId: string | null, enabled: boolean): RunDataState {
  const [scenarios, setScenarios] = useState<WorkbenchCaptureScenario[]>([])
  const [scenariosLoading, setScenariosLoading] = useState(false)
  const [scenariosFailure, setScenariosFailure] = useState<ApiFailure | null>(null)
  const [sessions, setSessions] = useState<WorkbenchCaptureSessionSummary[]>([])
  const [sessionsLoading, setSessionsLoading] = useState(false)
  const [sessionsFailure, setSessionsFailure] = useState<ApiFailure | null>(null)

  const reloadScenarios = useCallback(async () => {
    if (projectId === null) {
      setScenarios([])
      setScenariosFailure(null)
      setScenariosLoading(false)
      return
    }
    setScenariosLoading(true)
    const [loaded, failure] = await getCaptureScenarios(projectId)
    setScenarios(loaded ?? [])
    setScenariosFailure(failure)
    setScenariosLoading(false)
  }, [projectId])

  const reloadSessions = useCallback(async () => {
    if (projectId === null) {
      setSessions([])
      setSessionsFailure(null)
      setSessionsLoading(false)
      return
    }
    setSessionsLoading(true)
    const [loaded, failure] = await getCaptureSessions(projectId)
    setSessions(loaded ?? [])
    setSessionsFailure(failure)
    setSessionsLoading(false)
  }, [projectId])

  useEffect(() => {
    if (!enabled) return
    void reloadScenarios()
    void reloadSessions()
  }, [enabled, reloadScenarios, reloadSessions])

  return {
    scenarios,
    scenariosLoading,
    scenariosFailure,
    sessions,
    sessionsLoading,
    sessionsFailure,
    reloadScenarios,
    reloadSessions,
  }
}
