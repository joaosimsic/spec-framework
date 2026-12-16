import { useCallback, useEffect, useState } from "react"
import type { ApiFailure } from "../api"
import { getCaptureOverlay } from "../api"
import type { WorkbenchCaptureOverlay } from "../../types"

export interface CaptureOverlayDataState {
  overlay: WorkbenchCaptureOverlay | null
  loading: boolean
  failure: ApiFailure | null
  reload(): Promise<void>
}

export function useRuntimeCaptureOverlay(
  projectId: string | null,
  snapshotId: string | null,
  enabled: boolean,
  selectedSessionId: string | null,
): CaptureOverlayDataState {
  const [overlay, setOverlay] = useState<WorkbenchCaptureOverlay | null>(null)
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<ApiFailure | null>(null)

  const reload = useCallback(async () => {
    if (projectId === null) {
      setOverlay(null)
      setFailure(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const [loaded, loadFailure] = await getCaptureOverlay(projectId, selectedSessionId)
    setOverlay(loaded)
    setFailure(loadFailure)
    setLoading(false)
  }, [projectId, selectedSessionId])

  useEffect(() => {
    if (!enabled) return
    void reload()
  }, [enabled, reload, snapshotId])

  return { overlay, loading, failure, reload }
}
