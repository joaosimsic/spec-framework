import { useCallback, useState } from "react"
import { fail, ok } from "../../../core/result"
import { getCurrentProject, getProjectFindings, patchFinding } from "../api"
import {
  Chip,
  DetailSection,
  EmptyState,
  FailurePanel,
  LoadingPanel,
  SummaryGrid,
  ViewHeader,
} from "../components/Panels"
import { useApiResource } from "../components/useApiResource"
import type { WorkbenchFinding } from "../../types"
import type { WorkbenchViewProps } from "./types"

export function FindingsView({ onStatus, onError }: WorkbenchViewProps) {
  const load = useCallback(async () => {
    const [project, projectError] = await getCurrentProject()
    if (projectError !== null || project === null) return fail(projectError ?? missing("project"))
    const [findings, findingsError] = await getProjectFindings(project.id)
    if (findingsError !== null || findings === null)
      return fail(findingsError ?? missing("findings"))

    return ok(findings)
  }, [])
  const findings = useApiResource<WorkbenchFinding[]>(load)
  const [selected, setSelected] = useState<string | null>(null)
  const finding = findings.data?.find((candidate) => candidate.id === selected) ?? null

  async function decide(status: string): Promise<void> {
    if (finding === null) return
    const [updated, updateError] = await patchFinding(finding.id, status, "")
    if (updateError !== null || updated === null) {
      onError(updateError?.message ?? "finding was not updated")
      return
    }
    findings.setData((findings.data ?? []).map((item) => (item.id === updated.id ? updated : item)))
    onStatus(`Finding marked ${status}.`)
  }

  if (findings.loading) return <LoadingPanel label="Loading architecture findings." />
  if (findings.failure !== null)
    return <FailurePanel failure={findings.failure} onRetry={() => void findings.reload()} />
  if (findings.data === null || findings.data.length === 0) {
    return (
      <EmptyState title="No findings">
        <p>Nothing was flagged for the latest snapshot.</p>
      </EmptyState>
    )
  }
  const deterministic = findings.data.filter((item) => item.family === "deterministic")
  const assisted = findings.data.filter((item) => item.family === "ai_assisted")
  const open = findings.data.filter((item) => item.status === "open").length

  return (
    <div className="view">
      <ViewHeader
        eyebrow="Findings"
        title="Architecture diagnostics"
        description="Rule-based results first. AI-suggested items stay separate and never count as verdicts."
      />
      <SummaryGrid
        items={[
          { label: "deterministic", value: deterministic.length },
          { label: "AI-assisted", value: assisted.length, tone: "muted" },
          { label: "open", value: open, tone: "warn" },
          { label: "total", value: findings.data.length, tone: "muted" },
        ]}
      />
      <div className="console-split">
        <section className="panel list-panel" aria-label="Findings">
          <FindingGroup
            title="Deterministic"
            findings={deterministic}
            selected={selected}
            onSelect={setSelected}
          />
          <FindingGroup
            title="AI-assisted"
            findings={assisted}
            selected={selected}
            onSelect={setSelected}
          />
        </section>
        <aside className="panel inspector" aria-live="polite" aria-label="Finding detail">
          {finding === null ? (
            <p className="empty">Select a finding to read it.</p>
          ) : (
            <>
              <div className="inspector-head">
                <p className="eyebrow">
                  {finding.family === "deterministic" ? "rule" : "AI-assisted"}
                </p>
                <h2>{finding.title}</h2>
                <div className="chip-row">
                  <Chip tone={finding.severity === "error" ? "accent" : "muted"}>
                    {finding.severity}
                  </Chip>
                  <Chip>{finding.status}</Chip>
                </div>
              </div>
              <p>{finding.explanation}</p>
              {finding.recommendation !== "" && (
                <DetailSection title="Suggestion">
                  <p>{finding.recommendation}</p>
                </DetailSection>
              )}
              {finding.evidence.length > 0 && (
                <DetailSection title="Evidence" count={finding.evidence.length}>
                  <ul className="plain-list mono-list">
                    {finding.evidence.map((item, index) => (
                      <li key={`${item.reference}:${index}`}>
                        <code>
                          {item.file}:{item.line}
                        </code>{" "}
                        <span className="meta">{item.kind}</span>
                      </li>
                    ))}
                  </ul>
                </DetailSection>
              )}
              <div className="button-row">
                <button
                  type="button"
                  className="button-primary"
                  onClick={() => void decide("confirmed")}
                >
                  Confirm
                </button>
                <button type="button" onClick={() => void decide("rejected")}>
                  Reject
                </button>
                <button type="button" onClick={() => void decide("needs_investigation")}>
                  Needs investigation
                </button>
              </div>
              <details className="technical-details">
                <summary>Technical details</summary>
                <p className="technical-value">{finding.ruleId}</p>
                {finding.provider === undefined ? null : (
                  <p className="technical-value">
                    {finding.provider} {finding.model ?? ""} {finding.promptVersion ?? ""}
                  </p>
                )}
              </details>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}

function FindingGroup({
  title,
  findings,
  selected,
  onSelect,
}: {
  title: string
  findings: WorkbenchFinding[]
  selected: string | null
  onSelect(id: string): void
}) {
  return (
    <>
      <h2 className="section-title">
        {title}
        <span className="count">{findings.length}</span>
      </h2>
      {findings.length === 0 ? (
        <p className="empty">None.</p>
      ) : (
        <ul className="row-list">
          {findings.map((finding) => (
            <li key={finding.id}>
              <button
                type="button"
                aria-current={selected === finding.id ? "true" : undefined}
                className={selected === finding.id ? "row row-selected" : "row"}
                onClick={() => onSelect(finding.id)}
              >
                <span className={`severity severity-${finding.severity}`} aria-hidden="true" />
                <span className="row-main">{finding.title}</span>
                <span className="tag">{finding.status}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function missing(value: string) {
  return { code: "FINDINGS-NOT-FOUND", message: `${value} unavailable` }
}
