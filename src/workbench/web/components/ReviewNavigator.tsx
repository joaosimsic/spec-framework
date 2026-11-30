import type { WorkbenchSystemNode, WorkbenchTargetDesign } from "../../types"
import type { ReviewQueue, ReviewSelection } from "../lib/review"
import { ReviewPresentation } from "../lib/review"

export function ReviewNavigator({
  queue,
  selection,
  nodes,
  design,
  onSelect,
}: {
  queue: ReviewQueue
  selection: ReviewSelection | null
  nodes: WorkbenchSystemNode[]
  design: WorkbenchTargetDesign
  onSelect(selection: ReviewSelection): void
}) {
  const rows = ReviewPresentation.rows(queue, nodes, design)

  return (
    <aside className="navigator review-navigator" aria-label="Review queue">
      <div className="navigator-header review-header">
        <h2 className="navigator-project">Review</h2>
      </div>
      <div className="navigator-scroll review-queue">
        <QueueGroup
          title="Proposals"
          rows={rows.filter((row) => row.selection.kind === "proposal")}
          selection={selection}
          onSelect={onSelect}
        />
        <QueueGroup
          title="Gaps"
          rows={rows.filter((row) => row.selection.kind === "gap")}
          selection={selection}
          onSelect={onSelect}
        />
        <QueueGroup
          title="Findings"
          rows={rows.filter((row) => row.selection.kind === "finding")}
          selection={selection}
          onSelect={onSelect}
        />
      </div>
    </aside>
  )
}

function QueueGroup({
  title,
  rows,
  selection,
  onSelect,
}: {
  title: string
  rows: ReturnType<typeof ReviewPresentation.rows>
  selection: ReviewSelection | null
  onSelect(selection: ReviewSelection): void
}) {
  return (
    <section className="queue-group" aria-label={title}>
      <div className="queue-heading">
        <h3>{title}</h3>
        <span>{rows.length}</span>
      </div>
      {rows.length === 0 ? (
        <p className="queue-empty">None.</p>
      ) : (
        <ul className="queue-list">
          {rows.map((row) => {
            const selected =
              selection?.kind === row.selection.kind && selection.id === row.selection.id
            return (
              <li key={`${row.selection.kind}-${row.selection.id}`}>
                <button
                  type="button"
                  className={selected ? "queue-row queue-row-selected" : "queue-row"}
                  aria-current={selected ? "true" : undefined}
                  onClick={() => onSelect(row.selection)}
                >
                  <span className="queue-title">{row.title}</span>
                  <span className="queue-subtitle">{row.subtitle}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
