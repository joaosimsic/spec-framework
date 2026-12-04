import { useState, type ReactNode } from "react"

export function MapLegend() {
  const [open, setOpen] = useState(false)

  return (
    <div className="map-legend">
      {open ? <LegendPanel /> : null}
      <button
        type="button"
        className={open ? "map-legend-toggle map-legend-toggle-open" : "map-legend-toggle"}
        aria-label="Map legend"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <LegendIcon />
      </button>
    </div>
  )
}

function LegendPanel() {
  return (
    <div className="map-legend-panel" id="map-legend-panel">
      <LegendGroup title="Nodes">
        <LegendNode kind="system" label="System" />
        <LegendNode kind="subsystem" label="Subsystem" />
        <LegendNode kind="component" label="Component" />
        <LegendNode kind="data_store" label="Data store" />
        <LegendNode kind="external_system" label="External" />
        <LegendNode kind="interface" label="Interface" />
      </LegendGroup>
      <LegendGroup title="Edges">
        <LegendEdge type="contains" label="Hierarchy" />
        <LegendEdge type="calls" label="Calls" />
        <LegendEdge type="reads" label="Reads" />
        <LegendEdge type="writes" label="Writes" />
        <LegendEdge type="uses_external" label="External" />
        <LegendEdge type="imports" label="Imports" dashed />
        <LegendEdge type="references" label="References" dashed />
      </LegendGroup>
      <p className="map-legend-note">
        Scroll expands cluster contents and reveals in-cluster edges.
      </p>
      <p className="map-legend-note">Boundary ports mark cross-cluster flow.</p>
    </div>
  )
}

function LegendGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="map-legend-group">
      <h3>{title}</h3>
      <div>{children}</div>
    </section>
  )
}

function LegendNode({ kind, label }: { kind: string; label: string }) {
  return (
    <span className="map-legend-row">
      <span className={`map-legend-node map-legend-node-${kind}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

function LegendEdge({
  type,
  label,
  dashed = false,
}: {
  type: string
  label: string
  dashed?: boolean
}) {
  return (
    <span className="map-legend-row">
      <span
        className={`map-legend-edge map-legend-edge-${type}${dashed ? " map-legend-edge-dashed" : ""}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  )
}

function LegendIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true">
      <path d="M2 4h11M2 7.5h7M2 11h9" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}
