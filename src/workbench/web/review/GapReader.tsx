import { ActionButton } from "../components/ActionButton"
import type { GapCard, GapDetail } from "../lib/review-types"

export function GapReader({
  detail,
  onOpenMap,
  onReviewProposals,
}: {
  detail: GapDetail
  onOpenMap(id: string): void
  onReviewProposals(): void
}) {
  return (
    <div className="review-reader gap-reader">
      <header className="reader-header">
        <span className="reader-eyebrow">Gap</span>
        <h1>{detail.title}</h1>
        <p>{detail.statement}</p>
      </header>
      <div className="comparison-grid">
        <ComparisonCard eyebrow="Derived" card={detail.derived} emptyTitle="No matching element">
          Nothing in the code provides it yet.
        </ComparisonCard>
        <ComparisonCard eyebrow="Target" card={detail.target} emptyTitle="No matching element">
          No matching design element.
        </ComparisonCard>
      </div>
      <section className="reader-card gap-explanation">
        <h2 className="card-label">Gap</h2>
        <p className="reader-card-text">{detail.guidance}</p>
        <div className="reader-actions">
          <ActionButton
            variant="primary"
            disabled={detail.derivedElementId === null}
            onClick={() => {
              if (detail.derivedElementId !== null) onOpenMap(detail.derivedElementId)
            }}
          >
            Open in Map
          </ActionButton>
          <ActionButton onClick={onReviewProposals}>Review proposals</ActionButton>
        </div>
      </section>
    </div>
  )
}

function ComparisonCard({
  eyebrow,
  card,
  emptyTitle,
  children,
}: {
  eyebrow: string
  card: GapCard | null
  emptyTitle: string
  children: string
}) {
  return (
    <section className="reader-card comparison-card">
      <h2 className="card-label">{eyebrow}</h2>
      {card === null ? (
        <>
          <h3>{emptyTitle}</h3>
          <p>{children}</p>
          <code>design/architecture.json</code>
        </>
      ) : (
        <>
          <h3>{card.label}</h3>
          <p>{card.summary}</p>
          <code>{card.path}</code>
        </>
      )}
    </section>
  )
}
