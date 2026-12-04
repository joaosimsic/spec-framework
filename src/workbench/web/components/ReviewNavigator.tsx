import { useEffect, useMemo, useRef, useState } from "react"
import type { WorkbenchSystemNode, WorkbenchTargetDesign } from "../../types"
import { ReviewPresentation } from "../lib/review-presentation"
import { ReviewQueueModel } from "../lib/review-queue"
import type { ReviewQueue, ReviewRow, ReviewSelection } from "../lib/review-types"

const GROUP_LIMIT = 5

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
  const [query, setQuery] = useState("")
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const searchRef = useRef<HTMLInputElement>(null)
  const rows = useMemo(
    () => ReviewQueueModel.search(ReviewPresentation.rows(queue, nodes, design), query),
    [queue, nodes, design, query],
  )
  const searching = query.trim() !== ""

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKeyDown)

    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <aside className="navigator review-navigator" aria-label="Review queue">
      <div className="navigator-header review-header">
        <h2 className="navigator-project">Review</h2>
        <label className="search-field">
          <SearchIcon />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search queue"
            aria-label="Search queue"
            onChange={(event) => setQuery(event.target.value)}
          />
          <kbd>⌘K</kbd>
        </label>
      </div>
      <div className="navigator-scroll review-queue">
        <QueueGroup
          title="Proposals"
          rows={rows.filter((row) => row.selection.kind === "proposal")}
          selection={selection}
          expanded={searching || expanded.has("proposal")}
          onExpand={() => setExpanded((current) => new Set([...current, "proposal"]))}
          onSelect={onSelect}
        />
        <QueueGroup
          title="Gaps"
          rows={rows.filter((row) => row.selection.kind === "gap")}
          selection={selection}
          expanded={searching || expanded.has("gap")}
          onExpand={() => setExpanded((current) => new Set([...current, "gap"]))}
          onSelect={onSelect}
        />
        <QueueGroup
          title="Findings"
          rows={rows.filter((row) => row.selection.kind === "finding")}
          selection={selection}
          expanded={searching || expanded.has("finding")}
          onExpand={() => setExpanded((current) => new Set([...current, "finding"]))}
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
  expanded,
  onExpand,
  onSelect,
}: {
  title: string
  rows: ReviewRow[]
  selection: ReviewSelection | null
  expanded: boolean
  onExpand(): void
  onSelect(selection: ReviewSelection): void
}) {
  const visible = expanded ? rows : rows.slice(0, GROUP_LIMIT)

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
          {visible.map((row) => {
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
      {expanded || rows.length <= GROUP_LIMIT ? null : (
        <button type="button" className="queue-more" onClick={onExpand}>
          +{rows.length - GROUP_LIMIT} more {title.toLowerCase()}
        </button>
      )}
    </section>
  )
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9.1 9.1L12 12" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}
