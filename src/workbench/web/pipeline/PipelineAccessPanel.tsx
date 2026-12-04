import { useState } from "react"
import type { PipelineAccessGroup } from "../lib/pipeline-types"

const ROW_LIMIT = 4

export function PipelineAccessPanel({
  title,
  groups,
}: {
  title: string
  groups: PipelineAccessGroup[]
}) {
  const count = groups.reduce((total, group) => total + group.rows.length, 0)
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(groups.slice(0, 1).map((group) => group.key)),
  )
  const [allRows, setAllRows] = useState<Set<string>>(new Set())

  return (
    <section className="pipeline-lane" aria-label={title}>
      <div className="pipeline-lane-heading">
        <h2>
          <span className="pipeline-dot" aria-hidden="true" />
          {title}
        </h2>
        <span>{count}</span>
      </div>
      {groups.map((group) => {
        const open = expanded.has(group.key)
        const showAll = allRows.has(group.key)
        const rows = showAll ? group.rows : group.rows.slice(0, ROW_LIMIT)
        return (
          <div key={group.key} className="channel-group">
            <button
              type="button"
              className="channel-group-header"
              aria-expanded={open}
              onClick={() => setExpanded((current) => toggle(current, group.key))}
            >
              <span className={`channel-dot channel-dot-${group.key}`} aria-hidden="true" />
              <span>{group.label}</span>
              <span className="channel-count">{group.rows.length}</span>
              <span className="channel-chevron">{open ? "⌃" : "⌄"}</span>
            </button>
            {open ? (
              <>
                <ul className="channel-rows">
                  {rows.map((row) => (
                    <li key={row.id} className="channel-row">
                      <span className="channel-row-label" title={row.label}>
                        {row.label}
                      </span>
                      <span className="channel-row-line">:{row.line}</span>
                    </li>
                  ))}
                </ul>
                {group.rows.length <= ROW_LIMIT ? null : (
                  <button
                    type="button"
                    className="channel-more"
                    onClick={() => setAllRows((current) => toggle(current, group.key))}
                  >
                    {showAll ? "Show fewer" : `+${group.rows.length - ROW_LIMIT} more · Show all`}
                  </button>
                )}
              </>
            ) : null}
          </div>
        )
      })}
    </section>
  )
}

function toggle(current: Set<string>, key: string): Set<string> {
  const next = new Set(current)
  if (next.has(key)) next.delete(key)
  else next.add(key)

  return next
}
