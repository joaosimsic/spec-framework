import type { WorkbenchSurface } from "../state/navigation"

export function AppRail({
  surface,
  onChange,
}: {
  surface: WorkbenchSurface
  onChange(surface: WorkbenchSurface): void
}) {
  return (
    <nav className="rail" aria-label="Workspace">
      <div className="rail-items">
        <button
          type="button"
          className={surface === "map" ? "rail-item rail-item-active" : "rail-item"}
          aria-current={surface === "map" ? "page" : undefined}
          onClick={() => onChange("map")}
        >
          <MapIcon />
          <span>Map</span>
        </button>
        <button
          type="button"
          className={surface === "pipeline" ? "rail-item rail-item-active" : "rail-item"}
          aria-current={surface === "pipeline" ? "page" : undefined}
          onClick={() => onChange("pipeline")}
        >
          <PipelineIcon />
          <span>Pipeline</span>
        </button>
        <button
          type="button"
          className={surface === "review" ? "rail-item rail-item-active" : "rail-item"}
          aria-current={surface === "review" ? "page" : undefined}
          onClick={() => onChange("review")}
        >
          <ReviewIcon />
          <span>Review</span>
        </button>
        <button
          type="button"
          className={surface === "run" ? "rail-item rail-item-active" : "rail-item"}
          aria-current={surface === "run" ? "page" : undefined}
          onClick={() => onChange("run")}
        >
          <RunIcon />
          <span>Run</span>
        </button>
        <button
          type="button"
          className={surface === "checklist" ? "rail-item rail-item-active" : "rail-item"}
          aria-current={surface === "checklist" ? "page" : undefined}
          onClick={() => onChange("checklist")}
        >
          <ChecklistIcon />
          <span>Checklist</span>
        </button>
      </div>
    </nav>
  )
}

function ChecklistIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M5 4.5h10M5 10h10M5 15.5h6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M2.7 4.5h.2M2.7 10h.2M2.7 15.5h.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function MapIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="10" cy="3" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="3.8" cy="14.5" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="16.2" cy="14.5" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M10 7.4V4.6M7.9 11.7l-2.8 1.9M12.1 11.7l2.8 1.9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  )
}

function PipelineIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="4" cy="5" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="16" cy="5" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="10" cy="15" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M5.8 5h8.4M5.2 6.5l3.6 7M14.8 6.5l-3.6 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  )
}

function RunIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8.2 6.7l5 3.3-5 3.3z" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

function ReviewIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <rect
        x="4"
        y="3"
        width="12"
        height="14"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M7 7h6M7 10.5h4" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}
