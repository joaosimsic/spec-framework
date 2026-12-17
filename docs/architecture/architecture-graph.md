# Architecture graph and traceability

Status: implemented. Generated-spec v8 uses behavior-derived conceptual
architecture, relationship code evidence, complete behavior contracts,
type/value definitions, branch-aware flows, a separate directional boundary
section from decision
[0054](../design-decisions/0054-directional-boundary-model.md), branch-aware
lineage nodes and paths from decision
[0055](../design-decisions/0055-lineage-path-contract.md), and review finding
records from decision
[0056](../design-decisions/0056-review-finding-contract.md). Deterministic
review signal detectors `REV-001`–`REV-003` are implemented from decision
[0066](../design-decisions/0066-review-signal-detectors.md), with `REV-005`
scattered behavior from decision
[0071](../design-decisions/0071-scattered-behavior-detector.md) and `REV-006`
configured boundary ownership violations from decision
[0072](../design-decisions/0072-boundary-ownership-policy.md) and `REV-007`
configured unexpected source-to-sink paths from decision
[0073](../design-decisions/0073-source-to-sink-policy-detector.md) and `REV-008`
repeated boundary work from decision
[0078](../design-decisions/0078-repeated-boundary-work-detector.md) and
`REV-009` shared boundary ownership from decision
[0081](../design-decisions/0081-shared-boundary-ownership-detector.md), and
`REV-010`–`REV-012` mixed, bypassed, and leaked boundary detectors from decision
[0083](../design-decisions/0083-boundary-violation-detectors.md), and
`REV-013`–`REV-015` unnecessary indirection, repeated conditions, and redundant
branches from decision
[0084](../design-decisions/0084-inefficiency-indirection-detectors.md), and
`REV-016`–`REV-020` consistency drift detectors for error, state, type,
configuration, and data handling from decision
[0085](../design-decisions/0085-consistency-drift-detectors.md), and
`REV-021`–`REV-022` behavior and implementation ownership detectors from
decision [0086](../design-decisions/0086-ownership-detectors.md); remaining
review signal categories remain target direction from decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md).

The architecture graph is generated from one analysis snapshot. It separates the
conceptual system from its implementation.

## Conceptual graph

| Node kind         | Meaning                                                |
| ----------------- | ------------------------------------------------------ |
| `system`          | Generated project boundary                             |
| `subsystem`       | Behavior family                                        |
| `component`       | Capability or behavior unit                            |
| `interface`       | CLI, HTTP, library, event, or configured entry surface |
| `data_store`      | Observed data boundary                                 |
| `external_system` | External package or service                            |

Conceptual edges:

| Edge               | Meaning                           |
| ------------------ | --------------------------------- |
| `calls`            | Cross-component call              |
| `exposes`          | Component exposes an interface    |
| `implements`       | Component implements an interface |
| `imports`          | Cross-component import            |
| `inherits`         | Cross-component inheritance       |
| `reads` / `writes` | Data access                       |
| `references`       | Symbol reference                  |
| `uses_external`    | External system dependency        |

Every edge carries `confidence`, `provenance`, and `resolution`.

## Behavior links

[0038](../design-decisions/0038-behavioral-equivalence.md) adds behavior
contracts between implementation symbols and conceptual owners.

- A `BEH-` record belongs to one callable and, when mapped, one component or
  interface.
- Behavior links carry `file:line:column` anchors for conditions, returns,
  throws, side effects, and external calls.
- Normalized expressions are allowed; raw function bodies and full source files
  remain forbidden.
- Secret-like literals are redacted before the record or packet is persisted.
- Unresolved dynamic behavior is an unknown, not a graph edge.
- Behavior nodes carry callee links and declaration/statement semantics; type
  and value definitions connect to their owners. These records make the graph
  a source-free comprehension surface, not a pointer back to source.

## Source-system-sink crossings

Decision [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md)
adds directional boundary roles to the graph:

- source crossings enter from external source boundaries;
- sink crossings leave toward external sink boundaries;
- internal components and interfaces process information between crossings;
- source and sink are roles on boundary endpoints, never internal component
  kinds;
- one endpoint may be both source and sink when read and written;
- every crossing and lineage path carries evidence, confidence, and explicit
  unknowns.

The Map keeps the concentric boundary model: internal components stay inside,
interfaces and crossings sit on the boundary, and external points stay outside.
See [data lineage](data-lineage.md).

## Implementation graph

Implementation nodes:

- file;
- module;
- class;
- interface;
- function;
- method;
- property;
- constant;
- type alias;
- enum.

Implementation edges:

- contains;
- imports;
- exports;
- calls;
- references;
- inherits;
- implements;
- reads / writes.

Implementation nodes never appear as conceptual architecture children.

## Mapping

Conceptual elements map to implementation:

```text
CMP-...
  -> FILE-src/config.ts
  -> SYM-src/config.ts#loadConfig
  -> SYM-src/config.ts#saveConfig
```

Mapping evidence includes:

- entry point reachability;
- public surface reachability;
- direct calls;
- import proximity;
- data access;
- test references;
- package metadata.

Module and directory similarity are supporting evidence only. Capability
boundaries are named only when exported service behavior anchors them. See
[0029](../design-decisions/0029-comprehensible-capability-graph.md).

## Identity

- System: `SYS-<project>`.
- Subsystem: behavior-family identity.
- Component: sorted behavior anchors.
- Interface: entry kind and stable key.
- Data store: channel and stable target.
- External system: package or service.
- File: `FILE-<relative-path>`.
- Symbol: `SYM-<relative-path>#<qualified-name>`.
- Mapping: `MAP-<conceptual>-<implementation>`.

Directory renames do not change conceptual identity.

## Reconstruction

The behavior graph starts from:

- entry points;
- exported package surfaces;
- application mains;
- CLI commands;
- HTTP route groups;
- events and jobs;
- configured entry points.

Entry points seed behavior. Exported service classes reached by that behavior
anchor capability components. CLI commands and routes become entry points
inside those capabilities instead of primary components. Capability segments
are grouped by implementation module, but a module without exported service
behavior never creates a component.

Code not reached by any anchor remains unassigned implementation. Code tied
between components at equal ownership distance forms one ambiguous
`Unclassified behavior` component instead, recorded as an ownership unknown.
Type-only package surfaces produce no entry point, flow, component, or
interface.

## Coverage

Generated coverage reports:

- conceptual components;
- mapped implementation;
- unassigned implementation;
- ambiguous mappings;
- entry points without observed sinks;
- behavior with no implementation;
- unknown boundaries.

Coverage is evidence, not a verdict.

## Snapshots

Each snapshot records:

- Git commit;
- analyzer, schema, rule, prompt, and model versions;
- conceptual and implementation counts;
- findings;
- coverage and unknown counts.

Comparison across commits uses stable conceptual and implementation identities.

## Workbench projection

The System projection reads:

- conceptual architecture;
- behavior summaries;
- implementation mappings;
- flows;
- findings;
- coverage.

The primary graph contains conceptual nodes only. Implementation is exposed
through the inspector, overlay, and source drill-down.

## Comprehension

The graph must answer, without source:

- what the system is for;
- which capabilities compose it;
- what each capability is responsible for;
- how capabilities interact and what flows through them;
- where information enters from source boundaries, how the system processes it,
  and where it leaves through sink boundaries;
- which data stores, external systems, and unknowns bound it.

The Map shows capability interactions by default. Data and external boundaries
remain a context layer; source-system-sink crossings make their direction
explicit.

## Invariants

- No conceptual component whose only evidence is a directory.
- No capability label without exported service or public behavior evidence.
- No file or symbol nodes in the conceptual hierarchy.
- No hidden unassigned implementation.
- No AI hypothesis presented as deterministic architecture.
- No generated output presented as approved intent.
