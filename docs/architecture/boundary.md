# Internal and external boundary

Status: accepted. The Paper workbench design and the concentric Map are
implemented. See [0034](../design-decisions/0034-concentric-boundary-map.md).
Directional boundary endpoints and crossings from decision
[0054](../design-decisions/0054-directional-boundary-model.md) are implemented
in generated spec v7+ as a separate `boundaries` section, with branch-aware
lineage paths in the `lineage` section from decision
[0055](../design-decisions/0055-lineage-path-contract.md). Workbench lineage
presentation is implemented in the Pipeline panel and Map node dossiers from
decisions
[0079](../design-decisions/0079-pipeline-lineage-panel.md) and
[0080](../design-decisions/0080-map-boundary-lineage-evidence.md), and the
runtime entry-surface overlay from decision
[0070](../design-decisions/0070-capture-trace-overlay.md); Map-wide directional
geometry and deeper internal overlays remain target direction from decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md); see
[data lineage](data-lineage.md).

## Purpose

The generated Map must answer one question before any other: what belongs to
the codebase, what crosses its edge, and what does it merely depend on? The
current Map shows internal capabilities, interfaces, data stores, external
systems, package imports, and runtime built-ins as peer clusters. A human
cannot tell which nodes are machinery, which are surfaces, and which are
dependencies.

The Map becomes a concentric boundary model:

- **Internal machinery** is code the repository owns and controls. It is shown
  as capability clusters, not isolated nodes.
- **Boundary interfaces** are the surfaces through which the outside enters or
  leaves.
- **External points** are dependencies the codebase does not control.

## Layers

| Layer              | Generated evidence                          | Map treatment                                          | Meaning                                              |
| ------------------ | ------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------- |
| Internal machinery | `system`, `subsystem`, `component`          | Cluster shells with labels, counts, child capabilities | Codebase owns and changes it                         |
| Boundary interface | `interface`, entry-point surface            | Ports on the boundary ring                             | Codebase owns the surface; outside crosses here      |
| External point     | `data_store`, I/O-bearing `external_system` | Detached points outside the ring                       | Codebase depends on it; it is not codebase machinery |

Files, symbols, directories, packages, and runtime built-ins never become Map
nodes.

## Source-system-sink roles

Decision [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md)
adds direction to the same boundary model:

- **Source boundary** crossings are external inputs or origins entering the
  system: file reads, network input, database reads, environment/configuration,
  queue messages, standard input, CLI input, and comparable inputs.
- **System interior** is owned internal machinery that receives, validates,
  transforms, combines, persists, branches on, and routes information.
- **Sink boundary** crossings are outputs or effects leaving the system: file
  writes, network output, database writes, queue publishes, standard output,
  external processes, and comparable effects.

Source and sink are boundary roles, not new internal component kinds. An
external point or store can be a source role for reads and a sink role for
writes. Crossing edges are directed and evidence-bound, with resolved target or
explicit unresolved marker, confidence, and unknowns. The concentric geometry
stays: internal components inside, interfaces/crossings on the boundary,
external points outside. Runtime capture from decision
[0052](../design-decisions/0052-interactive-runtime-capture.md) overlays
observed entry-surface crossings on the same roles from decision
[0070](../design-decisions/0070-capture-trace-overlay.md); deeper internal
overlays remain target direction. Observation never turns a source
or sink into an internal component or claims completeness.

## External point taxonomy

| Point type    | Examples                                      | Evidence                                                       |
| ------------- | --------------------------------------------- | -------------------------------------------------------------- |
| Storage       | SQLite database, filesystem                   | `data_store` database or filesystem channel                    |
| Network       | AI provider, configured endpoint, remote host | `data_store` network channel or `external_system` network host |
| Platform      | OpenCode                                      | Host integration observed through a plugin import or interface |
| Process       | Git, spawned CLI tools                        | `external_system` process provenance                           |
| Configuration | Environment variables                         | `data_store` environment channel                               |
| Stream        | Queue, event stream, standard streams         | `data_store` queue, event-stream, or standard-stream channel   |

Included:

- SQLite and other observed databases.
- Filesystem access and named files.
- Environment variables and configuration inputs.
- Network hosts contacted by the code.
- Process commands the code spawns.
- OpenCode or another host platform the code integrates with.
- Queues, event streams, and standard streams.

Excluded from the boundary:

- Package imports such as React, Bun, Ajv, and Vite.
- Runtime built-ins such as `node:fs`, `node:path`, and `node:url`.
- Test-only dependencies.

Package imports and runtime built-ins remain implementation evidence. They may
appear in a dossier or source view, but never as Map external points.

## Rules

- Every internal capability belongs to a cluster shell.
- Cluster shells are internal-only. Interfaces and external points never get
  cluster shells.
- Clusters never cross the boundary ring.
- Boundary crossings never use cluster geometry.
- A cluster label carries its name, node count, and relation count.
- Cluster-to-cluster relations stay inside the internal region and show counts.
- Filtering never removes cluster shells. Hidden members disappear inside them.
- Every external relation crosses a named interface port.
- An interface port belongs to the boundary. It is never an external point.
- An external point never sits inside the internal region.
- A CLI invocation crosses the CLI interface. The terminal, script, or user is
  the external point.
- An HTTP endpoint is an interface port. The observed remote host is the
  external point.
- An OpenCode plugin surface is an interface port. The OpenCode platform is the
  external point.
- Unresolved I/O stays visible as an unresolved external point. It is never
  dropped.
- Generic channel records without an observed identity collapse into one
  "Other I/O" point per channel. Never invent a service name.
- Counts aggregate relations at the crossing. Clicking a crossing opens the
  exact relation rows and their evidence.
- Filtering never hides the boundary ring. Hidden members disappear inside
  their layer.

## Paper workbench changes

File: `spec framework`, Paper file `01M8P7DKAXAFGZF3HKR3JSQ5TG`.

### Map page

The radial overview keeps the same artboard frame, rails, navigator, top bar,
and zoom language. The scene becomes three concentric layers:

1. A large internal region holds the system center and five capability
   clusters: Analysis engine, Workbench, Design model, Gap engine, and
   Persistence.
2. A dashed boundary ring holds interface ports.
3. An outer band holds detached external points.

Each cluster shell carries its name, node count, relation count, child
capability labels, and internal cluster-to-cluster relation counts. The
Workbench cluster exposes Navigator, Reader, and Review. Cluster shells never
appear for interface ports or external points.

Ports:

- `Spec CLI` for command-line invocation.
- `Session` and `V1 endpoint` for HTTP.
- `Web UI app` for the application surface.
- `CLI plugin` and `OpenCode plugin` for published surfaces.

External points:

- SQLite, network, OpenCode, Git, filesystem, environment.

Edges:

- Internal relations stay faint and inside the region.
- Input crossings use the input color.
- Output crossings use the output color.
- External dependencies use the external color.
- Edge counts sit on boundary crossings, not on external points.

The navigator gains a `BOUNDARY` group with `Interfaces` and `External points`.
`ARCHITECTURE` stays internal only.

Screens:

- Radial overview: new boundary scene.
- Cluster expanded: selected Workbench cluster grows, reveals child labels and
  internal relation counts; other clusters dim.
- Port detail becomes boundary crossing detail.
- Filters: `Internal`, `Interfaces`, `External points`.
- Legend hover: layer legend, port marks, external point types, edge directions.
- Node selected and huge selection: dossier branches for internal node, port, and
  external point.
- External point selected: new `Map · External point selected` artboard for a
  focused dependency.
- Empty, stale, no relations, no implementation, huge overview, and scroll
  states: same boundary language and layout.
- Empty copy mentions internal capabilities, boundary interfaces, and external
  points.

### Components and States page

- Graph component section: replace the data-store and external cards with an
  external point card and its subtypes. Relabel the interface card as an
  interface port with direction and count.
- Add a `10 Boundary model` artboard: internal cluster shells, boundary
  anatomy, external points, interface port states, and implementation
  evidence.
- Boundary I/O and port inspector adopt the crossing model: internal cluster,
  interface port, external point, grouped evidence.

### Tokens and copy

- Reuse `--color-node-external` for external points.
- Reuse `--color-input` and `--color-output` for crossing directions.
- Add one boundary token only if `--color-rule-strong` is insufficient.
- Do not add subtype colors. Type is shown by marker and icon.
- Copy: "External systems" becomes "External points". "Data" becomes an
  external storage subtype. "Command line" becomes "CLI interface".
  "Application entry points" becomes "App interface". "Published interfaces"
  becomes "Plugin interfaces".

## Implementation

The Map derives the three layers in the workbench boundary model and renders
them with the scene layout:

- `src/workbench/web/map/scene/map-boundary-model.ts`
- `src/workbench/web/map/scene/map-scene.ts`
- `src/workbench/web/map/MapBoundaryShape.tsx`
- `src/workbench/web/map/BoundaryInspector.tsx`

The navigator, filters, legend, edge evidence, and source snippets are part of
the same surface. Package imports and runtime built-ins stay out of Map nodes.

## Acceptance checks

- SQLite, network, OpenCode, Git, filesystem, and environment sit outside the
  boundary; no package or runtime built-in does.
- Every external edge crosses a named port.
- Every internal capability sits inside one of the five cluster shells.
- No cluster shell appears for an interface port or external point.
- Internal machinery never appears outside the boundary.
- Interface ports never appear as external points.
- Filters keep the boundary visible and never remove cluster shells.
- Every changed artboard is screenshotted and checked for clipping and label
  collisions.
