# System workspace

Status: implemented as the Map surface of the workbench.

## Purpose

The workbench is the primary place to understand a repository. The Map surface
answers two questions together:

1. What is the derived system?
2. How is each part implemented, and where is its source?

The Review surface handles the separate decisions: target-design proposals,
gaps, and findings.

## Navigation

The rail has two destinations:

| Surface | Purpose                                                               |
| ------- | --------------------------------------------------------------------- |
| Map     | Derived architecture tree, map, node dossier, repository, and source. |
| Review  | Pending proposals, gap findings, and actionable findings.             |

The legacy System, Flows, Findings, Target, Gap, Architecture, Code Map,
Overview, Compose, Rework, Verification, Interpretations, Evolution, and
Generated documents workbench views are retired.

## Layout

- **Rail**: Map and Review.
- **Navigator**: project search, architecture tree, repository files, or the
  Review queue.
- **Workspace**: top bar plus map, node split, source reader, or review reader.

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
- mapped implementation files.

Selecting a file opens the source reader. The pinned map keeps the selected
element and its neighborhood in view.

## Map

- full derived architecture by default;
- filters for element kinds;
- selected node halo and edge labels;
- warning treatment for nodes mentioned by gap findings;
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
- no pending review items.

## Write boundary

| Context               | Allowed                        |
| --------------------- | ------------------------------ |
| Generated graph       | Read-only                      |
| Generated spec        | Read-only                      |
| Findings status       | Local annotation in `.spec/`   |
| `spec/generated/`     | Never written by the workbench |
| `spec-framework.json` | Read-only                      |
| Snapshot database     | Analysis jobs only             |
| `design/`             | Proposal decisions only        |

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
- Review handles proposals, gaps, and findings from one snapshot and one design.
- No directory-derived conceptual node exists in the primary graph.
- No curated model or approval path exists in the workbench.
