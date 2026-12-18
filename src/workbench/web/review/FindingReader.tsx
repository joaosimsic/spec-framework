import { useEffect, useState } from "react"
import { EvidenceLabels } from "../../../evidence"
import { ActionButton } from "../components/ActionButton"
import { ReviewPresentation } from "../lib/review-presentation"
import type { WorkbenchFinding } from "../../types"

export function FindingReader({
  finding,
  deciding,
  onDecide,
}: {
  finding: WorkbenchFinding
  deciding: boolean
  onDecide(status: "confirmed" | "rejected" | "needs_investigation", annotation: string): void
}) {
  const [annotation, setAnnotation] = useState(finding.annotation ?? "")
  const capture = finding.capture ?? null
  const evidenceLabel =
    capture === null
      ? EvidenceLabels.display(EvidenceLabels.forFinding(finding.family, finding.confidence))
      : EvidenceLabels.display(EvidenceLabels.forObservation())
  const evidenceRows = ReviewPresentation.findingEvidence(finding)
  const primaryEvidenceRows = ReviewPresentation.findingPrimaryEvidence(finding)
  const primaryUnknowns = ReviewPresentation.findingUnknowns(finding)
  const evidenceNotes = ReviewPresentation.findingEvidenceNotes(finding)

  useEffect(() => {
    setAnnotation(finding.annotation ?? "")
  }, [finding.id, finding.annotation])

  return (
    <div className="review-reader finding-reader">
      <header className="reader-header">
        <span className={`reader-eyebrow reader-eyebrow-${finding.severity}`}>
          {finding.severity}
        </span>
        <h1>{finding.title}</h1>
        <p>{finding.explanation}</p>
        <div className="reader-card-meta">
          <span>{evidenceLabel} evidence</span>
          {capture === null ? null : <span>Runtime capture</span>}
        </div>
      </header>
      <section className="reader-card">
        {capture === null ? (
          primaryEvidenceRows.length === 0 ? null : (
            <>
              <h2 className="card-label">Where</h2>
              <ul className="finding-evidence-list">
                {primaryEvidenceRows.map((row, index) => (
                  <li key={`${row.location ?? "note"}-${index}`}>
                    {row.location === null ? null : (
                      <code className="evidence-path">{row.location}</code>
                    )}
                    {row.note.trim() === "" || row.note === row.location ? null : (
                      <span className="finding-evidence-note">{row.note}</span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )
        ) : (
          <>
            <h2 className="card-label">Capture</h2>
            <p className="reader-card-copy">Observed in the {capture.scenario_name} scenario.</p>
            {evidenceNotes.length === 0 ? null : (
              <ul className="finding-evidence-list">
                {evidenceNotes.map((note) => (
                  <li key={note}>
                    <span className="finding-evidence-note">{note}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <h2 className="card-label">Suggestion</h2>
        <p className="reader-card-copy">
          {finding.recommendation === ""
            ? "Inspect the finding and decide."
            : finding.recommendation}
        </p>
        {primaryUnknowns.length === 0 ? null : (
          <>
            <h2 className="card-label">Unknowns</h2>
            <ul className="finding-unknowns">
              {primaryUnknowns.map((unknown) => (
                <li key={unknown}>{unknown}</li>
              ))}
            </ul>
          </>
        )}
        <label className="finding-note-field">
          <span>Local note</span>
          <textarea
            value={annotation}
            disabled={deciding}
            placeholder="Add a note for this review"
            onChange={(event) => setAnnotation(event.target.value)}
          />
        </label>
        <p className="finding-note-hint">
          Stored locally for this finding; never written to generated spec or capture artifacts.
        </p>
        <details className="finding-details">
          <summary>Technical details</summary>
          <dl>
            <dt>Rule</dt>
            <dd>{finding.rule_id}</dd>
            <dt>Finding</dt>
            <dd>{finding.id}</dd>
            {capture === null ? null : (
              <>
                <dt>Capture source</dt>
                <dd>{capture.source}</dd>
                <dt>Scenario</dt>
                <dd>{capture.scenario_id}</dd>
                <dt>Session</dt>
                <dd>{capture.session_id}</dd>
              </>
            )}
            {evidenceRows.length === 0 ? null : (
              <>
                <dt>Evidence</dt>
                <dd>
                  <ul className="finding-evidence-details">
                    {evidenceRows.map((row, index) => (
                      <li key={`${row.detail}-${index}`}>{row.detail}</li>
                    ))}
                  </ul>
                </dd>
              </>
            )}
            {finding.unknowns.length === 0 ? null : (
              <>
                <dt>Unknowns</dt>
                <dd>
                  <ul className="finding-evidence-details">
                    {finding.unknowns.map((unknown) => (
                      <li key={unknown}>{unknown}</li>
                    ))}
                  </ul>
                </dd>
              </>
            )}
          </dl>
        </details>
      </section>
      <div className="reader-actions">
        <ActionButton
          variant="primary"
          disabled={deciding}
          onClick={() => onDecide("confirmed", annotation.trim())}
        >
          Confirm finding
        </ActionButton>
        <ActionButton disabled={deciding} onClick={() => onDecide("rejected", annotation.trim())}>
          Reject
        </ActionButton>
        <ActionButton
          disabled={deciding}
          onClick={() => onDecide("needs_investigation", annotation.trim())}
        >
          Needs investigation
        </ActionButton>
      </div>
    </div>
  )
}
