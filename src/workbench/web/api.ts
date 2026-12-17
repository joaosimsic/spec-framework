import { attemptAsync, type Result, ok, fail } from "../../core/result"
import type {
  WorkbenchAnalysisJob,
  WorkbenchCaptureInput,
  WorkbenchCaptureLaunchGrant,
  WorkbenchCaptureLaunchReceipt,
  WorkbenchCaptureObservation,
  WorkbenchCaptureOverlay,
  WorkbenchCaptureScenario,
  WorkbenchCaptureSessionDetail,
  WorkbenchCaptureSessionSummary,
  WorkbenchChecklistRunDetail,
  WorkbenchChecklistRunSummary,
  WorkbenchDesignGap,
  WorkbenchDesignProposal,
  WorkbenchDesignProposalPreview,
  WorkbenchBehavior,
  WorkbenchBoundaries,
  WorkbenchEntryPoint,
  WorkbenchEvidenceLabelSummary,
  WorkbenchFinding,
  WorkbenchFlow,
  WorkbenchLineage,
  WorkbenchProjectSummary,
  WorkbenchSession,
  WorkbenchSnapshotComparison,
  WorkbenchSnapshotHistory,
  WorkbenchSourceFile,
  WorkbenchSystemGraph,
  WorkbenchSystemImplementation,
  WorkbenchTargetDesign,
  WorkbenchTypeDefinition,
} from "../types"

export interface ApiFailure {
  code: string
  message: string
  choices?: Array<{ label: string; context: string }>
}

export type ApiResult<Value> = Result<Value, ApiFailure>

export function describeFailure(failure: ApiFailure | null): string {
  return failure?.message ?? "The request could not complete."
}

let csrfToken = ""

export function setCsrfToken(token: string): void {
  csrfToken = token
}

export async function getSession(): Promise<ApiResult<WorkbenchSession>> {
  return request<WorkbenchSession>("/api/session")
}

export async function getCurrentProject(): Promise<ApiResult<WorkbenchProjectSummary>> {
  return requestV1<WorkbenchProjectSummary>("/api/v1/projects/current")
}

export async function getSystemGraph(
  projectId: string,
  depth = 2,
  limit = 2000,
): Promise<ApiResult<WorkbenchSystemGraph>> {
  return requestV1<WorkbenchSystemGraph>(
    `/api/v1/projects/${projectId}/graph?depth=${depth}&limit=${limit}`,
  )
}

export async function getProjectSource(
  projectId: string,
  path: string,
): Promise<ApiResult<WorkbenchSourceFile>> {
  return requestV1<WorkbenchSourceFile>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/source?path=${encodeURIComponent(path)}`,
  )
}

export async function getProjectSourceRange(
  projectId: string,
  path: string,
  start: number,
  end: number,
): Promise<ApiResult<WorkbenchSourceFile>> {
  return requestV1<WorkbenchSourceFile>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/source?path=${encodeURIComponent(path)}&start=${start}&end=${end}`,
  )
}

export async function getProjectImplementation(
  projectId: string,
): Promise<ApiResult<WorkbenchSystemImplementation>> {
  return requestV1<WorkbenchSystemImplementation>(`/api/v1/projects/${projectId}/implementation`)
}

export async function getProjectBehaviors(
  projectId: string,
  owner?: string,
): Promise<ApiResult<WorkbenchBehavior[]>> {
  const query = owner === undefined ? "" : `?owner=${encodeURIComponent(owner)}`
  return requestV1<WorkbenchBehavior[]>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/behaviors${query}`,
  )
}

export async function getProjectTypes(
  projectId: string,
): Promise<ApiResult<WorkbenchTypeDefinition[]>> {
  return requestV1<WorkbenchTypeDefinition[]>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/types`,
  )
}

export async function getProjectFlows(projectId: string): Promise<ApiResult<WorkbenchFlow[]>> {
  return requestV1<WorkbenchFlow[]>(`/api/v1/projects/${encodeURIComponent(projectId)}/flows`)
}

export async function getProjectEntryPoints(
  projectId: string,
): Promise<ApiResult<WorkbenchEntryPoint[]>> {
  return requestV1<WorkbenchEntryPoint[]>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/entry-points`,
  )
}

export async function getProjectSnapshotHistory(
  projectId: string,
): Promise<ApiResult<WorkbenchSnapshotHistory>> {
  return requestV1<WorkbenchSnapshotHistory>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/analysis`,
  )
}

export async function getSnapshotComparison(
  projectId: string,
  fromId: string,
  toId: string,
): Promise<ApiResult<WorkbenchSnapshotComparison>> {
  const query = `?from=${encodeURIComponent(fromId)}&to=${encodeURIComponent(toId)}`
  return requestV1<WorkbenchSnapshotComparison>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/compare${query}`,
  )
}

export async function getProjectBoundaries(
  projectId: string,
): Promise<ApiResult<WorkbenchBoundaries>> {
  return requestV1<WorkbenchBoundaries>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/boundaries`,
  )
}

export async function getProjectLineage(projectId: string): Promise<ApiResult<WorkbenchLineage>> {
  return requestV1<WorkbenchLineage>(`/api/v1/projects/${encodeURIComponent(projectId)}/lineage`)
}

export async function getProjectFindings(
  projectId: string,
): Promise<ApiResult<WorkbenchFinding[]>> {
  return requestV1<WorkbenchFinding[]>(`/api/v1/projects/${projectId}/findings`)
}

export async function getProjectEvidenceLabels(
  projectId: string,
): Promise<ApiResult<WorkbenchEvidenceLabelSummary>> {
  return requestV1<WorkbenchEvidenceLabelSummary>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/evidence-labels`,
  )
}

export async function patchFinding(
  findingId: string,
  status: string,
  annotation: string,
): Promise<ApiResult<WorkbenchFinding>> {
  return requestV1<WorkbenchFinding>(`/api/v1/findings/${encodeURIComponent(findingId)}`, {
    method: "PATCH",
    body: JSON.stringify({ status, annotation }),
  })
}

export async function getRuntimeCaptureFindings(
  projectId: string,
): Promise<ApiResult<WorkbenchFinding[]>> {
  return requestV1<WorkbenchFinding[]>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/capture/findings`,
  )
}

export async function getCaptureOverlay(
  projectId: string,
  sessionId: string | null,
): Promise<ApiResult<WorkbenchCaptureOverlay>> {
  const query = sessionId === null ? "" : `?session=${encodeURIComponent(sessionId)}`
  return requestV1<WorkbenchCaptureOverlay>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/capture/overlay${query}`,
  )
}

export async function getCaptureScenarios(
  projectId: string,
): Promise<ApiResult<WorkbenchCaptureScenario[]>> {
  return requestV1<WorkbenchCaptureScenario[]>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/capture/scenarios`,
  )
}

export async function issueCaptureLaunchToken(
  projectId: string,
  scenarioId: string,
): Promise<ApiResult<WorkbenchCaptureLaunchGrant>> {
  return requestV1<WorkbenchCaptureLaunchGrant>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/capture/launch-token`,
    {
      method: "POST",
      body: JSON.stringify({ scenario_id: scenarioId, confirmed: true }),
    },
  )
}

export async function launchCaptureSession(
  projectId: string,
  scenarioId: string,
  launchToken: string,
): Promise<ApiResult<WorkbenchCaptureLaunchReceipt>> {
  return requestV1<WorkbenchCaptureLaunchReceipt>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/capture/sessions`,
    {
      method: "POST",
      body: JSON.stringify({
        scenario_id: scenarioId,
        launch_token: launchToken,
        confirmed: true,
      }),
    },
  )
}

export async function getCaptureSessions(
  projectId: string,
): Promise<ApiResult<WorkbenchCaptureSessionSummary[]>> {
  return requestV1<WorkbenchCaptureSessionSummary[]>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/capture/sessions`,
  )
}

export async function getCaptureSession(
  sessionId: string,
): Promise<ApiResult<WorkbenchCaptureSessionDetail>> {
  return requestV1<WorkbenchCaptureSessionDetail>(
    `/api/v1/capture/sessions/${encodeURIComponent(sessionId)}`,
  )
}

export async function sendCaptureInput(
  sessionId: string,
  input: WorkbenchCaptureInput,
): Promise<ApiResult<WorkbenchCaptureObservation>> {
  return requestV1<WorkbenchCaptureObservation>(
    `/api/v1/capture/sessions/${encodeURIComponent(sessionId)}/inputs`,
    { method: "POST", body: JSON.stringify(input) },
  )
}

export async function stopCaptureSession(
  sessionId: string,
): Promise<ApiResult<WorkbenchCaptureLaunchReceipt>> {
  return requestV1<WorkbenchCaptureLaunchReceipt>(
    `/api/v1/capture/sessions/${encodeURIComponent(sessionId)}/stop`,
    { method: "POST", body: "{}" },
  )
}

export async function promoteCaptureSession(
  sessionId: string,
): Promise<ApiResult<WorkbenchCaptureSessionDetail>> {
  return requestV1<WorkbenchCaptureSessionDetail>(
    `/api/v1/capture/sessions/${encodeURIComponent(sessionId)}/promote`,
    { method: "POST", body: JSON.stringify({ confirmed: true }) },
  )
}

export async function getChecklistRuns(): Promise<ApiResult<WorkbenchChecklistRunSummary[]>> {
  return requestV1<WorkbenchChecklistRunSummary[]>("/api/v1/checklist/runs")
}

export async function getChecklistRun(
  runId: string,
): Promise<ApiResult<WorkbenchChecklistRunDetail>> {
  return requestV1<WorkbenchChecklistRunDetail>(
    `/api/v1/checklist/runs/${encodeURIComponent(runId)}`,
  )
}

export async function startChecklistRun(): Promise<ApiResult<WorkbenchChecklistRunDetail>> {
  return requestV1<WorkbenchChecklistRunDetail>("/api/v1/checklist/runs", {
    method: "POST",
    body: "{}",
  })
}

export async function attachChecklistRun(
  runId: string,
): Promise<ApiResult<WorkbenchChecklistRunDetail>> {
  return requestV1<WorkbenchChecklistRunDetail>(
    `/api/v1/checklist/runs/${encodeURIComponent(runId)}/attach`,
    { method: "POST", body: "{}" },
  )
}

export async function cancelChecklistRun(
  runId: string,
): Promise<ApiResult<WorkbenchChecklistRunDetail>> {
  return requestV1<WorkbenchChecklistRunDetail>(
    `/api/v1/checklist/runs/${encodeURIComponent(runId)}/cancel`,
    { method: "POST", body: "{}" },
  )
}

export async function unblockChecklistItem(
  runId: string,
  item: string,
): Promise<ApiResult<WorkbenchChecklistRunDetail>> {
  return requestV1<WorkbenchChecklistRunDetail>(
    `/api/v1/checklist/runs/${encodeURIComponent(runId)}/unblock`,
    { method: "POST", body: JSON.stringify({ item }) },
  )
}

export async function getChecklistLog(
  runId: string,
  name: string,
): Promise<ApiResult<{ name: string; text: string }>> {
  return requestV1<{ name: string; text: string }>(
    `/api/v1/checklist/runs/${encodeURIComponent(runId)}/logs/${encodeURIComponent(name)}`,
  )
}

export async function getDesignTarget(): Promise<ApiResult<WorkbenchTargetDesign>> {
  return requestV1<WorkbenchTargetDesign>("/api/v1/design/target")
}

export async function getDesignProposals(): Promise<ApiResult<WorkbenchDesignProposal[]>> {
  return requestV1<WorkbenchDesignProposal[]>("/api/v1/design/proposals")
}

export async function getDesignProposalPreview(
  proposalId: string,
): Promise<ApiResult<WorkbenchDesignProposalPreview>> {
  return requestV1<WorkbenchDesignProposalPreview>(
    `/api/v1/design/proposals/${encodeURIComponent(proposalId)}/preview`,
  )
}

export async function decideDesignProposal(
  proposalId: string,
  accept: boolean,
): Promise<ApiResult<WorkbenchDesignProposal>> {
  return requestV1<WorkbenchDesignProposal>(
    `/api/v1/design/proposals/${encodeURIComponent(proposalId)}/${accept ? "accept" : "reject"}`,
    { method: "POST" },
  )
}

export async function getDesignGap(): Promise<ApiResult<WorkbenchDesignGap>> {
  return requestV1<WorkbenchDesignGap>("/api/v1/design/gap")
}

export async function startAnalysis(projectId: string): Promise<ApiResult<WorkbenchAnalysisJob>> {
  return requestV1<WorkbenchAnalysisJob>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/analyze`,
    { method: "POST", body: "{}" },
  )
}

export async function getAnalysisJob(jobId: string): Promise<ApiResult<WorkbenchAnalysisJob>> {
  return requestV1<WorkbenchAnalysisJob>(`/api/v1/jobs/${encodeURIComponent(jobId)}`)
}

async function requestV1<Value>(path: string, init: RequestInit = {}): Promise<ApiResult<Value>> {
  const [body, error] = await request<{ data: Value }>(path, init)
  if (error !== null || body === null)
    return fail(error ?? { code: "WORKBENCH-RESPONSE", message: "empty response" })

  return ok(body.data)
}

async function request<Value>(path: string, init: RequestInit = {}): Promise<ApiResult<Value>> {
  const headers = new Headers(init.headers)
  headers.set("accept", "application/json")
  if (init.method !== undefined && init.method !== "GET") {
    headers.set("content-type", "application/json")
    headers.set("x-csrf-token", csrfToken)
  }
  const [response, requestError] = await attemptAsync(() => fetch(path, { ...init, headers }))
  if (requestError !== null || response === null) {
    return fail({ code: "WORKBENCH-NETWORK", message: requestError ?? "request failed" })
  }
  if (!response.ok) {
    const [body] = await attemptAsync(() => response.json() as Promise<{ error?: ApiFailure }>)
    return fail(
      body?.error ?? {
        code: "WORKBENCH-RESPONSE",
        message: `request failed with status ${response.status}`,
      },
    )
  }
  const [body, bodyError] = await attemptAsync(() => response.json() as Promise<Value>)
  if (bodyError !== null || body === null)
    return fail({ code: "WORKBENCH-RESPONSE", message: bodyError ?? "empty response" })

  return ok(body)
}
