# Workbench

Status: implemented with behavior-derived conceptual architecture, target
design review, and gap reporting.

## Purpose

The workbench is the local human surface of the tool. It shows the derived
architecture of the analyzed repository, the authored target design, and the
gap between them. It is not a spec authoring or approval tool for generated
records: generated output stays read-only.

It reads:

- `.spec/analysis.sqlite`;
- `spec/generated/spec.gen.json`;
- `spec/generated/analysis.gen.json`;
- `design/architecture.json` and `design/proposals.json`;
- Git metadata for staleness.

It does not read:

- `spec/architecture/model.c4`;
- `spec/requirements/`;
- `spec/formal/`;
- `spec/contracts/`;
- `spec/spec.lock`.

## Human-surface rule

The primary surface speaks architecture in human terms. Evidence classes,
provenance strings, internal ids, and analyzer bookkeeping appear only behind
explicit drill-down, such as the "Technical details" disclosure in the System
inspector. Machine-facing data stays reachable through the CLI and plugin.

## Interaction model

- React, Vite, and TypeScript in `src/workbench/web/`.
- A Bun server in `src/workbench/server.ts` serves built assets and the API.
- `bun run build:workbench` produces static assets.
- Localhost binding by default.
- Non-local access requires an explicit allowed origin.
- The only mutating routes are design-proposal decisions and local finding
  annotations.

## Write boundary

| Context               | Allowed                                 |
| --------------------- | --------------------------------------- |
| Generated spec        | Read-only                               |
| Generated analysis    | Read-only                               |
| Snapshot database     | Analysis job writes only                |
| Finding annotation    | Local `.spec/` review metadata          |
| `spec-framework.json` | Read-only                               |
| `spec/generated/`     | Never written by the workbench          |
| `design/`             | Written only through proposal decisions |

## Views

### System

Default. Outline-first: a tree from system to subsystem, component, surface,
data store, and external system, with an inspector beside it. Exported symbols
live inside a package-level surface, not as separate nodes. The force graph is
an optional toggle for exploration. The inspector shows the deterministic
summary, entry points, public surface, data, tests, relations, and unknowns in
plain language.

### Flows

Entry points, ordered steps, branches where visible, sources, sinks, unknowns,
and limits.

### Findings

Deterministic diagnostics separated from AI-assisted hypotheses. Humans can
locally confirm, reject, or mark findings as needing investigation.

### Target

The authored design in `design/architecture.json`: elements with their
responsibilities, relations, and the pending proposals drafted from LLM
discussions. Accepting a proposal applies the typed operation to the design
after schema validation; rejecting closes it. Target elements may carry
optional `anchors` (package names, command names, routes) so matching against
code is predictable. The LLM never writes the design directly.

### Gap

Deterministic comparison of architecture units: derived components against
target components, plus target-declared interfaces, data stores, and external
systems. Findings are grouped and counted: designed but not built, built but
not designed, and code connections the design does not have. Derived-only
interfaces, data stores, and external systems never create findings. With no
design, the view shows the next step instead of a list.

## API

The workbench uses `/api/v1`. Design routes live under `/api/v1/design`:
`target`, `proposals`, `proposals/:id/accept`, `proposals/:id/reject`, and
`gap`. Legacy proposal, mapping, curated architecture, and repository graph
endpoints are retired.

## Failure states

- No snapshot: show "Run spec analyze".
- Stale snapshot: show commit mismatch.
- Incompatible schema: refuse to render.
- Analysis failure: show the job error and last successful snapshot.
- Invalid proposal: rejected with the validation error; the design is unchanged
  and the proposal stays pending.

## Acceptance

- No curated spec reader is reachable from the workbench.
- System, Flows, Findings, Target, and Gap work from one snapshot and one design.
- Generated output cannot be edited through the API.
- The design changes only through human proposal decisions.
