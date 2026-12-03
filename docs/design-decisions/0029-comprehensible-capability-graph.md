# 0029 — Comprehensible capability graph

Status: accepted. Qualifies the entry-point component model of
[0017](0017-behavior-derived-architecture.md).

## Context

The generated Map must let a human engineer answer five questions without
opening source:

1. What is this system for?
2. What are its major capabilities and components?
3. What is each capability responsible for?
4. How do capabilities interact, and what flows through them?
5. What data stores, external systems, and unknowns bound the system?

The entry-point-only model failed the first two questions. Commands such as
`analyze`, `bundle`, and `check` appeared as components, while the capabilities
that implement them did not. Component interactions were hidden by default.
The refinement loop could judge the packet, but its scope excluded the
presentation and generation code needed to improve the Map.

## Decision

### Capability graph

- Entry points are behavior anchors, not automatically conceptual components.
- A capability is anchored by exported, service-like classes reached by entry
  behavior. A directory alone never creates a component.
- Capability candidates are grouped by their implementation module. Module
  evidence names the boundary; behavior evidence decides whether the boundary
  exists.
- CLI commands and routes remain entry points in the capability dossier.
- A command remains a top-level component only when no capability evidence
  covers it.
- Capability-to-capability calls and dependencies are first-class graph edges.
- Flows are summarized as capability sequences for human readers, while the
  full symbol trace stays available in the CLI and plugin.
- The Map shows capability interactions by default. Data stores and external
  systems remain a context layer.

### Refinement loop

- The blind reader must answer the five comprehension questions and mark
  unclear answers.
- The judge decides whether the generated output supplies each answer and
  reports missing or misleading answers as issues.
- The planner prefers changes that make capabilities and interactions clear.
- Candidate scope includes derivation, generation, and Map presentation:
  `src/analysis`, `src/architecture`, `src/flows`, `src/spec`,
  `src/diagnostics`, `src/implementation`, `src/generation`,
  `src/workbench`, `src/design`, `src/gap`, `src/query`, and `src/config`.
- `src/refinement` stays outside candidate scope so the loop cannot modify its
  own referee.
- Plans are checked against the allowed scope before a candidate is created.
- The deterministic analyzer removes generated state before both runs, not
  only between them.

## Consequences

Positive:

- The Map answers composition and interaction questions from capability
  nodes and visible relations.
- CLI commands no longer dominate the conceptual hierarchy.
- The loop can improve both what is derived and how it is shown.
- Scope failures no longer consume a full candidate revision.

Negative:

- Module evidence influences capability boundaries, although directory names
  alone still cannot create or name a component.
- More capability nodes may appear than the old command hierarchy.
- Presentation changes require screenshot review because deterministic checks
  cannot prove readability.
- The blind and judge schemas gain a required comprehension section.

## Rules

- Never create a capability solely because a directory exists.
- Never show only hierarchy edges by default when capability relations exist.
- Never let the loop edit `src/refinement`.
- Never accept an output that leaves a comprehension answer clear=false unless
  the judge explains why the limitation is acceptable.
- Never replace deterministic summaries with AI-written prose.
