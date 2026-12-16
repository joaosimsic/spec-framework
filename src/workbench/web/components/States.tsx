import type { ReactNode } from "react"
import { describeFailure, type ApiFailure } from "../api"

export function LoadingState({ label }: { label: string }) {
  return (
    <div className="state-card state-loading" role="status">
      <span className="loading-mark" aria-hidden="true" />
      <p>{label}</p>
      <span className="loading-bar" aria-hidden="true" />
    </div>
  )
}

export function FailureState({
  failure,
  onRetry,
  title = "Analysis unavailable",
}: {
  failure: ApiFailure | null
  onRetry?: () => void
  title?: string
}) {
  return (
    <div className="state-card state-error" role="alert">
      <span className="state-label">Error</span>
      <h2>{title}</h2>
      <p>{describeFailure(failure)}</p>
      {onRetry === undefined ? null : (
        <button type="button" className="button button-secondary" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  )
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: { label: string; onClick(): void }
}) {
  return (
    <div className="state-card state-empty">
      <span className="state-label">Empty</span>
      <h2>{title}</h2>
      {children === undefined ? null : <p>{children}</p>}
      {action === undefined ? null : (
        <button type="button" className="button button-primary" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  )
}

export function StaleBanner({ stale }: { stale: boolean }) {
  if (!stale) return null

  return (
    <div className="stale-banner" role="status">
      <span className="severity-dot severity-warning" aria-hidden="true" />
      <span>Workspace changed after this snapshot. Results show the last generated evidence.</span>
      <span className="stale-label">Stale</span>
    </div>
  )
}
