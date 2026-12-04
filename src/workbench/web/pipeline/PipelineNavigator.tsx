import { useEffect, useMemo, useRef, useState } from "react"
import type { PipelineItem } from "../lib/pipeline-types"
import { PipelineModel } from "../lib/pipeline-model"

const GROUP_LIMIT = 5

export function PipelineNavigator({
  projectName,
  items,
  selectedId,
  onSelect,
}: {
  projectName: string
  items: PipelineItem[]
  selectedId: string | null
  onSelect(id: string): void
}) {
  const [query, setQuery] = useState("")
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const searchRef = useRef<HTMLInputElement>(null)
  const filtered = useMemo(() => PipelineModel.filter(items, query), [items, query])
  const groups = useMemo(() => PipelineModel.grouped(filtered), [filtered])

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
    <aside className="navigator pipeline-navigator" aria-label="Pipeline navigator">
      <div className="navigator-header">
        <h2 className="navigator-project">{projectName}</h2>
        <label className="search-field">
          <SearchIcon />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search pipelines"
            aria-label="Search pipelines"
            onChange={(event) => setQuery(event.target.value)}
          />
          <kbd>⌘K</kbd>
        </label>
      </div>
      <div className="navigator-scroll pipeline-list">
        <div className="queue-heading pipeline-heading">
          <h3>Pipelines</h3>
          <span>{filtered.length}</span>
        </div>
        {groups.map((group) => {
          const isCollapsed = collapsed.has(group.key)
          const expandedGroup = expanded.has(group.key) || query.trim() !== ""
          const rows = expandedGroup ? group.items : group.items.slice(0, GROUP_LIMIT)
          return (
            <section key={group.key} className="pipeline-group" aria-label={group.label}>
              <button
                type="button"
                className="pipeline-group-header"
                aria-expanded={!isCollapsed}
                onClick={() => setCollapsed((current) => toggle(current, group.key))}
              >
                <span>{group.label}</span>
                <span className="pipeline-group-count">{group.items.length}</span>
                <span className="pipeline-group-chevron">{isCollapsed ? "›" : "⌄"}</span>
              </button>
              {isCollapsed ? null : (
                <ul className="pipeline-rows">
                  {rows.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={
                          item.id === selectedId
                            ? "pipeline-row pipeline-row-selected"
                            : "pipeline-row"
                        }
                        aria-current={item.id === selectedId ? "true" : undefined}
                        onClick={() => onSelect(item.id)}
                      >
                        <span className="pipeline-row-title">{item.label}</span>
                        <span className="pipeline-row-count">{item.capabilityCount}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {isCollapsed || expandedGroup || group.items.length <= GROUP_LIMIT ? null : (
                <button
                  type="button"
                  className="pipeline-more"
                  onClick={() => setExpanded((current) => new Set([...current, group.key]))}
                >
                  +{group.items.length - GROUP_LIMIT} more {group.label.toLowerCase()} flows
                </button>
              )}
            </section>
          )
        })}
      </div>
    </aside>
  )
}

function toggle(current: Set<string>, key: string): Set<string> {
  const next = new Set(current)
  if (next.has(key)) next.delete(key)
  else next.add(key)

  return next
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9.1 9.1L12 12" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}
