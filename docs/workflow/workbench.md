# Workbench

Status: implemented with the Map, Pipeline, Review, Run, and Checklist surfaces
from decision records
[0022](../design-decisions/0022-map-review-workbench.md),
[0030](../design-decisions/0030-workbench-pipeline-surface.md), and
[0064](../design-decisions/0064-workbench-run-surface.md). Fail-closed
Linux sandbox launch and human-only launch authorization from decision
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
and the CLI live input adapter with artifact-backed session listing/detail from
decision
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
with network allowlists and TCP/HTTP readiness from decision
[0060](../design-decisions/0060-network-allowlist-and-readiness.md) and the HTTP
request composer from decision
[0061](../design-decisions/0061-http-capture-adapter.md), and the Run surface
from decision
[0064](../design-decisions/0064-workbench-run-surface.md), and the queue/event
adapter from decision
[0065](../design-decisions/0065-queue-event-capture-adapter.md), and
entry-surface static linkage from decision
[0067](../design-decisions/0067-capture-static-linkage.md), the Map/Pipeline
entry-surface overlay from decision
[0070](../design-decisions/0070-capture-trace-overlay.md), and the attached
Checklist surface from decision
[0088](../design-decisions/0088-autonomous-checklist-loop.md), are implemented
through the local workbench; broker-native queue transports, internal
callable linkage, and deeper internal trace overlays remain target direction from
decisions [0052](../design-decisions/0052-interactive-runtime-capture.md) and
[0057](../design-decisions/0057-runtime-capture-contracts.md).

## Purpose

The workbench is the local human surface for reviewing and judging a repository,
especially an AI-generated one whose source is hard to trust or read. It shows
derived architecture, behavior, boundaries, optional source evidence, and the
decisions that connect code to the target design. Generated output stays
read-only. It is a source-free comprehension and review surface: behavior
outlines, type/value context, branch-aware flows, and findings make duplicated
behavior, bad boundaries, inefficient logic, and inconsistencies visible
without opening source. Decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) adds
source-system-sink lineage and review findings.

It reads:

- `.spec/analysis.sqlite`;
- `spec/generated/spec.gen.json`;
- `spec/generated/analysis.gen.json`;
- `design/architecture.json` and `design/proposals.json`;
- runtime capture sessions and observations under `.spec/runtime/` and
  promoted scenarios under `scenarios/` from decisions
  [0052](../design-decisions/0052-interactive-runtime-capture.md),
  [0057](../design-decisions/0057-runtime-capture-contracts.md), and
  [0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md);
- Git metadata for staleness.

It does not read:

- `spec/architecture/model.c4`;
- `spec/requirements/`;
- `spec/formal/`;
- `spec/contracts/`;
- `spec/spec.lock`.

## Human-surface rule

The primary surface speaks architecture in human terms. Evidence classes,
provenance strings, internal ids, and analyzer bookkeeping stay out of the
primary surface. Finding, boundary, and lineage evidence labels use the
canonical phrases `Observed`, `Static-inferred`, `Unknown`, and `AI hypothesis`
from decision [0082](../design-decisions/0082-evidence-labels.md); raw
confidence values, basis tokens, and IDs stay behind technical details.
Machine-facing data stays reachable through the CLI and plugin.

## Interaction model

- React, Vite, and TypeScript in `src/workbench/web/`.
- A Bun server in `src/workbench/server.ts` serves production assets and the
  API.
- During development, `bun run dev` runs Vite on `http://localhost:5173` with
  hot reload and proxies `/api` to the Bun server on `127.0.0.1:4173`.
- `bun run build:workbench` produces static assets for production and CI.
- Localhost binding by default.
- Non-local access requires an explicit allowed origin.
- The top bar starts analysis with **Analyze**.
- The mutating routes are analysis jobs, design-proposal decisions, local
  finding annotations, and local workbench capture launch/input/stop/promote
  routes. Promotion commits a stopped capture under `scenarios/`; capture never
  runs implicitly.

## Write boundary

| Context               | Allowed                                                                                                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Generated spec        | Read-only                                                                                                                                                                                                                                                                             |
| Generated analysis    | Read-only                                                                                                                                                                                                                                                                             |
| Snapshot database     | Analysis jobs only                                                                                                                                                                                                                                                                    |
| Finding annotation    | Local `.spec/` review metadata                                                                                                                                                                                                                                                        |
| `spec-framework.json` | Read-only                                                                                                                                                                                                                                                                             |
| `spec/generated/`     | Never written by the workbench                                                                                                                                                                                                                                                        |
| `design/`             | `architecture.json` written only through human proposal decisions in the workbench; LLM tools append pending proposals to `proposals.json` via `spec_design_propose` and never accept/reject                                                                                          |
| Runtime capture       | Launch/input/stop/promote require a loopback workbench; launch, stop, and promotion need explicit confirmation; launch tokens are one-time; CLI/HTTP inputs append redacted observations; artifacts are written only under `.spec/runtime/` and promoted scenarios under `scenarios/` |

## Surfaces

### Map

Default surface. Three states:

- **Map** — architecture map, filter, zoom, and search.
- **Node** — focused map plus the selected node's relations and implementation
  files.
- **Source** — optional full-width source evidence reader for the selected file.

The navigator holds the project search, the derived architecture tree, and the
repository files. Selecting a tree row updates the map; double-clicking a node
opens its dossier. **Read source** opens the first mapped file and highlights
the first mapped symbol line when available. **Copy path** copies the source
path.

The map renders cluster regions for subsystems plus Data and External groups.
Cross-cluster relations aggregate into counted edges. Scrolling expands every
visible cluster in place: cluster radii, node orbits, and node marks grow,
labels become visible, then intra-cluster relations and low-signal links
appear. Labels, ports, and badges keep a capped visual scale, so zoom adds
spacing without oversized text. Edges and ports stay anchored to visible node
and cluster boundaries at every zoom level. Cluster centers stay anchored and
scroll never recenters or selects a cluster. Map pointer drags pan from any
target; map single clicks never select nodes or clusters. Architecture-pane
selection adds focused dossier context and labels direct relations; it is not
required to reveal graph contents. Double-clicking a map node opens its dossier. Filtering
hides members inside their cluster but never removes the cluster shell.

The node dossier shows the deterministic summary, inputs, relations grouped by
kind, behavior outlines with declarations/control flow/calls/state changes,
type context, and mapped implementation files with overflow. Display caps on
boundary crossings, lineage paths, type definitions, behavior contracts, and
files are explicit counts with a show-more control that reveals the remainder;
no section silently omits items beyond its cap. Decision
[0080](../design-decisions/0080-map-boundary-lineage-evidence.md) adds owned
directional boundary crossings and touching source-to-sink lineage paths with
status, branch/state context, confidence, and explicit unknowns. Source
evidence is optional drill-down, never required to understand behavior.

The Map boundary separates internal components from directional source and sink
crossings. Internal machinery stays inside the system boundary; source crossings
enter and sink crossings leave as evidence about data movement, not as internal
component kinds. Map-wide directional boundary geometry and lineage path
highlighting remain target direction from decision 0051.

### Pipeline

Read-only branch-aware generated flows grouped by CLI, HTTP, Library API, and
Application entry points. The detail view shows grouped inputs, the capability
sequence, grouped outputs, the bounded path alternatives resolved for the
selected entry point with an explicit count, explicit path/step/depth limits
and unknowns, and the selected step's evidence metadata. Decision
[0079](../design-decisions/0079-pipeline-lineage-panel.md) adds a
source-to-sink paths panel with directional boundary endpoints, full branch
condition/case/edge and state context, status, confidence, and explicit
unknowns for the selected entry point; decision
[0092](../design-decisions/0092-pipeline-bounded-paths-and-lineage-linking.md)
renders the bounded alternatives in order, keeps every present branch value on
lineage steps, and links a selectable lineage step to a pipeline step only
when the lineage node ref exactly matches that pipeline step, leaving other
steps explicitly unlinked. The capture overlay still marks only the entry
step, with downstream steps explicitly unobserved. Source is optional
evidence. Pipeline never mutates design, findings, or generated output.

### Review

One queue for:

- pending design proposals;
- gap findings;
- findings that are open or need investigation.

Review findings are the main judgment surface: duplicated or scattered
behavior, wrong or bypassed boundaries, unexpected source-to-sink paths,
inefficient or accidental logic, and inconsistent error/state/type/config/data
handling are presented with generated evidence, normalized evidence labels, and
unknowns. Review keeps the canonical evidence-label counts behind its technical
details, sourced from the same summary as packets and query. AI hypotheses may
suggest findings; they never become verdicts.

Proposal detail shows the title, rationale, and a line diff against
`design/architecture.json`. Accept applies the typed operation after schema
validation; reject closes the proposal.

Finding detail shows severity, deterministic or AI-assisted origin, every
evidence anchor and note in its primary body (evidence references stay behind
technical details), confidence, explanation, suggestion, explicit unknowns, and
a local note field. Humans can confirm, reject, or mark
a finding as needing investigation; saved notes stay in local metadata and are
never written to generated spec or capture artifacts. Recomputed runtime
findings from stopped, current captures appear in the same queue and reader
with scenario context instead of observation identifiers. Decision
[0069](../design-decisions/0069-runtime-findings-review-query.md) defines this
surface.

The Review comparison selector can compare the current snapshot with an earlier
snapshot. The comparison panel lists new, changed, persisted, and resolved
findings with added/removed evidence deltas, summarizes boundary endpoint,
boundary crossing, and lineage path changes, and keeps internal IDs behind
technical details. Resolved findings appear only in this comparative view.
Decision
[0075](../design-decisions/0075-review-snapshot-comparison-view.md) defines
this surface; comparative runtime-capture views remain target direction.

Gap detail compares the derived and target sides, explains the gap, and links
back to Map or to proposal review.

### Run

Implemented (partially) from decisions
[0052](../design-decisions/0052-interactive-runtime-capture.md) and
[0057](../design-decisions/0057-runtime-capture-contracts.md); broker-native
queue transports, internal callable linkage, deeper internal trace overlays,
and remaining reconciliation remain target direction. Local workbench
routes now launch and stop a human-confirmed declared start scenario in an
OS-level sandbox, accept CLI inputs, and list/show artifact-backed sessions, as
implemented by decisions
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
and
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
with network policy and TCP/HTTP readiness from decision
[0060](../design-decisions/0060-network-allowlist-and-readiness.md) and the HTTP
request composer from decision
[0061](../design-decisions/0061-http-capture-adapter.md).
The Run surface launches a human-confirmed declared start scenario in an
OS-level sandbox (no container runtime required; fails closed when unavailable)
and lets the reviewer drive the app through the console with CLI input, HTTP
requests, or queue events delivered as JSON envelopes on sandbox stdin;
broker-native queue transports remain target direction. A session groups
inputs that share fresh sandbox state; captured observations show linked static
entry labels and context when uniquely matched, explicit unlinked/unknown
markers, and redaction markers. Session detail also reports scenario-scoped
divergence findings (`REV-004` unexpected entry surface); the same recomputed
findings appear in Review with local annotations and are available read-only
through query and plugin tools. Map and Pipeline overlay captured
entry-surface evidence for the current snapshot from stopped local/promoted
captures; Map marks linked components and dossier evidence, while Pipeline
marks linked flows and only their entry step. Overlay scope and explicit
internal-unobserved warnings stay visible, and unmatched inputs are not
attached to a flow or component. Decision
[0070](../design-decisions/0070-capture-trace-overlay.md) defines the overlay.
Internal callable evidence, dead-behavior/resolved-unknown findings, and
overlay of observed calls, branches, state changes, and sink crossings remain
target direction.
Captured sessions can be promoted by the reviewer to committed replayable
scenarios under `scenarios/`. Launch is human workbench only; CLI, plugin, and
agents are read-only over capture evidence. The Run surface writes only runtime
capture artifacts under `.spec/runtime/` and promoted scenarios under
`scenarios/`, never generated output, source files, or `design/`.

## API

The workbench uses `/api/v1`.

- project, graph, implementation, source, flow, entry-point, and finding
  routes;
- `POST /api/v1/projects/:id/analyze` and job polling;
- `GET /api/v1/projects/:id/source?path=...`, limited to files recorded in the
  latest snapshot;
- design routes under `/api/v1/design`: `target`, `proposals`,
  `proposals/:id/preview`, `proposals/:id/accept`, `proposals/:id/reject`, and
  `gap`.

Flow data is available through `/api/v1/projects/:id/flows` and appears in the
Pipeline surface. Entry-point metadata comes from
`/api/v1/projects/:id/entry-points`. Canonical evidence-label counts come from
`/api/v1/projects/:id/evidence-labels`. Local-only runtime capture routes provide
declared scenario listing, launch tokens, sandbox session launch/stop,
CLI/HTTP/queue input submission, artifact-backed session list/detail, and
promotion under
decisions 0057, 0058, 0059, 0061, 0062, and 0064; a dedicated observation-list
route remains target direction. See
the [API contract](../api/architecture-intelligence-api.md).

## Failure states

- No snapshot: show **Analyze**.
- Workspace changed after the snapshot: show the stale warning.
- Stale generated spec version: report the stale state and refuse to render the
  affected data until re-analysis.
- Invalid generated spec: report the invalid state and refuse to serve it.
- Incompatible schema: refuse to render the affected data.
- Analysis failure: show the job error and retry.
- Invalid proposal: keep the proposal pending and show the validation error.
- Source unavailable: show the source error with a retry.
- Run surface exposes no-snapshot, launch/sandbox/cleanup failures, empty
  scenario lists, and active/stopped/completed/failed sessions; stale or
  tampered capture artifacts remain visible with integrity reasons and without
  payloads.

## Acceptance

- Workbench opens on Map.
- Map to node to source drill-down works with one selection.
- Pipeline shows generated flow inputs, capability sequence, outputs, bounded
  paths, unknowns, and source-to-sink lineage paths with directional boundary
  crossings without mutation.
- Review treats proposals, gaps, and findings as one queue and supports
  evidence-bound judgment without source reading.
- Generated output cannot be edited through the API.
- Design changes only through human proposal decisions.
- Source is served only from the latest snapshot artifacts.
- Run launches only a declared start scenario in an OS-level sandbox with
  explicit human confirmation, overlays observed entry-surface evidence with
  unknowns visible, and writes only runtime capture artifacts and explicitly
  promoted scenarios; deeper internal overlays remain target direction.
