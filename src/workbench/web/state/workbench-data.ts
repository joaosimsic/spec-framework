import { useCallback, useEffect, useState } from "react"
import { fail, ok } from "../../../core/result"
import {
  getCurrentProject,
  getDesignGap,
  getDesignProposals,
  getDesignTarget,
  getProjectBehaviors,
  getProjectBoundaries,
  getProjectEntryPoints,
  getProjectEvidenceLabels,
  getProjectFindings,
  getProjectFlows,
  getProjectImplementation,
  getProjectLineage,
  getProjectTypes,
  getSystemGraph,
  type ApiFailure,
  type ApiResult,
} from "../api"
import type {
  WorkbenchBehavior,
  WorkbenchBoundaries,
  WorkbenchDesignGap,
  WorkbenchDesignProposal,
  WorkbenchEntryPoint,
  WorkbenchEvidenceLabelSummary,
  WorkbenchFinding,
  WorkbenchFlow,
  WorkbenchLineage,
  WorkbenchProjectSummary,
  WorkbenchSystemGraph,
  WorkbenchSystemImplementation,
  WorkbenchTargetDesign,
  WorkbenchTypeDefinition,
} from "../../types"

export interface WorkbenchData {
  project: WorkbenchProjectSummary
  graph: WorkbenchSystemGraph
  implementation: WorkbenchSystemImplementation
  design: WorkbenchTargetDesign
  proposals: WorkbenchDesignProposal[]
  gap: WorkbenchDesignGap
  findings: WorkbenchFinding[]
  evidenceLabels: WorkbenchEvidenceLabelSummary
  boundaries: WorkbenchBoundaries
  lineage: WorkbenchLineage
  flows: WorkbenchFlow[]
  entryPoints: WorkbenchEntryPoint[]
  behaviors: WorkbenchBehavior[]
  types: WorkbenchTypeDefinition[]
}

export class WorkbenchDataLoader {
  static async load(): Promise<ApiResult<WorkbenchData>> {
    const [project, projectError] = await getCurrentProject()
    if (projectError !== null || project === null) return fail(projectError ?? missing("project"))

    const [
      graph,
      implementation,
      design,
      proposals,
      gap,
      findings,
      evidenceLabels,
      flows,
      entryPoints,
      behaviors,
      types,
      boundaries,
      lineage,
    ] = await Promise.all([
      getSystemGraph(project.id, 8),
      getProjectImplementation(project.id),
      getDesignTarget(),
      getDesignProposals(),
      getDesignGap(),
      getProjectFindings(project.id),
      getProjectEvidenceLabels(project.id),
      getProjectFlows(project.id),
      getProjectEntryPoints(project.id),
      getProjectBehaviors(project.id),
      getProjectTypes(project.id),
      getProjectBoundaries(project.id),
      getProjectLineage(project.id),
    ])
    const failure =
      graph[1] ??
      implementation[1] ??
      design[1] ??
      proposals[1] ??
      gap[1] ??
      findings[1] ??
      evidenceLabels[1] ??
      flows[1] ??
      entryPoints[1] ??
      behaviors[1] ??
      types[1] ??
      boundaries[1] ??
      lineage[1]
    if (failure !== null) return fail(failure)
    if (
      graph[0] === null ||
      implementation[0] === null ||
      design[0] === null ||
      proposals[0] === null ||
      gap[0] === null ||
      findings[0] === null ||
      evidenceLabels[0] === null ||
      flows[0] === null ||
      entryPoints[0] === null ||
      behaviors[0] === null ||
      types[0] === null ||
      boundaries[0] === null ||
      lineage[0] === null
    ) {
      return fail(missing("workspace data"))
    }

    return ok({
      project,
      graph: graph[0],
      implementation: implementation[0],
      design: design[0],
      proposals: proposals[0],
      gap: gap[0],
      findings: findings[0],
      evidenceLabels: evidenceLabels[0],
      boundaries: boundaries[0],
      lineage: lineage[0],
      flows: flows[0],
      entryPoints: entryPoints[0],
      behaviors: behaviors[0],
      types: types[0],
    })
  }
}

export interface WorkbenchDataState {
  data: WorkbenchData | null
  failure: ApiFailure | null
  loading: boolean
  reload(): Promise<void>
}

export function useWorkbenchData(snapshotId: string | null): WorkbenchDataState {
  const [data, setData] = useState<WorkbenchData | null>(null)
  const [failure, setFailure] = useState<ApiFailure | null>(null)
  const [loading, setLoading] = useState(snapshotId !== null)

  const reload = useCallback(async () => {
    if (snapshotId === null) {
      setData(null)
      setFailure(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const [next, nextFailure] = await WorkbenchDataLoader.load()
    setData(next)
    setFailure(nextFailure)
    setLoading(false)
  }, [snapshotId])

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, failure, loading, reload }
}

function missing(value: string): ApiFailure {
  return { code: "WORKBENCH-DATA", message: `${value} unavailable` }
}
