import { useCallback, useEffect, useRef, useState } from "react"
import { attempt } from "../../../core/result"
import {
  attachChecklistRun,
  cancelChecklistRun,
  getChecklistRun,
  getChecklistRuns,
  startChecklistRun,
  unblockChecklistItem,
  type ApiFailure,
} from "../api"
import type { WorkbenchChecklistRunDetail, WorkbenchChecklistRunSummary } from "../../types"

export interface ChecklistDataState {
  runs: WorkbenchChecklistRunSummary[]
  selectedRunId: string | null
  detail: WorkbenchChecklistRunDetail | null
  failure: ApiFailure | null
  loading: boolean
  busy: boolean
  select(runId: string): void
  start(): Promise<void>
  attach(runId: string): Promise<void>
  cancel(runId: string): Promise<void>
  unblock(runId: string, item: string): Promise<void>
  refresh(): Promise<void>
}

export function useChecklistData(active: boolean): ChecklistDataState {
  const [runs, setRuns] = useState<WorkbenchChecklistRunSummary[]>([])
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null)
  const [detail, setDetail] = useState<WorkbenchChecklistRunDetail | null>(null)
  const [failure, setFailure] = useState<ApiFailure | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selectedRunId

  const loadRuns = useCallback(async (): Promise<void> => {
    const [loaded, loadError] = await getChecklistRuns()
    if (loadError !== null || loaded === null) {
      setFailure(loadError)
      return
    }
    setRuns(loaded)
    const current = selectedRef.current
    if (current === null || !loaded.some((run) => run.run_id === current)) {
      setSelectedRunId(loaded[0]?.run_id ?? null)
    }
  }, [])

  const loadDetail = useCallback(async (runId: string, silent = false): Promise<void> => {
    if (!silent) setLoading(true)
    const [loaded, loadError] = await getChecklistRun(runId)
    if (selectedRef.current !== runId) return
    setDetail(loaded)
    setFailure(loaded === null ? loadError : null)
    if (!silent) setLoading(false)
  }, [])

  const refresh = useCallback(async (): Promise<void> => {
    await loadRuns()
    const current = selectedRef.current
    if (current !== null) await loadDetail(current, true)
  }, [loadRuns, loadDetail])

  useEffect(() => {
    if (!active) return
    setLoading(true)
    void loadRuns().then(() => setLoading(false))
    const timer = window.setInterval(() => {
      void loadRuns()
    }, 2000)
    return () => window.clearInterval(timer)
  }, [active, loadRuns])

  useEffect(() => {
    if (!active || selectedRunId === null) {
      setDetail(null)
      return
    }
    setDetail(null)
    void loadDetail(selectedRunId)
    const timer = window.setInterval(() => {
      void loadDetail(selectedRunId, true)
    }, 1200)
    const source = new EventSource(
      `/api/v1/checklist/runs/${encodeURIComponent(selectedRunId)}/events`,
    )
    source.onmessage = (event) => {
      const parsed = attempt(() => JSON.parse(event.data) as unknown)
      if (parsed[1] !== null || parsed[0] === null) return
      const next = parsed[0] as WorkbenchChecklistRunDetail
      if (selectedRef.current !== selectedRunId) return
      setDetail(next)
      setFailure(null)
    }
    return () => {
      window.clearInterval(timer)
      source.close()
    }
  }, [active, selectedRunId, loadDetail])

  async function start(): Promise<void> {
    setBusy(true)
    const [started, startError] = await startChecklistRun()
    setBusy(false)
    if (startError !== null || started === null) {
      setFailure(startError)
      return
    }
    setDetail(started)
    setSelectedRunId(started.run.run_id)
    await loadRuns()
  }

  async function attach(runId: string): Promise<void> {
    setBusy(true)
    const [updated, attachError] = await attachChecklistRun(runId)
    setBusy(false)
    if (attachError !== null || updated === null) {
      setFailure(attachError)
      return
    }
    setFailure(null)
    setDetail(updated)
    await loadRuns()
  }

  async function cancel(runId: string): Promise<void> {
    setBusy(true)
    const [updated, cancelError] = await cancelChecklistRun(runId)
    setBusy(false)
    if (cancelError !== null || updated === null) {
      setFailure(cancelError)
      return
    }
    setFailure(null)
    setDetail(updated)
    await loadRuns()
  }

  async function unblock(runId: string, item: string): Promise<void> {
    setBusy(true)
    const [updated, unblockError] = await unblockChecklistItem(runId, item)
    setBusy(false)
    if (unblockError !== null || updated === null) {
      setFailure(unblockError)
      return
    }
    setFailure(null)
    setDetail(updated)
    await loadRuns()
  }

  return {
    runs,
    selectedRunId,
    detail,
    failure,
    loading,
    busy,
    select: setSelectedRunId,
    start,
    attach,
    cancel,
    unblock,
    refresh,
  }
}
