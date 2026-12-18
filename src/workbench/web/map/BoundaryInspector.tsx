import { useState } from "react"
import type { MapBoundaryEvidence } from "./scene/map-boundary-types"
import type { MapBoundaryModel } from "./scene/map-boundary-model"
import { SourceSnippet } from "../source/SourceSnippet"

const EVIDENCE_LIMIT = 4

export function ExternalPointInspector({
  model,
  pointId,
  projectId,
  onClose,
  onOpenSource,
  onOpenDossier,
}: {
  model: MapBoundaryModel
  pointId: string
  projectId: string
  onClose(): void
  onOpenSource(file: string, line: number): void
  onOpenDossier(): void
}) {
  const point = model.point(pointId)
  if (point === null) return null
  const rows = model.pointRows(pointId)
  const ports = model.ports.filter((port) => port.pointId === pointId)

  return (
    <aside className="boundary-inspector" aria-label={`${point.label} external point`}>
      <InspectorHeader
        eyebrow="External point"
        title={point.label}
        subtitle={`${point.kind} · ${point.relationCount} relation${point.relationCount === 1 ? "" : "s"}`}
        onClose={onClose}
      />
      <p className="boundary-inspector-copy">
        Outside the boundary. The codebase depends on this {point.kind} point; it is not internal
        machinery.
      </p>
      <section className="boundary-inspector-section">
        <h3>Crossing</h3>
        {ports.length === 0 ? (
          <p className="boundary-inspector-empty">No boundary crossing.</p>
        ) : null}
        {ports.map((port) => (
          <div key={port.id} className="boundary-crossing-summary">
            <span>Interface port</span>
            <strong>{port.label}</strong>
            <span>
              IN {port.inCount} · OUT {port.outCount}
            </span>
            <span>{point.kind}</span>
          </div>
        ))}
      </section>
      <section className="boundary-inspector-section">
        <h3>Reached by</h3>
        {rows.length === 0 ? (
          <p className="boundary-inspector-empty">No component association recorded.</p>
        ) : (
          <div className="boundary-row-list">
            {rows.map((row) => (
              <div key={row.componentId} className="boundary-reached-entry">
                <div className="boundary-reached-row">
                  <span className="boundary-row-dot" aria-hidden="true" />
                  <span>{row.componentLabel}</span>
                  <span className="boundary-row-types">
                    {row.types.map((type) => type.replaceAll("_", " ")).join(", ")}
                  </span>
                  {row.evidence[0] === undefined ? null : (
                    <button
                      type="button"
                      className="boundary-row-source"
                      onClick={() =>
                        onOpenSource(row.evidence[0]?.file ?? "", row.evidence[0]?.line ?? 1)
                      }
                    >
                      {row.evidence[0].file}:{row.evidence[0].line}
                    </button>
                  )}
                </div>
                {row.evidence[0] === undefined ? null : (
                  <SourceSnippet
                    projectId={projectId}
                    file={row.evidence[0].file}
                    line={row.evidence[0].line}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      <p className="boundary-inspector-footer">Double-click to open the dossier.</p>
      <button
        type="button"
        className="button button-secondary"
        disabled={point.primaryNodeId === null}
        onClick={onOpenDossier}
      >
        Open dossier
      </button>
    </aside>
  )
}

export function BoundaryCrossingInspector({
  model,
  portId,
  projectId,
  onClose,
  onOpenSource,
}: {
  model: MapBoundaryModel
  portId: string
  projectId: string
  onClose(): void
  onOpenSource(file: string, line: number): void
}) {
  const [expanded, setExpanded] = useState(false)
  const port = model.port(portId)
  if (port === null) return null
  const rows = model.portRows(portId)
  const point = port.pointId === null ? null : model.point(port.pointId)
  const evidence = rows.flatMap((row) => row.evidence)
  const visible = expanded ? evidence : evidence.slice(0, EVIDENCE_LIMIT)

  return (
    <aside className="boundary-inspector" aria-label={`Boundary crossing ${port.label}`}>
      <InspectorHeader
        eyebrow="Boundary crossing"
        title={`${port.label} · IN / OUT`}
        subtitle={
          point === null
            ? `${port.label} interface`
            : `${point.label} ↔ ${rows.map((row) => row.clusterLabel).join(", ")}`
        }
        onClose={onClose}
      />
      <p className="boundary-inspector-copy">
        {rows.length} crossing{rows.length === 1 ? "" : "s"} · {port.inCount} in · {port.outCount}{" "}
        out
      </p>
      <section className="boundary-inspector-section">
        <h3>Crossing</h3>
        {rows.length === 0 ? (
          <p className="boundary-inspector-empty">No external relation crosses this port.</p>
        ) : null}
        {rows.map((row) => (
          <div key={`${row.pointId}:${row.clusterLabel}`} className="boundary-crossing-summary">
            <span>Internal cluster</span>
            <strong>{row.clusterLabel}</strong>
            <span>External point</span>
            <strong>{row.pointLabel}</strong>
            <span>Interface port</span>
            <strong>
              {port.label} · IN {row.inCount} · OUT {row.outCount}
            </strong>
          </div>
        ))}
      </section>
      <section className="boundary-inspector-section">
        <h3>
          Evidence <span className="boundary-section-count">{evidence.length} rows</span>
        </h3>
        {visible.length === 0 ? (
          <p className="boundary-inspector-empty">No source evidence recorded.</p>
        ) : (
          <div className="boundary-evidence-list">
            {visible.map((item, index) => (
              <EvidenceRow
                key={`${item.file}:${item.line}:${index}`}
                projectId={projectId}
                item={item}
                onOpenSource={onOpenSource}
              />
            ))}
          </div>
        )}
        {evidence.length > EVIDENCE_LIMIT ? (
          <button
            type="button"
            className="boundary-more"
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? "Show fewer" : `+${evidence.length - EVIDENCE_LIMIT} more`}
          </button>
        ) : null}
      </section>
    </aside>
  )
}

export function InterfaceInspector({
  model,
  portId,
  onClose,
  onOpenDossier,
}: {
  model: MapBoundaryModel
  portId: string
  onClose(): void
  onOpenDossier(): void
}) {
  const item = model.interface(portId)
  if (item === null) return null

  return (
    <aside className="boundary-inspector" aria-label={`${item.label} interface`}>
      <InspectorHeader
        eyebrow="Interface port"
        title={item.label}
        subtitle="Owned by the codebase · on the boundary"
        onClose={onClose}
      />
      <p className="boundary-inspector-copy">
        This port names the surface where an external edge crosses the boundary. It is never an
        external point.
      </p>
      <p className="boundary-inspector-footer">Double-click to open the dossier.</p>
      <button type="button" className="button button-secondary" onClick={onOpenDossier}>
        Open dossier
      </button>
    </aside>
  )
}

function EvidenceRow({
  projectId,
  item,
  onOpenSource,
}: {
  projectId: string
  item: MapBoundaryEvidence
  onOpenSource(file: string, line: number): void
}) {
  return (
    <div className="boundary-evidence-row">
      <button
        type="button"
        className="boundary-evidence-path"
        onClick={() => onOpenSource(item.file, item.line)}
      >
        <span>Source</span>
        <code>
          {item.file}:{item.line}
        </code>
      </button>
      <SourceSnippet projectId={projectId} file={item.file} line={item.line} />
    </div>
  )
}

function InspectorHeader({
  eyebrow,
  title,
  subtitle,
  onClose,
}: {
  eyebrow: string
  title: string
  subtitle: string
  onClose(): void
}) {
  return (
    <header className="boundary-inspector-header">
      <div>
        <p className="boundary-inspector-eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      <button type="button" className="icon-button" aria-label="Close inspector" onClick={onClose}>
        ×
      </button>
    </header>
  )
}
