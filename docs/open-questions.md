# Open questions

## Generated spec contract

- Should `spec.gen.json` be committed for review or always generated locally?
- Which generated requirement records are useful without implying normative intent?
- How should generated observed contracts represent compatibility uncertainty?
- How should generated verification coverage roll up without overstating tests?

## Architecture reconstruction

- Which package and directory heuristics produce the least ambiguous hierarchy?
- How should generated subsystems map to monorepo workspaces and multi-package roots?
- When should a directory become a component instead of a subsystem?
- How should generated ownership be represented when no manifest owner exists?

## Flows and lineage

- Which unresolved call patterns should become unknowns versus omitted edges?
- How should branches be represented without a full control-flow graph?
- What limits keep large-repository flows useful?
- If lineage traversal later needs limits on very large repositories, what
  configurable cutoffs and unknown markers are acceptable?
- How does the workbench page large lineage graphs without hiding records?

## Runtime capture

- Which OS-level sandbox backend should non-Linux platforms use, and when is a
  platform considered unsupported? Linux currently uses bubblewrap from
  decision
  [0058](design-decisions/0058-linux-sandbox-backend-and-launch-authority.md).
- How should promoted replay scenarios be reviewed and updated when the
  repository changes?

## AI

- Which hypotheses are safe to generate from bounded context?
- How should AI finding confidence be calibrated?
- How should prompt versions be compared across snapshots?

## Workbench

- How should generated documents be presented alongside graph views?
- How should deeper observed traces overlay static Map and Pipeline surfaces
  without implying complete runtime behavior? (The entry-surface overlay is
  implemented.)
- How should static/runtime divergence findings be prioritized and annotated?
- Should promoted runtime replay scenarios be committed, generated locally, or
  exported on demand?

## Migration

- How should curated spec users migrate without losing information?
- Should there be a one-time legacy import that produces generated output?
- When should curated source directories be removed automatically?
- How should repositories with no TypeScript sources be represented?

## Audit

- Which renderer should produce a PDF audit rendering, if one is added? (No bundle PDF is currently produced.)
- Should the audit bundle include full generated IR or only `spec.gen.json`?
- How should evidence from external checkers be hashed and reproduced?
- What is the minimum manifest for reproducibility?

## Privacy and security

- Which secret patterns must be excluded before scanning?
- How should remote AI providers prove redaction?
- How should registered roots be configured for multi-repository users?
- Which resource limits prevent denial of service on huge repositories?

## Resolved questions

- Runtime capture and divergence calibration base rates remain report-only until a
  later threshold decision; no numeric base rates are assumed now
  ([0094](design-decisions/0094-report-only-quality-metrics-and-corpus.md)).
- Provider modes stay limited to the implemented local OpenAI-compatible default
  and explicit remote opt-in with redaction; no provider mode beyond implemented
  and explicitly configured adapters is claimed
  ([0094](design-decisions/0094-report-only-quality-metrics-and-corpus.md)).
