import { useCallback, useEffect, useState } from "react"
import type { ApiFailure } from "../api"
import { getProjectSnapshotHistory, getSnapshotComparison } from "../api"
import type { WorkbenchSnapshotComparison, WorkbenchSnapshotHistory } from "../../types"

export interface SnapshotHistoryState {
  history: WorkbenchSnapshotHistory | null
  loading: boolean
  failure: ApiFailure | null
  reload(): Promise<void>
}

export function useSnapshotHistory(
  projectId: string | null,
  snapshotId: string | null,
  enabled: boolean,
): SnapshotHistoryState {
  const [history, setHistory] = useState<WorkbenchSnapshotHistory | null>(null)
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<ApiFailure | null>(null)

  const reload = useCallback(async () => {
    if (projectId === null) {
      setHistory(null)
      setFailure(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const [loaded, loadFailure] = await getProjectSnapshotHistory(projectId)
    setHistory(loaded)
    setFailure(loadFailure)
    setLoading(false)
  }, [projectId])

  useEffect(() => {
    if (!enabled) return
    void reload()
  }, [enabled, reload, snapshotId])

  return { history, loading, failure, reload }
}

export interface SnapshotComparisonState {
  comparison: WorkbenchSnapshotComparison | null
  loading: boolean
  failure: ApiFailure | null
  reload(): Promise<void>
}

export function useSnapshotComparison(
  projectId: string | null,
  fromId: string | null,
  toId: string | null,
): SnapshotComparisonState {
  const [comparison, setComparison] = useState<WorkbenchSnapshotComparison | null>(null)
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<ApiFailure | null>(null)

  const reload = useCallback(async () => {
    if (projectId === null || fromId === null || toId === null) {
      setComparison(null)
      setFailure(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const [loaded, loadFailure] = await getSnapshotComparison(projectId, fromId, toId)
    setComparison(loaded)
    setFailure(loadFailure)
    setLoading(false)
  }, [projectId, fromId, toId])

  useEffect(() => {
    void reload()
  }, [reload])

  return { comparison, loading, failure, reload }
}
