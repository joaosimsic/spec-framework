import { useCallback, useEffect, useState } from "react"
import type { ApiFailure } from "../api"
import { getRuntimeCaptureFindings } from "../api"
import type { WorkbenchFinding } from "../../types"

export interface ReviewRuntimeDataState {
  findings: WorkbenchFinding[]
  loading: boolean
  failure: ApiFailure | null
  reload(): Promise<void>
}

export function useRuntimeReviewFindings(
  projectId: string | null,
  enabled: boolean,
): ReviewRuntimeDataState {
  const [findings, setFindings] = useState<WorkbenchFinding[]>([])
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<ApiFailure | null>(null)

  const reload = useCallback(async () => {
    if (projectId === null) {
      setFindings([])
      setFailure(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const [loaded, loadFailure] = await getRuntimeCaptureFindings(projectId)
    setFindings(loaded ?? [])
    setFailure(loadFailure)
    setLoading(false)
  }, [projectId])

  useEffect(() => {
    if (!enabled) return
    void reload()
  }, [enabled, reload])

  return { findings, loading, failure, reload }
}
