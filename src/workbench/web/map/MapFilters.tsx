import { MAP_KINDS } from "../lib/map-filter"

const LABELS: Record<(typeof MAP_KINDS)[number], string> = {
  system: "System",
  subsystem: "Subsystem",
  component: "Component",
  interface: "Interface",
  data_store: "Data store",
  external_system: "External system",
}

export function MapFilters({
  visibleKinds,
  onToggle,
}: {
  visibleKinds: Set<string>
  onToggle(kind: string): void
}) {
  return (
    <details className="filter-menu">
      <summary className="button button-secondary">
        <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
          <path d="M1.5 3h8M3 5.5h5M4.5 8h2" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        Filter
      </summary>
      <div className="filter-popover">
        <p className="filter-heading">Show</p>
        {MAP_KINDS.map((kind) => (
          <label key={kind} className="filter-option">
            <input
              type="checkbox"
              checked={visibleKinds.has(kind)}
              onChange={() => onToggle(kind)}
            />
            <span className={`kind-dot kind-dot-${kind}`} aria-hidden="true" />
            {LABELS[kind]}
          </label>
        ))}
      </div>
    </details>
  )
}
