# 0041 — Validator cites packet evidence

Status: accepted. Amends [0033](0033-paged-frozen-interview-evidence.md) and
[0037](0037-interview-pipeline-hardening.md).

## Context

Decision 0038 added normalized behavior contracts for every first-party
callable. The frozen interview packet now has thousands of required sections.
For this repository it contains 4,287 required sections totaling 8,838,259
bytes.

Section delivery is capped at 24 KiB per call and the `spec-validate` agent has
`maxSteps: 80`. Replaying every required section needs at least 415 calls. A
validation run read 11 required sections and was blocked by the gate; it also
skipped two sections cited by report answers.

The answerer already must read every required section before recording answers,
and the frozen receipt proves it. Requiring the validator to replay the same
packet is infeasible and does not add independent coverage beyond the matrix and
source review.

## Decision

### Full exposure is answerer evidence

- The answerer receipt is frozen at `packet/presented/served.json`.
- The gate verifies that receipt covers every required manifest section before
  recording a verdict.
- The validator does not replay the full required packet.

### Validator evidence is cited evidence

- The gate requires the validation batch to read every packet section cited by
  report answers and grades.
- Every cited section id must exist in the frozen manifest.
- The validator may read extra sections when needed to judge a suggestion.
- A missing cited read rejects the verdict with the missing ids.

### Systematic coverage

- The frozen equivalence matrix and frozen source review carry systematic
  behavior coverage.
- Packet sections supply the frozen evidence the answerer used.
- The validator prompt instructs the agent to read cited sections only, not all
  behavior and dossier sections.

## Consequences

Positive:

- Validation is feasible at B2 packet scale.
- The validator reads the evidence it judges.
- Answerer coverage remains enforced.

Negative:

- The validator no longer independently replays the whole packet.
- A validator that skips a cited section is rejected at record time.
- Existing reports with an incomplete answerer receipt cannot validate.

## Rules

- Never require the validator to replay every required packet section.
- Never accept a verdict with an unread cited section.
- Never accept a verdict when the answerer receipt misses a required section.
- Never treat validator reads as a replacement for the matrix and source review.
- Never infer a cited section's content from generated output.
