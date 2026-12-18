# Verification records

Generated verification records connect observed targets to tests, compiler
checks, and configured external commands. Canonical verification targets are
deterministic. Actual check outcomes are recorded as separate verification runs.

## Methods

- `compiler`: typecheck or build result from a configured command;
- `test`: test file or test symbol linked to an observed target;
- `analysis`: deterministic analysis result;
- `inspection`: generated evidence requiring human reading;
- `external`: configured external checker or validator.

## Verification runs

`spec check` executes configured commands and stores a derived run:

- snapshot and canonical spec hash;
- runner version and timestamp;
- overall result and consistency errors/warnings;
- per-check command, working directory, exit code, timeout flag, duration,
  result, confidence, bounded output, output hash, and input hashes.

`spec check` also validates generated boundaries, lineage, findings, and
evidence labels through the generated-spec validator, and validates local
(`.spec/runtime/`) and promoted (`scenarios/`) runtime captures against the
current snapshot binding (commit, snapshot ID, analyzer version) without
mutating capture artifacts or launching a sandbox: tampered, missing,
incomplete, or manifest-mismatched captures are errors that fail the run and
exit 1; integrity-valid captures bound to another snapshot are warnings shown
in human and `--json` output and recorded with the run without failing it;
current captures are silent.

Runs are stored in `.spec/analysis.sqlite` and
`spec/generated/verification.gen.json`. They never mutate `spec.gen.json` and
never approve a requirement.

AI may explain failed or missing checks through `spec interpret --kind
verification`. AI interpretations are stored separately in
`spec/generated/interpretations.gen.json` and never change a result.

## Runtime evidence (implemented, separate artifacts)

Decision [0052](../design-decisions/0052-interactive-runtime-capture.md) adds
explicit runtime capture as separate evidence (partially implemented:
entry-surface observations, static linkage, and read-only findings; internal
callable observation remains target direction). Observed
observations are linked to a captured session and snapshot, labeled
scenario-scoped, and never mutate canonical verification targets or grant
approval. Captured evidence follows the same redaction and stale-artifact rules
as ingested coverage.

```json
{
  "id": "VER-...",
  "method": "test",
  "title": "annotation survives re-analysis",
  "target": "REQ-...",
  "result": "passed",
  "evidence": [{ "kind": "test", "file": "tests/analysis-api.test.ts", "line": 31 }],
  "confidence": "observed"
}
```

## Rules

- Verification records are generated output.
- A passing check proves only the configured command result.
- Missing coverage becomes a finding or unknown, not a silent pass.
- External checks are optional and recorded with tool versions and input hashes.
- No verification record approves a requirement.
- No formal proof is claimed unless an external formal checker produced the
  evidence.
