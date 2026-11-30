import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../types"
import { HumanLabel } from "../lib/human-label"

export function NodeDossier({
  nodeId,
  edges,
  nodeById,
  files,
  onOpenSource,
}: {
  nodeId: string
  edges: WorkbenchSystemEdge[]
  nodeById: Map<string, WorkbenchSystemNode>
  files: WorkbenchSystemNode[]
  onOpenSource(path: string): void
}) {
  const node = nodeById.get(nodeId) ?? null
  const seen = new Set<string>()
  const relations = edges.filter((edge) => {
    if (edge.type === "contains") return false
    const otherId = edge.sourceId === nodeId ? edge.targetId : edge.sourceId
    const key = `${edge.type}:${otherId}:${edge.sourceId === nodeId ? "out" : "in"}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  return (
    <div className="node-dossier">
      <section className="dossier-section" aria-labelledby="overview-heading">
        <h2 id="overview-heading" className="dossier-heading">
          Overview
        </h2>
        <p className="dossier-summary">
          {node?.summary ?? "No deterministic behavior summary is available."}
        </p>
        {node === null || node.public_surface.length === 0 ? null : (
          <div className="dossier-surface">
            <span className="dossier-label">Surface</span>
            <span>
              {node.public_surface.slice(0, 8).map((surface) => (
                <code key={surface} className="surface-chip">
                  {HumanLabel.of(surface)}
                </code>
              ))}
            </span>
          </div>
        )}
      </section>
      <section className="dossier-section" aria-labelledby="relations-heading">
        <h2 id="relations-heading" className="dossier-heading">
          Relations
        </h2>
        {relations.length === 0 ? (
          <p className="dossier-empty">No direct relations.</p>
        ) : (
          <ul className="relation-list">
            {relations.map((edge) => {
              const otherId = edge.sourceId === nodeId ? edge.targetId : edge.sourceId
              const direction = edge.sourceId === nodeId ? edge.label : `← ${edge.label}`
              return (
                <li key={edge.id} className="relation-row">
                  <span className={`relation-tag relation-tag-${edge.type}`}>{direction}</span>
                  <span>{HumanLabel.of(nodeById.get(otherId)?.label ?? otherId)}</span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <section className="dossier-section" aria-labelledby="implementation-heading">
        <h2 id="implementation-heading" className="dossier-heading">
          Implementation
        </h2>
        {files.length === 0 ? (
          <p className="dossier-empty">No mapped files.</p>
        ) : (
          <ul className="implementation-list">
            {files.map((file) => {
              const path = file.file_path ?? file.label
              return (
                <li key={file.id}>
                  <button
                    type="button"
                    className="implementation-row"
                    onClick={() => onOpenSource(path)}
                  >
                    <FileIcon />
                    <code>{path}</code>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

function FileIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M2 1.5h3.5l2 2v5h-5.5z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5.5 1.5v2h2" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}
