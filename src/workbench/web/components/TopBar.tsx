import type { ReactNode } from "react"

export function TopBar({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}) {
  return (
    <header className="top-bar">
      <div className="top-bar-title">
        <h1>{title}</h1>
        {subtitle === undefined ? null : (
          <p className="top-bar-subtitle" title={subtitle}>
            {subtitle}
          </p>
        )}
      </div>
      {actions === undefined ? null : <div className="top-bar-actions">{actions}</div>}
    </header>
  )
}

export function AnalyzeButton({ running, onClick }: { running: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      className="button button-primary top-bar-analyze"
      disabled={running}
      onClick={onClick}
    >
      <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
        <path d="M5.5 1.5v8M1.5 5.5h8" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      {running ? "Analyzing" : "Analyze"}
    </button>
  )
}
