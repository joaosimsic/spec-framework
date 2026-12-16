import { ActionButton } from "../components/ActionButton"
import type { WorkbenchFinding } from "../../types"

export function FindingReader({
  finding,
  deciding,
  onDecide,
}: {
  finding: WorkbenchFinding
  deciding: boolean
  onDecide(status: "confirmed" | "rejected" | "needs_investigation"): void
}) {
  const evidence = finding.evidence[0] ?? null
  const location =
    evidence === null
      ? null
      : evidence.anchor !== null
        ? `${evidence.anchor.file}:${evidence.anchor.line}`
        : evidence.ref

  return (
    <div className="review-reader finding-reader">
      <header className="reader-header">
        <span className={`reader-eyebrow reader-eyebrow-${finding.severity}`}>
          {finding.severity}
        </span>
        <h1>{finding.title}</h1>
        <p>{finding.explanation}</p>
      </header>
      <section className="reader-card">
        {location === null ? null : (
          <>
            <h2 className="card-label">Where</h2>
            <code className="evidence-path">{location}</code>
          </>
        )}
        <h2 className="card-label">Suggestion</h2>
        <p className="reader-card-copy">
          {finding.recommendation === ""
            ? "Inspect the finding and decide."
            : finding.recommendation}
        </p>
      </section>
      <div className="reader-actions">
        <ActionButton variant="primary" disabled={deciding} onClick={() => onDecide("confirmed")}>
          Confirm finding
        </ActionButton>
        <ActionButton disabled={deciding} onClick={() => onDecide("rejected")}>
          Reject
        </ActionButton>
        <ActionButton disabled={deciding} onClick={() => onDecide("needs_investigation")}>
          Needs investigation
        </ActionButton>
      </div>
    </div>
  )
}
