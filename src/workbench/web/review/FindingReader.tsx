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

  return (
    <div className="review-reader finding-reader">
      <section className="reader-card">
        <div className="reader-card-meta">
          <span className={`severity-chip severity-${finding.severity}`}>{finding.severity}</span>
          <span>
            {finding.family === "deterministic"
              ? "Deterministic · rule"
              : "AI-assisted · hypothesis"}
          </span>
        </div>
        <p className="reader-card-text">{finding.explanation}</p>
      </section>
      <section className="reader-card">
        {evidence === null ? null : (
          <>
            <h2 className="card-label">Where</h2>
            <code className="evidence-path">
              {evidence.file}:{evidence.line}
            </code>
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
