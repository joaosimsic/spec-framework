import { useCallback } from "react"
import { fail, ok } from "../../../core/result"
import { getDesignGap } from "../api"
import {
  EmptyState,
  FailurePanel,
  LoadingPanel,
  SummaryGrid,
  ViewHeader,
} from "../components/Panels"
import { useApiResource } from "../components/useApiResource"
import type { GapFindingKind } from "../../../gap"
import type { WorkbenchDesignGap } from "../../types"
import type { WorkbenchViewProps } from "./types"

const GROUPS: Array<{ kind: GapFindingKind; title: string; hint: string }> = [
  {
    kind: "unimplemented_target",
    title: "Designed but not built",
    hint: "The target expects these; the code does not show them yet.",
  },
  {
    kind: "unplanned_behavior",
    title: "Built but not designed",
    hint: "The code has these; the target does not give them a place.",
  },
  {
    kind: "unplanned_connection",
    title: "Connections the design does not have",
    hint: "Code couples these parts; the target does not connect them.",
  },
]

export function GapView({ session, onNavigate }: WorkbenchViewProps) {
  const load = useCallback(async () => {
    const [gap, gapError] = await getDesignGap()
    if (gapError !== null || gap === null) return fail(gapError ?? missing("gap"))

    return ok(gap)
  }, [])
  const gap = useApiResource<WorkbenchDesignGap>(load)

  if (gap.loading) return <LoadingPanel label="Comparing the code with the design." />
  if (gap.failure !== null)
    return <FailurePanel failure={gap.failure} onRetry={() => void gap.reload()} />
  if (gap.data === null) return <EmptyState title="Comparison unavailable">Try again.</EmptyState>
  if (session.snapshot_id === null) {
    return (
      <EmptyState title="No analysis yet">
        <p>Run an analysis first, then the code and the design can be compared.</p>
      </EmptyState>
    )
  }
  if (!gap.data.design_ready) {
    return (
      <EmptyState
        title="No target design yet"
        action={{ label: "Go to Target", onClick: () => onNavigate("target") }}
      >
        <p>
          Gap compares the code with a target design. Draft one in a discussion, then review the
          proposals.
        </p>
      </EmptyState>
    )
  }

  const total = gap.data.findings.length
  if (total === 0) {
    return (
      <EmptyState title="Code and design agree">
        <p>No gaps were found for snapshot {session.snapshot_id.slice(0, 13)}.</p>
      </EmptyState>
    )
  }

  return (
    <div className="view">
      <ViewHeader
        eyebrow="Gap"
        title="Design versus code"
        description={`Deterministic comparison against snapshot ${session.snapshot_id.slice(0, 13)}.`}
      />
      <SummaryGrid
        items={[
          { label: "designed, not built", value: gap.data.summary.unimplemented, tone: "warn" },
          { label: "built, not designed", value: gap.data.summary.unplanned, tone: "muted" },
          { label: "missing connections", value: gap.data.summary.connections, tone: "muted" },
          { label: "total differences", value: total },
        ]}
      />
      <div className="gap-groups">
        {GROUPS.map((group) => {
          const findings = gap.data?.findings.filter((finding) => finding.kind === group.kind) ?? []
          return (
            <details key={group.kind} className="panel gap-group" open={findings.length > 0}>
              <summary>
                <span>{group.title}</span>
                <span className="count">{findings.length}</span>
              </summary>
              <p className="meta">{group.hint}</p>
              {findings.length === 0 ? (
                <p className="empty">None.</p>
              ) : (
                <ul className="gap-list">
                  {findings.map((finding) => (
                    <li key={finding.id}>{finding.statement}</li>
                  ))}
                </ul>
              )}
            </details>
          )
        })}
      </div>
    </div>
  )
}

function missing(value: string) {
  return { code: "GAP-NOT-FOUND", message: `${value} unavailable` }
}
