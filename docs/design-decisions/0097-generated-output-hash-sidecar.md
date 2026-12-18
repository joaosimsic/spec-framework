# 0097 — Generated-output hash sidecar and read-only boundary

Status: accepted. Amends decisions
[0016](0016-generated-spec-product.md),
[0049](0049-generated-output-fidelity.md), and
[0063](0063-read-only-plugin-capture-tools.md) for checklist item 9.4.

## Context

Capture artifacts already verify manifest hashes, bindings, and hash chains,
while non-capture generated output relies on schema/version/reference checks
without a hash sidecar. Bundle manifests contain per-file hashes but have no
reader/verifier and omit documented renderer/input hash fields. Generated output
is read-only by application convention and `.gitignore`, not filesystem
immutability. The human decision is to add deterministic sidecar verification
and a documented read-only boundary without requiring immutable filesystem
flags.

## Decision

- Generated spec output is accompanied by a deterministic manifest/hash
  sidecar recording schema/analyzer/rule/prompt/model/renderer versions,
  canonical input hashes, snapshot binding, and SHA-256 hashes of generated
  files.
- Freshness verification reads the sidecar and manifest and distinguishes:
  - **tampered** output (hash/manifest/binding mismatch) as a verification
    error;
  - **stale** output (same artifact format but mismatched source snapshot or
    version/input binding) as an explicit stale state that blocks stale use;
  - valid/current output.
    Freshness never silently regenerates or trusts version/schema checks alone.
- Bundle manifest reader/verifier verifies every generated and included file
  hash, schema/version, and documented renderer/input hash fields. Missing,
  truncated, reordered, or mismatched manifest files fail verification with
  explicit reasons.
- Generated trees remain read-only at the application and export layers:
  writers refuse to overwrite existing generated output unless explicitly
  regenerating, exports never mutate generated artifacts, and `/spec/` stays
  gitignored. Decision does not require OS-level immutable/permission marking.

## Consequences

Positive:

- Tampered generated output is rejected rather than silently accepted because
  its schema version matches.
- Stale and tampered states are distinct and testable.
- Bundle consumers can verify manifests and provenance deterministically.

Negative:

- Regeneration writes an additional sidecar/manifest that must stay in sync
  with canonical output and migrations.
- Freshness checks add small I/O and hash cost.
