# Audit bundle

The audit bundle is a generated, read-only rendering of one generated spec
snapshot.

## Contents

```text
manifest.json
spec.gen.json
index.html
boundaries.json
lineage.json
flows.json
findings.json
verification.json
interpretations.json
evidence.json
evidence-labels.json
```

Generated-spec v8 includes the directional boundary catalog in
`boundaries.json`, branch-aware lineage nodes and paths in `lineage.json`,
review findings with enum confidence and comparative fields in
`findings.json`, and all of them in `spec.gen.json`. Decision
[0082](../design-decisions/0082-evidence-labels.md) adds
`evidence-labels.json` with canonical normalized label counts and renders the
same counts in `index.html`. Including runtime capture session/observation
summaries, artifact hashes, and static/runtime divergence findings in the
bundle remains target direction from decision
[0052](../design-decisions/0052-interactive-runtime-capture.md) (CHECKLIST
section 8). Decision
[0068](../design-decisions/0068-runtime-reconciliation.md) recomputes
`REV-004` unexpected-entry-surface findings read-only on capture session detail,
and decision
[0069](../design-decisions/0069-runtime-findings-review-query.md) exposes them
in Review, query, and plugin surfaces; bundle inclusion and
dead-behavior/resolved-unknown findings remain target.

## Rules

- Deterministic for the same commit, analyzer, schema, rule, prompt, model,
  and renderer versions unless a derived verification run is included;
  `spec.gen.json`, standalone boundaries, lineage, flows, findings, evidence,
  and evidence-label files use canonical record ordering and key-sorted JSON
  serialization. Timestamps are metadata, not identity. A captured session set
  is not an input to snapshot or bundle determinism.
- No approval lock.
- No proposal change report.
- No hand-edited content.
- No absolute paths.
- No secrets.
- Every rendered section cites generated identity and evidence.
- Verification and AI interpretation artifacts are derived evidence, not snapshot
  determinism.

## Manifest

The manifest records:

- snapshot ID;
- commit and dirty state;
- analyzer, schema, rule, prompt, and model versions;
- output hashes;
- renderer version;
- input hashes.

## Review

Reviewers use the bundle to inspect:

- generated architecture;
- observed behavior records and behavior outlines;
- observed contracts and type/value definitions;
- verification and evidence;
- flows, source-system-sink lineage, limits, and unknowns;
- diagnostics, review findings, and AI hypotheses.

The bundle is evidence for judgment. It is not an approval record.
