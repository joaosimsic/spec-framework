import { useEffect, useState } from "react"
import { getProjectSourceRange } from "../api"
import type { WorkbenchSourceFile } from "../../types"

interface SnippetState {
  source: WorkbenchSourceFile | null
  error: boolean
  loading: boolean
}

const cache = new Map<string, WorkbenchSourceFile>()

export function SourceSnippet({
  projectId,
  file,
  line,
}: {
  projectId: string
  file: string
  line: number
}) {
  const start = Math.max(1, line - 2)
  const end = line + 2
  const key = `${projectId}\u0000${file}\u0000${start}\u0000${end}`
  const [state, setState] = useState<SnippetState>(() => {
    const cached = cache.get(key)

    return { source: cached ?? null, error: false, loading: cached === undefined }
  })
  useEffect(() => {
    const cached = cache.get(key)
    if (cached !== undefined) {
      setState({ source: cached, error: false, loading: false })
      return
    }
    let active = true
    setState({ source: null, error: false, loading: true })
    void getProjectSourceRange(projectId, file, start, end).then(([source, failure]) => {
      if (!active) return
      if (failure !== null || source === null) {
        setState({ source: null, error: true, loading: false })
        return
      }
      cache.set(key, source)
      setState({ source, error: false, loading: false })
    })

    return () => {
      active = false
    }
  }, [file, key, projectId, start, end])

  if (state.loading) return <p className="source-snippet-state">Loading context.</p>
  if (state.error || state.source === null) {
    return <p className="source-snippet-state">Source context is unavailable.</p>
  }
  const lines = state.source.text.split(/\r?\n/)

  return (
    <div className="source-snippet" aria-label={`${file} source context`}>
      {lines.map((text, index) => {
        const number =
          state.source?.start_line === undefined ? start + index : state.source.start_line + index

        return (
          <div
            key={number}
            className={
              number === line
                ? "source-snippet-line source-snippet-line-focus"
                : "source-snippet-line"
            }
          >
            <span className="source-snippet-number" aria-hidden="true">
              {number}
            </span>
            <code>{text || " "}</code>
          </div>
        )
      })}
    </div>
  )
}
