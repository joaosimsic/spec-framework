# Audit bundle

The audit bundle is a generated, read-only rendering of one generated spec
snapshot.

## Contents

```text
manifest.json
spec.gen.json
index.html
spec.pdf
boundaries.json
lineage.json
flows.json
findings.json
verification.json
interpretations.json
evidence.json
```

Generated-spec v7 includes the directional boundary catalog in
`boundaries.json`, branch-aware lineage nodes and paths in `lineage.json`, and
both in `spec.gen.json`. Target direction from decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) adds
review findings to the bundle when the spec model carries them. Target direction from
decision [0052](../design-decisions/0052-interactive-runtime-capture.md) adds
runtime capture session/observation summaries, artifact hashes, and
static/runtime divergence findings when present, clearly labeled
scenario-scoped evidence.

## Rules

- Deterministic for the same snapshot and renderer version unless a derived
  verification run is included.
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
