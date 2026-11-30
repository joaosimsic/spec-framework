import { useMemo } from "react"
import type { WorkbenchTargetDesign } from "../../types"
import { JsonLineDiff } from "../lib/json-diff"

export function ProposalDiff({
  path,
  before,
  after,
}: {
  path: string
  before: WorkbenchTargetDesign
  after: WorkbenchTargetDesign
}) {
  const lines = useMemo(() => JsonLineDiff.compare(before, after), [before, after])
  const additions = lines.filter((line) => line.kind === "addition").length
  const removals = lines.filter((line) => line.kind === "removal").length

  return (
    <div className="diff-card">
      <div className="diff-header">
        <FileIcon />
        <code>{path}</code>
      </div>
      <div
        className="diff-body"
        role="region"
        aria-label={`Proposed changes to ${path}`}
        tabIndex={0}
      >
        {lines.map((line, index) => (
          <div key={`${line.kind}-${index}`} className={`diff-line diff-${line.kind}`}>
            <span className="diff-gutter" aria-hidden="true">
              {line.kind === "addition" ? "+" : line.kind === "removal" ? "−" : ""}
              {line.kind === "removal" ? line.oldLine : line.newLine}
            </span>
            <code>{line.text}</code>
          </div>
        ))}
      </div>
      <div className="diff-footer">
        <span>{additions} additions</span>
        <span>{removals} removals</span>
        <span>{lines.filter((line) => line.kind === "context").length} context</span>
      </div>
    </div>
  )
}

function FileIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
      <path d="M2.5 1.5h4l2 2v6h-6z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M6.5 1.5v2h2" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}
