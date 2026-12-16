import type { IrFinding } from "../analysis"
import type {
  RuntimeCaptureObservationLink,
  RuntimeCaptureStaticIndex,
  RuntimeObservation,
} from "../runtime"
import type {
  WorkbenchCaptureOverlay,
  WorkbenchCaptureOverlaySession,
  WorkbenchCaptureOverlayUnlinked,
} from "./capture-overlay-types"
import type { RuntimeCaptureLoadedEntry } from "./runtime-capture-finding-artifacts"
import { RuntimeCaptureOverlayEntryPoints } from "./runtime-capture-overlay-entry-points"

interface SessionState {
  entry: RuntimeCaptureLoadedEntry
  links: RuntimeCaptureObservationLink[]
  linkedIds: Set<string>
  findings: IrFinding[]
  observations: Map<string, RuntimeObservation>
}

const BASE_UNKNOWNS = [
  "Capture evidence links inputs only to static entry surfaces; internal callables, branches, state changes, and sink crossings remain unobserved.",
  "Unobserved behavior and unobserved entry surfaces are not proof of dead behavior.",
  "Overlay covers only declared capture scenarios and stopped sessions bound to the current analysis snapshot.",
]

export class RuntimeCaptureOverlayBuilder {
  constructor(private readonly index: RuntimeCaptureStaticIndex) {}

  build(
    entries: RuntimeCaptureLoadedEntry[],
    snapshotId: string,
    selectedSessionId: string | null,
  ): WorkbenchCaptureOverlay {
    const states = entries.map((entry) => this.state(entry))
    const entryPoints = new RuntimeCaptureOverlayEntryPoints()
    for (const state of states) {
      for (const link of state.links) {
        entryPoints.record(
          link,
          state.observations.get(link.observation_id),
          state.entry.session.id,
          state.entry.scenario_name,
        )
      }
    }
    const sessions = states.map((state) => this.session(state))
    const unlinked = states.flatMap((state) => this.unlinked(state))
    const unknowns = [...BASE_UNKNOWNS]
    if (entryPoints.hasUnmappedEntryPoint()) {
      unknowns.push(
        "Some captured entry surfaces have no mapped component in the derived architecture.",
      )
    }
    const inputCount = sessions.reduce((total, item) => total + item.observation_count, 0)
    const linkedCount = sessions.reduce((total, item) => total + item.linked_observation_count, 0)
    return {
      snapshot_id: snapshotId,
      selected_session_id: selectedSessionId,
      sessions,
      entry_points: entryPoints.entryPointsResolved(),
      linked_context: entryPoints.context(),
      unlinked,
      finding_count: states.reduce((total, state) => total + state.findings.length, 0),
      input_count: inputCount,
      linked_input_count: linkedCount,
      unlinked_input_count: inputCount - linkedCount,
      unknowns,
    }
  }

  private state(entry: RuntimeCaptureLoadedEntry): SessionState {
    const links = this.index.observationLinks(entry.observations)
    return {
      entry,
      links,
      linkedIds: new Set(links.map((link) => link.observation_id)),
      findings: this.index.reconcile(entry.session, entry.observations),
      observations: new Map(entry.observations.map((item) => [item.id, item] as const)),
    }
  }

  private session(state: SessionState): WorkbenchCaptureOverlaySession {
    const count = state.entry.observations.length
    const linked = state.linkedIds.size
    return {
      id: state.entry.session.id,
      scenario_id: state.entry.scenario_id,
      scenario_name: state.entry.scenario_name,
      source: state.entry.source,
      observation_count: count,
      linked_observation_count: linked,
      unlinked_observation_count: count - linked,
      finding_count: state.findings.length,
    }
  }

  private unlinked(state: SessionState): WorkbenchCaptureOverlayUnlinked[] {
    return state.entry.observations
      .filter((observation) => !state.linkedIds.has(observation.id))
      .map((observation) => {
        const findingIds = state.findings
          .filter((finding) => finding.affected_ids.includes(observation.id))
          .map((finding) => finding.id)
          .sort()
        const callReason =
          observation.steps.find((step) => step.kind === "call")?.unknown_reason ?? null
        return {
          session_id: state.entry.session.id,
          observation_id: observation.id,
          input_summary: observation.input.summary,
          reason: callReason ?? "No static entry point matched this captured input.",
          finding_ids: findingIds,
        }
      })
  }
}
