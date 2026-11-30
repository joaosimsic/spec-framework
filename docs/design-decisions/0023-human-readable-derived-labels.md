# 0023 — Human-readable derived labels

Status: accepted. Supersedes the naming grammar in
[0017](0017-behavior-derived-architecture.md).

## Context

Generated labels used `<ROLE> <anchor>`, for example `API @scope/package` and
`FAMILY API`. The role was useful for machines but leaked analysis bookkeeping
into the Workbench, and package anchors turned the primary architecture into a
list of package names instead of capabilities.

## Decision

Conceptual labels are human-readable names derived from the same observed
behavior anchors.

- `label_role` and `label_anchor` stay in the generated record.
- `label` is a concise display name derived from the anchor and role.
- Package anchors render as package capabilities.
- CLI command anchors render as command names.
- Route anchors render as endpoint names.
- Data channels and external packages render as people-readable names.
- The label still records `label_evidence`.
- Directory and file names never become labels.
- Ambiguous behavior stays visibly ambiguous.
- AI cannot rename a generated element.

Examples:

| Evidence               | Label                   |
| ---------------------- | ----------------------- |
| HTTP route prefix      | `Health endpoint`       |
| CLI command            | `Analyze`               |
| Package export surface | `Spec framework CLI`    |
| Data channel           | `Database`              |
| External package       | `Node fs`               |
| Ambiguous cluster      | `Unclassified behavior` |

## Consequences

- The Map speaks in capabilities instead of evidence classes.
- Generated records keep the evidence role and anchor for audit and tooling.
- Merely changing an anchor can change the display label.
- Tests and documentation must validate evidence fields, not the old label
  grammar.
