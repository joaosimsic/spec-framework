import { MAP_FILTER_CATEGORIES } from "./scene/map-visibility"
import type { MapFilterCategory } from "./scene/types"

const LABELS: Record<MapFilterCategory, string> = {
  capabilities: "Capabilities",
  interfaces: "Interfaces",
  data: "Data",
  external: "External",
}

export function MapFilters({
  visibleCategories,
  onToggle,
}: {
  visibleCategories: Set<MapFilterCategory>
  onToggle(category: MapFilterCategory): void
}) {
  return (
    <details className="filter-menu">
      <summary className="button button-secondary">
        <FilterIcon />
        Filter
      </summary>
      <div className="filter-popover">
        <p className="filter-heading">Show</p>
        {MAP_FILTER_CATEGORIES.map((category) => (
          <label key={category} className="filter-option">
            <input
              type="checkbox"
              checked={visibleCategories.has(category)}
              onChange={() => onToggle(category)}
            />
            <span className={`kind-dot kind-dot-${filterKind(category)}`} aria-hidden="true" />
            {LABELS[category]}
          </label>
        ))}
        <p className="filter-note">
          Clusters always remain visible. Hidden kinds disappear inside their envelope.
        </p>
      </div>
    </details>
  )
}

function filterKind(category: MapFilterCategory): string {
  if (category === "capabilities") return "component"
  if (category === "interfaces") return "interface"
  if (category === "data") return "data_store"

  return "external_system"
}

function FilterIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
      <path d="M1.5 3h8M3 5.5h5M4.5 8h2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}
