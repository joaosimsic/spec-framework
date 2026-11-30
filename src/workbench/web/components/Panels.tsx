import type { ReactNode } from "react"
import type { ApiFailure } from "../api"
import { describeFailure } from "../api"

export function ViewHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <header className="view-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description === undefined ? null : <p className="view-description">{description}</p>}
      </div>
      {actions === undefined ? null : <div className="view-actions">{actions}</div>}
    </header>
  )
}

export function SummaryGrid({
  items,
}: {
  items: Array<{ label: string; value: string | number; tone?: "muted" | "warn" }>
}) {
  return (
    <dl className="summary-grid">
      {items.map((item) => (
        <div
          key={item.label}
          className={`summary-item${item.tone === undefined ? "" : ` summary-${item.tone}`}`}
        >
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function EmptyPanel({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: { label: string; onClick(): void }
}) {
  return (
    <section className="empty-state panel">
      <h2>{title}</h2>
      <div className="empty-body">{children}</div>
      {action === undefined ? null : (
        <button type="button" className="button-primary" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </section>
  )
}

export function LoadingPanel({ label }: { label: string }) {
  return (
    <div className="panel panel-muted" role="status">
      {label}
    </div>
  )
}

export function FailurePanel({
  failure,
  onRetry,
  actionLabel = "Retry",
}: {
  failure: ApiFailure | null
  onRetry?: () => void
  actionLabel?: string
}) {
  return (
    <div className="panel notice-warn" role="alert">
      <p>{describeFailure(failure)}</p>
      {onRetry !== undefined && (
        <button type="button" onClick={onRetry}>
          {actionLabel}
        </button>
      )}
    </div>
  )
}

export function DetailSection({
  title,
  children,
  count,
}: {
  title: string
  children: ReactNode
  count?: number
}) {
  return (
    <section className="detail-section">
      <h3>
        {title}
        {count === undefined ? null : <span className="count">{count}</span>}
      </h3>
      {children}
    </section>
  )
}

export function Chip({ children, tone }: { children: ReactNode; tone?: "accent" | "muted" }) {
  return <span className={`chip${tone === undefined ? "" : ` chip-${tone}`}`}>{children}</span>
}
