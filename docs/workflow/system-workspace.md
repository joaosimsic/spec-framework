# System workspace

Status: implemented as the Map, Pipeline, Review, Run, and Checklist surfaces
of the workbench. Fail-closed Linux sandbox launch, loopback-only launch
authority, the
CLI live input adapter, active-session artifact persistence, artifact-backed
session routes, and the Run surface from decisions
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
and
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md)
the HTTP request composer from decision
[0061](../design-decisions/0061-http-capture-adapter.md), and the Run surface
from decision
[0064](../design-decisions/0064-workbench-run-surface.md), and the queue/event
adapter from decision
[0065](../design-decisions/0065-queue-event-capture-adapter.md), and
entry-surface static linkage from decision
[0067](../design-decisions/0067-capture-static-linkage.md) are implemented;
broker-native queue transports, internal callable linkage, and deeper internal
observed trace overlays remain target direction from decision
[0052](../design-decisions/0052-interactive-runtime-capture.md); the
entry-surface overlay from decision
[0070](../design-decisions/0070-capture-trace-overlay.md) is implemented.

## Purpose

The workbench is the primary place to understand and judge a repository without
relying on its source, especially an AI-generated codebase. The Map surface
answers two questions together:

1. What is the derived system and how does information move through it?
2. How is each part implemented, and where is its optional source evidence?

The Review surface handles judgment and decisions: target-design proposals, gaps,
and evidence-bound findings about duplicated behavior, bad boundaries,
inefficient logic, and inconsistencies. Decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) adds
directional source-system-sink lineage across these surfaces (implemented in
the Pipeline panel and Map node dossiers from decisions
[0079](../design-decisions/0079-pipeline-lineage-panel.md) and
[0080](../design-decisions/0080-map-boundary-lineage-evidence.md)); Map-wide
geometry remains target direction.

## Navigation

The rail has five implemented destinations:

| Surface   | Purpose                                                               |
| --------- | --------------------------------------------------------------------- |
| Map       | Derived architecture tree, map, node dossier, repository, and source. |
| Pipeline  | Branch-aware entry flows and source-system-sink lineage.              |
| Review    | Pending proposals, gap findings, and actionable findings.             |
| Run       | Explicit sandboxed runtime capture console and entry-surface overlay. |
| Checklist | Attached autonomous checklist runs and live progress.                 |

The legacy System, Flows, Findings, Target, Gap, Architecture, Code Map,
Overview, Compose, Rework, Verification, Interpretations, Evolution, and
Generated documents workbench views are retired.

## Layout

- **Rail**: Map, Pipeline, Review, Run, Checklist.
- **Navigator**: project search, architecture tree, repository files, the
  Review queue, or the Run scenario and capture session list.
- **Workspace**: top bar plus map, node split, source reader, pipeline, review
  reader, or Run console with scenario launch, CLI/HTTP input controls, session
  observations, stop, and promotion. The entry-surface observed trace overlay
  is implemented; deeper internal overlays remain target direction.

The map is the primary surface. The node dossier and source reader preserve the
same selection as the tree and the graph.

## Drill-down

Default expansion follows the derived hierarchy:

1. system;
2. subsystems grouped by behavior family;
3. components derived from entry points, public surfaces, calls, data access,
   and external boundaries;
4. interfaces, data stores, and external systems;
5. implementation files for the selected element.

Files and symbols are implementation evidence. They appear in the node dossier
and source reader, never as conceptual children.

The node dossier shows:

- incoming and outgoing relations;
- behavior outlines, type/value definitions, data access, and tests;
- owned source/sink crossings and lineage context;
- mapped implementation files.

Selecting a file opens the source reader as optional evidence verification. The
pinned map keeps the selected element and its neighborhood in view.

## Map

- full derived architecture by default;
- internal components inside the boundary, with source and sink crossings and
  external points outside as directional roles;
- filters for element kinds;
- selected node halo and edge labels;
- warning treatment for nodes mentioned by gap and review findings;
- zoom, fit, pan, and click selection;
- double-click or Enter opens the node dossier;
- source maps use the same selection and pin the file node.

## Review

- pending proposals, gaps, and findings in one queue;
- proposal title, rationale, and JSON diff;
- finding location, suggestion, and local status actions;
- gap derived/target comparison with links back to Map.

## States

- loading while the snapshot is read;
- empty when no analysis exists;
- error with retry;
- workspace-changed warning when the snapshot is stale;
- source unavailable without hiding the map;
- no pending review items;
- Run surface exposes no-snapshot guidance, launch/sandbox failures,
  active/stopped/completed/failed sessions, and stale/tampered artifacts with
  reasons.

## Write boundary

| Context                   | Allowed                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Generated graph           | Read-only                                                                                                     |
| Generated spec            | Read-only                                                                                                     |
| Findings status           | Local annotation in `.spec/`                                                                                  |
| `spec/generated/`         | Never written by the workbench                                                                                |
| `spec-framework.json`     | Read-only                                                                                                     |
| Snapshot database         | Analysis jobs only                                                                                            |
| `design/`                 | Proposal decisions only                                                                                       |
| Runtime capture (partial) | Written only by explicit human-launched capture under `.spec/runtime/`; promoted scenarios under `scenarios/` |

## Accessibility

- keyboard navigation for the tree, map, queue, and code reader;
- focus management between surfaces;
- screen-reader labels for controls and selection;
- reduced-motion mode;
- no color-only status.

## Acceptance

- Workbench opens on Map.
- Map to component to implementation to source works.
- Node dossier shows relations and mapped files.
- Review handles proposals, gaps, generated findings, and recomputed current
  runtime capture findings from one snapshot and one design, with local
  status/rationale annotations.
- Run drives a declared scenario through the console, shows observed
  entry-surface evidence with explicit unknowns, and writes only capture
  artifacts; deeper internal overlays remain target direction.
- No directory-derived conceptual node exists in the primary graph.
- No curated model or approval path exists in the workbench.
