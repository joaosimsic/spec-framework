# Glossary

| Term                       | Meaning                                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Analysis IR                | Language-neutral representation of files, symbols, calls, imports, entry points, and data access.                                                    |
| Analyzer version           | Version of the analysis implementation that produced a snapshot.                                                                                     |
| Audit bundle               | Generated readable output containing the generated spec, evidence, flows, findings, and manifest.                                                    |
| Confidence                 | Generated evidence class: observed, inferred, ambiguous, or unknown.                                                                                 |
| Contract record            | Observed public surface generated from manifests, exports, routes, or configured checks.                                                             |
| Deterministic finding      | Rule-based diagnostic reproducible from a snapshot.                                                                                                  |
| Entry point                | CLI, route, library API, job, or event handler where execution enters the system.                                                                    |
| Evidence                   | Source location, tool result, or check output supporting a generated record.                                                                         |
| Flow                       | Bounded static path from an entry point through resolved calls to sources or sinks.                                                                  |
| Review finding             | Evidence-bound deterministic or AI-assisted finding about behavior quality, boundaries, duplicated logic, or inconsistencies; never a verdict.       |
| Source-free comprehension  | Understanding and reviewing behavior, types, flows, boundaries, and findings from generated output without opening source; the substrate for review. |
| Source boundary            | Directional external input or data-origin crossing into the system: file read, network input, database read, environment, queue, stdin, CLI input.   |
| System interior            | Owned internal components, interfaces, callables, state, and control flow that receive, transform, route, persist, or branch on information.         |
| Sink boundary              | Directional external output or effect crossing out of the system: file write, network output, database write, queue publish, stdout, process.        |
| Boundary crossing          | Directed, evidence-bound movement across the system boundary as a source or sink role; never an internal component kind.                             |
| Source-system-sink lineage | Bounded branch-aware path from source boundary through processing/state steps to sink boundary, with evidence, confidence, and explicit unknowns.    |
| Behavior duplication       | Repeated or scattered implementation of the same normalized behavior across callables, components, or paths; a review signal.                        |
| Boundary violation         | A source/sink crossing or dependency from an owner that should not access that boundary, or a path that bypasses an interface/capability.            |
| Behavior outline           | Deterministic readable rendering of a behavior contract with declarations, control flow, calls, effects, and unknowns.                               |
| Type/value definition      | Generated readable record for an interface, type alias, enum, class shape, or exported value.                                                        |
| Branch-aware flow          | Entry-point flow with bounded path alternatives and explicit truncation limits/unknowns.                                                             |
| Generated spec             | Canonical `spec/generated/spec.gen.json` produced from one snapshot.                                                                                 |
| Generated architecture     | System/subsystem/component hierarchy reconstructed from repository behavior.                                                                         |
| Mapping                    | Generated link from a conceptual element to files and symbols.                                                                                       |
| Observed behavior          | Generated description of behavior supported by source evidence; not a normative requirement.                                                         |
| Provenance                 | Origin of a generated record, such as source path, tool, or model.                                                                                   |
| Rule version               | Version of deterministic diagnostics used by a snapshot.                                                                                             |
| Snapshot                   | Recorded analysis result for a commit and set of versions.                                                                                           |
| Unknown                    | Explicit gap where analysis cannot determine the value.                                                                                              |
| AI hypothesis              | Evidence-bound, schema-validated interpretation; never a verdict or approval.                                                                        |
| Target design              | Authored architecture in `design/architecture.json`; human-owned, never generated.                                                                   |
| Target element             | Designed system, component, interface, data store, or external system with a responsibility.                                                         |
| Anchor                     | Optional authored hint (package, command, route) used to match a target element to derived code.                                                     |
| Design proposal            | Typed operation drafted from an LLM discussion; applied only after human acceptance.                                                                 |
| Gap finding                | Deterministic plain-language difference between the derived architecture and the target design.                                                      |
| Gap engine                 | Rule engine comparing derived elements and relations against the target design.                                                                      |
| Workbench                  | Local human surface: Map/Pipeline for architecture, behavior, types, and flows; Review for proposals, gaps, findings. Source is optional evidence.   |
| Registered root            | Canonical local directory explicitly allowed for analysis.                                                                                           |
