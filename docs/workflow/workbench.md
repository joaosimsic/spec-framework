# Workbench

Status: implemented with the Map and Review surfaces from decision record
[0022](../design-decisions/0022-map-review-workbench.md).

## Purpose

The workbench is the local human surface of the tool. It shows the derived
architecture, the source behind it, and the decisions that connect code to the
target design. Generated output stays read-only.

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
provenance strings, internal ids, and analyzer bookkeeping stay out of the
primary surface. Machine-facing data stays reachable through the CLI and
plugin.

## Interaction model

- React, Vite, and TypeScript in `src/workbench/web/`.
- A Bun server in `src/workbench/server.ts` serves built assets and the API.
- `bun run build:workbench` produces static assets.
- Localhost binding by default.
- Non-local access requires an explicit allowed origin.
- The top bar starts analysis with **Analyze**.
- The mutating routes are analysis jobs, design-proposal decisions, and local
  finding annotations.

## Write boundary

| Context               | Allowed                                 |
| --------------------- | --------------------------------------- |
| Generated spec        | Read-only                               |
| Generated analysis    | Read-only                               |
| Snapshot database     | Analysis jobs only                      |
| Finding annotation    | Local `.spec/` review metadata          |
| `spec-framework.json` | Read-only                               |
| `spec/generated/`     | Never written by the workbench          |
| `design/`             | Written only through proposal decisions |

## Surfaces

### Map

Default surface. Three states:

- **Map** — architecture map, filter, zoom, and search.
- **Node** — focused map plus the selected node's relations and implementation
  files.
- **Source** — pinned map plus the selected file's source reader.

The navigator holds the project search, the derived architecture tree, and the
repository files. Selecting a tree row updates the map; double-clicking a node
opens its dossier. **Read source** opens the first mapped file and highlights
the first mapped symbol line when available. **Copy path** copies the source
path.

The map starts with systems, subsystems, and components. Interfaces, data
stores, and external systems are available through **Filter**. The map
overview names the system capabilities and data boundaries. Selecting a node
only updates emphasis and direct connections; it does not restart the layout.

The node dossier shows the deterministic summary, public surface, direct
relations, and mapped implementation files.

### Review

One queue for:

- pending design proposals;
- gap findings;
- findings that are open or need investigation.

Proposal detail shows the title, rationale, and a line diff against
`design/architecture.json`. Accept applies the typed operation after schema
validation; reject closes the proposal.

Finding detail shows severity, deterministic or AI-assisted origin, location,
and suggestion. Humans can confirm, reject, or mark a finding as needing
investigation.

Gap detail compares the derived and target sides, explains the gap, and links
back to Map or to proposal review.

## API

The workbench uses `/api/v1`.

- project, graph, implementation, source, flow, and finding routes;
- `POST /api/v1/projects/:id/analyze` and job polling;
- `GET /api/v1/projects/:id/source?path=...`, limited to files recorded in the
  latest snapshot;
- design routes under `/api/v1/design`: `target`, `proposals`,
  `proposals/:id/preview`, `proposals/:id/accept`, `proposals/:id/reject`, and
  `gap`.

Flow data remains available through the API and plugin but no longer has a
workbench view.

## Failure states

- No snapshot: show **Analyze**.
- Workspace changed after the snapshot: show the stale warning.
- Incompatible schema: refuse to render the affected data.
- Analysis failure: show the job error and retry.
- Invalid proposal: keep the proposal pending and show the validation error.
- Source unavailable: keep the map visible and show the source error.

## Acceptance

- Workbench opens on Map.
- Map to node to source drill-down works with one selection.
- Review treats proposals, gaps, and findings as one queue.
- Generated output cannot be edited through the API.
- Design changes only through human proposal decisions.
- Source is served only from the latest snapshot artifacts.
