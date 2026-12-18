import { useState } from "react"
import type {
  WorkbenchBehavior,
  WorkbenchCaptureOverlayEntryPoint,
  WorkbenchSystemEdge,
  WorkbenchSystemNode,
  WorkbenchTypeDefinition,
} from "../../types"
import { BehaviorOutlinePresentation } from "../lib/behavior-outline-presentation"
import { CaptureOverlayModel } from "../lib/capture-overlay-model"
import { HumanLabel } from "../lib/human-label"
import type { MapReviewEvidence } from "../lib/map-review-evidence"
import { PipelineLineageModel } from "../lib/pipeline-lineage-model"
import { DossierRelationGroupView } from "./DossierRelationGroup"
import { NodeDossierModel, type DossierRelationGroup } from "./NodeDossierModel"

const IMPLEMENTATION_LIMIT = 4
const CROSSING_LIMIT = 10
const LINEAGE_LIMIT = 8
const TYPE_LIMIT = 20
const BEHAVIOR_LIMIT = 20

export function NodeDossier({
  node,
  edges,
  nodeById,
  files,
  behaviors,
  types,
  captureEntryPoints,
  reviewEvidence,
  onOpenSource,
}: {
  node: WorkbenchSystemNode
  edges: WorkbenchSystemEdge[]
  nodeById: Map<string, WorkbenchSystemNode>
  files: WorkbenchSystemNode[]
  behaviors: WorkbenchBehavior[]
  types: WorkbenchTypeDefinition[]
  captureEntryPoints: WorkbenchCaptureOverlayEntryPoint[]
  reviewEvidence: MapReviewEvidence
  onOpenSource(path: string): void
}) {
  const groups = NodeDossierModel.relationGroups(node.id, edges, nodeById)
  const inputs = NodeDossierModel.inputs(node)
  const totals = NodeDossierModel.totals(groups)
  const [expanded, setExpanded] = useState(() => defaultExpanded(groups))
  const [allFiles, setAllFiles] = useState(false)
  const [allCrossings, setAllCrossings] = useState(false)
  const [allLineagePaths, setAllLineagePaths] = useState(false)
  const [allTypes, setAllTypes] = useState(false)
  const [allBehaviors, setAllBehaviors] = useState(false)
  const visibleFiles = allFiles ? files : files.slice(0, IMPLEMENTATION_LIMIT)
  const visibleCrossings = allCrossings
    ? reviewEvidence.crossings
    : reviewEvidence.crossings.slice(0, CROSSING_LIMIT)
  const visibleLineagePaths = allLineagePaths
    ? reviewEvidence.lineagePaths
    : reviewEvidence.lineagePaths.slice(0, LINEAGE_LIMIT)
  const visibleTypes = allTypes ? types : types.slice(0, TYPE_LIMIT)
  const visibleBehaviors = allBehaviors ? behaviors : behaviors.slice(0, BEHAVIOR_LIMIT)
  const toggle = (key: string): void =>
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  return (
    <div className="node-dossier">
      <header className="dossier-header">
        <span className="dossier-eyebrow">{node.kind_label}</span>
        <h2>{HumanLabel.of(node.label)}</h2>
        <p>{node.summary ?? "No deterministic behavior summary is available."}</p>
      </header>
      {captureEntryPoints.length === 0 ? null : (
        <section className="dossier-section" aria-labelledby="capture-heading">
          <div className="dossier-heading-row">
            <h3 id="capture-heading" className="dossier-heading">
              Capture evidence
            </h3>
            <span className="dossier-count">
              {CaptureOverlayModel.nodeInputCount(captureEntryPoints)} linked input
              {CaptureOverlayModel.nodeInputCount(captureEntryPoints) === 1 ? "" : "s"}
            </span>
          </div>
          <p className="dossier-empty">
            Linked to static entry surfaces only. Internal callable execution remains unobserved.
          </p>
          <ul className="implementation-list">
            {captureEntryPoints.map((entryPoint) => (
              <li key={entryPoint.entry_point_id}>
                <code>{entryPoint.label}</code>
                <div className="dossier-empty">{entryPoint.observation_summaries.join(" · ")}</div>
                <div className="dossier-empty">{entryPoint.scenario_names.join(", ")}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {reviewEvidence.crossings.length === 0 ? null : (
        <section className="dossier-section" aria-labelledby="boundary-crossings-heading">
          <div className="dossier-heading-row">
            <h3 id="boundary-crossings-heading" className="dossier-heading">
              Boundary crossings
            </h3>
            <span className="dossier-count">{reviewEvidence.crossings.length}</span>
          </div>
          <ul className="implementation-list">
            {visibleCrossings.map((crossing) => (
              <li key={crossing.id}>
                <code>{crossing.label}</code>
                <div className="dossier-empty">
                  {crossing.role} · {crossing.channel} · {crossing.resolutionLabel} ·{" "}
                  {crossing.evidenceLabel} · {crossing.target}
                </div>
                {crossing.unknowns.length === 0 ? null : (
                  <div className="dossier-empty">{crossing.unknowns.join(" · ")}</div>
                )}
                <details className="finding-details">
                  <summary>Technical details</summary>
                  <dl>
                    <dt>Crossing</dt>
                    <dd>
                      <code>{crossing.id}</code>
                    </dd>
                    <dt>Resolution</dt>
                    <dd>{crossing.resolution}</dd>
                    <dt>Basis</dt>
                    <dd>{crossing.basis}</dd>
                    <dt>Confidence</dt>
                    <dd>{crossing.confidence}</dd>
                    {crossing.technicalUnknowns.length === 0 ? null : (
                      <>
                        <dt>Unknowns</dt>
                        <dd>
                          <ul className="finding-evidence-details">
                            {crossing.technicalUnknowns.map((unknown) => (
                              <li key={unknown}>{unknown}</li>
                            ))}
                          </ul>
                        </dd>
                      </>
                    )}
                  </dl>
                </details>
              </li>
            ))}
          </ul>
          {reviewEvidence.crossings.length <= CROSSING_LIMIT ? null : (
            <button
              type="button"
              className="dossier-more"
              onClick={() => setAllCrossings((value) => !value)}
            >
              {allCrossings
                ? "Show fewer"
                : `+${reviewEvidence.crossings.length - CROSSING_LIMIT} more boundary crossings`}
            </button>
          )}
        </section>
      )}
      {reviewEvidence.lineagePaths.length === 0 ? null : (
        <section className="dossier-section" aria-labelledby="lineage-paths-heading">
          <div className="dossier-heading-row">
            <h3 id="lineage-paths-heading" className="dossier-heading">
              Lineage paths
            </h3>
            <span className="dossier-count">{reviewEvidence.lineagePaths.length}</span>
          </div>
          <ul className="implementation-list">
            {visibleLineagePaths.map((path) => (
              <li key={path.id}>
                <code>{PipelineLineageModel.statusLabel(path.status)}</code>
                <div className="dossier-empty">
                  {path.source?.label ?? "Unresolved source"} → {path.sink?.label ?? "No sink"}
                </div>
                {path.steps.length === 0 ? null : (
                  <div className="dossier-empty">
                    {path.steps
                      .map((step) => {
                        const modifiers = [step.branch, step.state].filter(
                          (value): value is string => value !== null,
                        )
                        return modifiers.length === 0
                          ? step.label
                          : `${step.label} [${modifiers.join(" · ")}]`
                      })
                      .join(" → ")}
                  </div>
                )}
                {path.unknowns.length === 0 ? null : (
                  <div className="dossier-empty">{path.unknowns.join(" · ")}</div>
                )}
                <details className="finding-details">
                  <summary>Technical details</summary>
                  <dl>
                    <dt>Path</dt>
                    <dd>
                      <code>{path.id}</code>
                    </dd>
                    <dt>Confidence</dt>
                    <dd>{path.confidence}</dd>
                  </dl>
                  {path.steps.length === 0 ? null : (
                    <ul className="finding-evidence-details">
                      {path.steps.map((step) => (
                        <li key={step.id}>
                          {step.nodeId} · {step.kind}
                          {step.ref === null ? "" : ` · ${step.ref}`}
                        </li>
                      ))}
                    </ul>
                  )}
                  {path.technicalUnknowns.length === 0 ? null : (
                    <ul className="finding-evidence-details">
                      {path.technicalUnknowns.map((unknown) => (
                        <li key={unknown}>{unknown}</li>
                      ))}
                    </ul>
                  )}
                </details>
              </li>
            ))}
          </ul>
          {reviewEvidence.lineagePaths.length <= LINEAGE_LIMIT ? null : (
            <button
              type="button"
              className="dossier-more"
              onClick={() => setAllLineagePaths((value) => !value)}
            >
              {allLineagePaths
                ? "Show fewer"
                : `+${reviewEvidence.lineagePaths.length - LINEAGE_LIMIT} more lineage paths`}
            </button>
          )}
        </section>
      )}
      {inputs.length === 0 ? null : (
        <section className="dossier-section" aria-labelledby="inputs-heading">
          <h3 id="inputs-heading" className="dossier-heading">
            Inputs
          </h3>
          <div className="dossier-chips">
            {inputs.map((input) => (
              <code key={input} className="surface-chip">
                {input}
              </code>
            ))}
          </div>
        </section>
      )}
      <section className="dossier-section" aria-labelledby="relations-heading">
        <div className="dossier-heading-row">
          <h3 id="relations-heading" className="dossier-heading">
            Relations
          </h3>
          <span className="dossier-count">
            {totals.incoming} in · {totals.outgoing} out
          </span>
        </div>
        {groups.length === 0 ? (
          <p className="dossier-empty">No direct relations.</p>
        ) : (
          <div className="relation-groups">
            {groups.map((group) => (
              <DossierRelationGroupView
                key={group.key}
                group={group}
                expanded={expanded.has(group.key)}
                onToggle={() => toggle(group.key)}
              />
            ))}
          </div>
        )}
      </section>
      {types.length === 0 ? null : (
        <section className="dossier-section" aria-labelledby="types-heading">
          <div className="dossier-heading-row">
            <h3 id="types-heading" className="dossier-heading">
              Type and value definitions
            </h3>
            <span className="dossier-count">{types.length}</span>
          </div>
          <ul className="implementation-list">
            {visibleTypes.map((definition) => (
              <li key={definition.id}>
                <div className="dossier-empty">{definition.title}</div>
                <pre className="dossier-outline">{definition.surface.join("\n")}</pre>
                {definition.unknowns === undefined || definition.unknowns.length === 0 ? null : (
                  <div className="dossier-empty">
                    {definition.unknowns.map(HumanLabel.unknown).join(" · ")}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {types.length <= TYPE_LIMIT ? null : (
            <button
              type="button"
              className="dossier-more"
              onClick={() => setAllTypes((value) => !value)}
            >
              {allTypes ? "Show fewer" : `+${types.length - TYPE_LIMIT} more type definitions`}
            </button>
          )}
        </section>
      )}
      {behaviors.length === 0 ? null : (
        <section className="dossier-section" aria-labelledby="behavior-heading">
          <div className="dossier-heading-row">
            <h3 id="behavior-heading" className="dossier-heading">
              Behavior contracts
            </h3>
            <span className="dossier-count">{behaviors.length}</span>
          </div>
          <ul className="implementation-list">
            {visibleBehaviors.map((behavior) => (
              <li key={behavior.id}>
                <code>{BehaviorOutlinePresentation.label(behavior)}</code>
                <div className="dossier-empty">
                  {behavior.parameters.length} params · {behavior.returns.length} returns ·{" "}
                  {behavior.throws.length} throws · {behavior.unknowns.length} unknowns
                </div>
                {behavior.returns.length === 0 ? null : (
                  <div className="dossier-empty">
                    Return:{" "}
                    {behavior.returns
                      .slice(0, 3)
                      .map((item) => `${item.text}${item.redacted ? " [redacted]" : ""}`)
                      .join(" | ")}
                  </div>
                )}
                <pre className="dossier-outline">
                  {BehaviorOutlinePresentation.outline(behavior)}
                </pre>
                <details className="finding-details">
                  <summary>Technical details</summary>
                  <dl>
                    {BehaviorOutlinePresentation.technicalDetails(behavior).map((detail) => (
                      <div key={detail.label}>
                        <dt>{detail.label}</dt>
                        <dd>
                          <code>{detail.value}</code>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <pre className="dossier-outline">
                    {BehaviorOutlinePresentation.rawOutline(behavior)}
                  </pre>
                </details>
                <button
                  type="button"
                  className="dossier-more"
                  onClick={() => onOpenSource(behavior.nodes[0]?.anchor.file ?? behavior.symbol_id)}
                >
                  Inspect source evidence
                </button>
              </li>
            ))}
          </ul>
          {behaviors.length <= BEHAVIOR_LIMIT ? null : (
            <button
              type="button"
              className="dossier-more"
              onClick={() => setAllBehaviors((value) => !value)}
            >
              {allBehaviors
                ? "Show fewer"
                : `+${behaviors.length - BEHAVIOR_LIMIT} more behavior contracts`}
            </button>
          )}
        </section>
      )}
      <section className="dossier-section" aria-labelledby="implementation-heading">
        <div className="dossier-heading-row">
          <h3 id="implementation-heading" className="dossier-heading">
            Implementation
          </h3>
          <span className="dossier-count">{files.length} files</span>
        </div>
        {files.length === 0 ? (
          <p className="dossier-empty">No mapped files.</p>
        ) : (
          <ul className="implementation-list">
            {visibleFiles.map((file) => {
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
        {files.length <= IMPLEMENTATION_LIMIT ? null : (
          <button
            type="button"
            className="dossier-more"
            onClick={() => setAllFiles((value) => !value)}
          >
            {allFiles ? "Show fewer" : `+${files.length - IMPLEMENTATION_LIMIT} more files`}
          </button>
        )}
      </section>
    </div>
  )
}

function defaultExpanded(groups: DossierRelationGroup[]): Set<string> {
  return new Set(
    groups
      .filter((group) => !group.lowSignal)
      .slice(0, 3)
      .map((group) => group.key),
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
