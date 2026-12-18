# Presentation and internal identity

## Purpose

Generated identity is for traceability and evidence. Humans reviewing a
repository — especially AI-generated code they do not want to read — need
labels, confidence, boundaries, behavior, lineage, findings, and unknowns that
support judgment.

## Two layers

| Layer      | Contents                                                       | Audience        |
| ---------- | -------------------------------------------------------------- | --------------- |
| Identity   | Generated IDs, provenance, confidence, hashes, diagnostics     | Tools and audit |
| Experience | Labels, paths, confidence phrases, relations, source locations | Humans          |

Identity remains the machine contract. Presentation is a deterministic
projection over generated output.

## Internal identity

Generated identity includes:

- element IDs such as `SYS-*`, `SUB-*`, `CMP-*`, `FILE-*`, `SYM-*`, `REQ-*`,
  `CON-*`, `VER-*`, `FIND-*`, and `EVD-*`;
- runtime capture session and observation IDs;
- canonical evidence labels: observed, static-inferred, unknown,
  AI hypothesis (decision [0082](../design-decisions/0082-evidence-labels.md));
- diagnostic codes such as `ARC-001`;
- snapshot, input, and output hashes.

These values remain in generated JSON, the snapshot database, and the audit
bundle.

## Display rules

1. Labels first.
2. Canonical evidence labels in plain language: “Observed”, “Static-inferred”,
   “Unknown”, and “AI hypothesis”; raw confidence, basis, and family tokens stay
   in technical details.
3. No internal ID prefixes by default.
4. Technical details reveal IDs, provenance, confidence, hashes, and
   diagnostics. Evidence-label counts use the same normalization across spec,
   query, packets, and workbench from decision
   [0082](../design-decisions/0082-evidence-labels.md).
5. Generated output is never labeled approved.
6. Source paths and line numbers are shown for generated elements that cite
   source evidence; elements without source evidence show an explicit unknown
   instead.
7. Unknowns and limits are visible; runtime observations are labeled
   “Observed in captured run” and scenario-scoped, never complete runtime
   behavior.
8. Accessibility uses human labels and stable focus order.

## Workbench

- Map: derived architecture and node dossier with behavior outlines, type
  context, data access, and tests; source reader is optional evidence
  drill-down. Node dossiers show owned directional boundary crossings and
  lineage context (implemented); a Map-wide directional boundary band and
  geometry remain target direction.
- Pipeline: branch-aware generated flows with conditions, rendered bounded
  path alternatives with an explicit count, and limits, plus implemented
  branch-aware source → processing/state → sink lineage chains with full
  condition/case/edge and state context, explicit unresolved crossings, and
  lineage steps linked to pipeline steps only on an exact node ref match.
- Review: pending proposals, gaps, and actionable review findings for
  duplicated behavior, bad boundaries, inefficient logic, and inconsistencies.
- Run surface drives declared scenarios through the console and shows observed
  session evidence with explicit unknowns. The entry-surface overlay on Map
  and Pipeline is implemented; deeper internal trace overlays remain target
  direction.
- Generated documents and query surfaces stay in the CLI and plugin.
- Source and sink boundaries are visually separate from internal processing;
  direction is shown by labels and edge direction, never color alone.
- Technical details are on demand.
- No approval or mapping curation controls.
- Finding annotations are local review metadata.

## Agent surfaces

- Query returns labels and confidence by default.
- `--json` returns generated identity.
- Agents cite generated IDs only when technical detail is requested.
- Agents never claim approval or verification beyond evidence.

## Audit exception

The audit bundle keeps full identity, hashes, provenance, and diagnostics. The
bundle is the technical record, not the default human interface.

## Acceptance criteria

- Default workbench and chat output contains no internal ID prefix or diagnostic
  code.
- Technical details reveal the complete generated identity record.
- Source locations are available for generated elements that cite source
  evidence; other elements show an explicit unknown.
- No presentation surface claims approval.
- The audit bundle is reproducible for the same snapshot and renderer version
  with canonical ordering; inclusion of runtime capture artifacts in the bundle
  remains target direction, so the bundle does not claim capture completeness.
