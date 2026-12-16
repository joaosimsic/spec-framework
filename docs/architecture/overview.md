# Architecture overview

The generated spec product has one evidence pipeline and one generated model.
Curated intent, proposals, and hash-locked approval are retired by decision
record [0016](../design-decisions/0016-generated-spec-product.md). The primary
use case is reviewing and judging AI-generated codebases from generated
evidence rather than reading generated source; see decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md).

## Pipeline

```mermaid
flowchart TB
    ROOT[Registered repository] --> SCAN[Scanner]
    SCAN --> IR[TypeScript analysis IR]
    IR --> ARCH[Generated architecture]
    IR --> REQ[Observed behavior records]
    IR --> CON[Observed contracts]
    IR --> VER[Verification records]
    IR --> FLOW[Static flows]
    IR --> LINEAGE[Source-system-sink lineage target]
    IR --> DIAG[Deterministic diagnostics]
    IR --> AI[Optional AI hypotheses]
    ARCH --> SPEC[Generated spec]
    REQ --> SPEC
    CON --> SPEC
    VER --> SPEC
    FLOW --> SPEC
    LINEAGE --> SPEC
    DIAG --> SPEC
    AI --> SPEC
    SPEC --> DB[SQLite snapshot]
    SPEC --> JSON[spec.gen.json]
    SPEC --> BUNDLE[Audit bundle]
    SPEC --> UI[Workbench Map]
    TARGET[Target app under declared scenario] -.-> CAPTURE[Workbench Run console capture]
    CAPTURE -.-> OBS[Session and observation evidence]
    OBS -.-> UI
    OBS -.-> DB
```

## Layers

| Layer                               | Source                                          | Authority     | Output                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------- | ----------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository evidence                 | Source files and manifests                      | Generated     | Files, symbols, imports, calls, entry points, data access                                                                                                                                                                                                                                                                              |
| Conceptual architecture             | Entry points, interfaces, calls, data access    | Generated     | System, subsystems, components, interfaces, data stores, external systems                                                                                                                                                                                                                                                              |
| Implementation mapping              | IR and behavior reachability                    | Generated     | Files and symbols mapped to conceptual elements                                                                                                                                                                                                                                                                                        |
| Observed behavior                   | Callables, control flow, declarations, calls    | Generated     | Behavior contracts, outlines, and entry behavior records                                                                                                                                                                                                                                                                               |
| Observed contracts                  | Package exports, routes, CLI, types, values     | Generated     | Contract and type/value definition records                                                                                                                                                                                                                                                                                             |
| Verification                        | Tests, compiler, configured checks              | Generated     | Verification targets and derived check runs                                                                                                                                                                                                                                                                                            |
| Flows                               | Resolved call graph and data access             | Generated     | Branch-aware entry paths to sources/sinks with explicit limits                                                                                                                                                                                                                                                                         |
| Source-system-sink lineage (target) | Behavior contracts, boundary roles, data access | Generated     | Directed source → processing → sink paths with explicit unknowns                                                                                                                                                                                                                                                                       |
| Runtime capture (partial)           | Input: declared scenario and console actions    | Generated     | Sandbox launch, CLI/HTTP/queue capture, sessions/observations, entry-surface static linkage, `REV-004` mismatch findings, Review annotations, read-only query/plugin findings, Map/Pipeline entry-surface overlay, promotion (0052, 0057–0070); broker transports, internal linkage, deeper reconciliation, and deeper overlays target |
| Diagnostics                         | Graph metrics, cycles, mapping coverage         | Deterministic | Findings and evidence-bound review findings                                                                                                                                                                                                                                                                                            |
| AI interpretation                   | Generated context                               | AI-inferred   | Hypotheses and explanations                                                                                                                                                                                                                                                                                                            |

No layer claims approval or completeness.

## Sources of truth

| Concern                              | Source                                          |
| ------------------------------------ | ----------------------------------------------- |
| Repository files and metadata        | Filesystem and Git                              |
| Symbols, calls, imports, data access | Analysis IR                                     |
| Architecture hierarchy               | Behavior-derived reconstruction                 |
| Observed behavior                    | Behavior graph and entry anchors                |
| Observed contracts                   | Generated contract collector                    |
| Verification evidence                | Generated check and test collectors             |
| Flows                                | Flow analyzer                                   |
| Source-system-sink lineage (target)  | Behavior contracts, boundary roles, data access |
| Runtime capture (partial)            | Run surface, sandboxed scenario session         |
| Deterministic findings               | Diagnostics engine                              |
| AI hypotheses                        | Validated AI output, clearly labeled            |
| Snapshots                            | Local SQLite                                    |
| Portable output                      | `spec/generated/spec.gen.json`                  |
| Human review metadata                | `.spec/` annotations                            |
| Readable output                      | Generated audit bundle                          |

## Inputs and outputs

Inputs:

- registered repository root;
- `spec-framework.json` at repository root;
- Git state;
- optional analysis roots and exclusions;
- optional configured external checks;
- optional AI provider configuration outside the repository;
- declared runnable scenario configuration and captured runtime sessions from
  decision 0057; human console launch remains target direction (decision 0052).

Outputs:

```text
.spec/analysis.sqlite
spec/generated/spec.gen.json
spec/generated/analysis.gen.json
spec/generated/architecture.gen.c4
spec/generated/requirements.gen.sdoc
spec/audit/
.spec/runtime/                   # runtime capture sessions/observations and LCOV evidence
```

Runtime capture writes only runtime observation artifacts under `.spec/`; it
never writes `spec/generated/`, source files, or `design/`.

`spec/` contains generated output only. `spec-framework.json` is the committed
input. Do not hand-edit generated files.

## Failure behavior

- Missing or unreadable repository root fails the analysis request.
- Unresolved calls become findings or unknowns, never guessed edges.
- Missing optional checks are reported as unknowns.
- A failed analysis never deletes the last successful snapshot.
- A stale snapshot is shown with its commit and version metadata.
- AI failures never block deterministic analysis.
- AI output with invalid references is rejected.
- Workbench failure never changes generated output.
- Target direction: failed runtime capture reports the process or sandbox error,
  cleans up the session, and keeps the last captured evidence.
