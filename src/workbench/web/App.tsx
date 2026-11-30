import { useEffect, useRef, useState } from "react"
import { describeFailure, getSession, setCsrfToken } from "./api"
import { WorkbenchErrorBoundary } from "./components/WorkbenchErrorBoundary"
import { FindingsView } from "./views/FindingsView"
import { FlowsView } from "./views/FlowsView"
import { GapView } from "./views/GapView"
import { SystemView } from "./views/SystemView"
import { TargetView } from "./views/TargetView"
import type { WorkbenchSession } from "../types"

type ViewName = "system" | "flows" | "findings" | "target" | "gap"

const VIEW_LABELS: Record<ViewName, string> = {
  system: "System",
  flows: "Flows",
  findings: "Findings",
  target: "Target",
  gap: "Gap",
}

const VIEW_HINTS: Record<ViewName, string> = {
  system: "What exists now",
  flows: "How behavior moves",
  findings: "What looks risky",
  target: "What should exist",
  gap: "Distance to the design",
}

export function App() {
  const [session, setSession] = useState<WorkbenchSession | null>(null)
  const [view, setView] = useState<ViewName>("system")
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    void load()
  }, [])

  useEffect(() => {
    mainRef.current?.focus()
  }, [view])

  async function load(): Promise<void> {
    const [loadedSession, sessionError] = await getSession()
    if (sessionError !== null || loadedSession === null) {
      setError(describeFailure(sessionError))
      return
    }
    setCsrfToken(loadedSession.csrf_token)
    setSession(loadedSession)
    setError(null)
  }

  const views = session === null ? [] : session.views.filter(isViewName)
  const navigate = (next: string): void => {
    if (isViewName(next)) setView(next)
  }

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="app-shell">
        <aside className="rail">
          <div className="brand">
            <span className="brand-mark">sf</span>
            <div className="brand-copy">
              <strong>spec-framework</strong>
              <small>architecture console</small>
            </div>
          </div>
          <nav aria-label="Views" className="rail-nav">
            {views.map((item) => (
              <button
                type="button"
                key={item}
                aria-current={view === item ? "page" : undefined}
                className={view === item ? "rail-link rail-active" : "rail-link"}
                onClick={() => setView(item)}
              >
                <span>{VIEW_LABELS[item]}</span>
                <small>{VIEW_HINTS[item]}</small>
              </button>
            ))}
          </nav>
          {session !== null && (
            <div className="rail-status" aria-label="Session status">
              <div className="rail-status-row">
                <span>snapshot</span>
                <code>{session.snapshot_id?.slice(0, 15) ?? "none"}</code>
              </div>
              <div className="rail-status-row">
                <span>commit</span>
                <code>{session.commit.slice(0, 8) || "working"}</code>
              </div>
              {session.dirty && <span className="status-flag">dirty workspace</span>}
            </div>
          )}
        </aside>

        <div className="workspace">
          <main id="main" ref={mainRef} tabIndex={-1} className="workspace-main">
            <div aria-live="polite" aria-atomic="true" className="sr-only">
              {status}
            </div>
            {error !== null && (
              <div role="alert" className="error-panel">
                <p>{error}</p>
                <button type="button" onClick={() => setError(null)}>
                  Dismiss
                </button>
              </div>
            )}
            {session !== null && session.snapshot_id === null && view !== "target" && (
              <div className="panel notice-warn" role="status">
                <p>No generated snapshot is available. Run `spec analyze`.</p>
              </div>
            )}
            {session !== null && (
              <WorkbenchErrorBoundary key={view}>
                <ViewContent
                  view={view}
                  session={session}
                  onStatus={setStatus}
                  onError={(message) => setError(message)}
                  onNavigate={navigate}
                />
              </WorkbenchErrorBoundary>
            )}
            {session === null && error === null && <p className="empty">Loading workspace.</p>}
            {session === null && error !== null && (
              <div role="alert" className="error-panel">
                <p>{error}</p>
                <button type="button" onClick={() => void load()}>
                  Retry
                </button>
              </div>
            )}
          </main>
        </div>
      </div>
    </>
  )
}

function ViewContent({
  view,
  ...props
}: {
  view: ViewName
  session: WorkbenchSession
  onStatus(message: string): void
  onError(message: string): void
  onNavigate(view: string): void
}) {
  switch (view) {
    case "system":
      return <SystemView {...props} />
    case "flows":
      return <FlowsView {...props} />
    case "findings":
      return <FindingsView {...props} />
    case "target":
      return <TargetView {...props} />
    case "gap":
      return <GapView {...props} />
  }
}

function isViewName(value: string): value is ViewName {
  return value in VIEW_LABELS
}
