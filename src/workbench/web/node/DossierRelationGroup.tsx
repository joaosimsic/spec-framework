import { useState } from "react"
import type { DossierRelationGroup } from "./NodeDossierModel"

export function DossierRelationGroupView({
  group,
  expanded,
  onToggle,
}: {
  group: DossierRelationGroup
  expanded: boolean
  onToggle(): void
}) {
  const [showAll, setShowAll] = useState(false)
  const rows = showAll ? group.rows : group.rows.slice(0, 5)

  return (
    <section className={group.lowSignal ? "relation-group relation-group-low" : "relation-group"}>
      <button
        type="button"
        className="relation-group-header"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span className={`relation-tag relation-tag-${group.key.split(":")[0]}`}>
          {group.label}
        </span>
        <span className="relation-group-direction">{group.direction}</span>
        <span className="relation-group-count">{group.count}</span>
        <span className="relation-group-chevron">{expanded ? "⌃" : "⌄"}</span>
      </button>
      {expanded ? (
        <>
          <ul className="relation-list">
            {rows.map((row) => (
              <li key={`${row.id}-${row.direction}`} className="relation-row">
                <span className="relation-row-direction">
                  {row.direction === "out" ? "→" : "←"}
                </span>
                <span>{row.otherLabel}</span>
              </li>
            ))}
          </ul>
          {group.rows.length <= 5 || showAll ? null : (
            <button
              type="button"
              className="relation-group-hidden"
              onClick={() => setShowAll(true)}
            >
              +{group.rows.length - 5} more
            </button>
          )}
        </>
      ) : (
        <p className="relation-group-hidden">{group.count} hidden</p>
      )}
    </section>
  )
}
