# 0028 — Candidate delta guard and expected deltas

Status: accepted.

## Context

Decision [0027](0027-refinement-verification-retries.md) added verification
retries. A real run then showed the remaining waste: two candidates passed the
gate, but the generated packet did not change. Both candidates consumed a blind
judge and were rejected for the same baseline defects. One blind analysis was
also empty.

The gate proves code, tests, and determinism. It does not prove that the
candidate changed the generated representation. Without that proof, a
test-only or ineffective patch can reach the judge and burn a retry.

## Decision

- Extend the packet delta to cover enforceable sections: components, relations,
  boundaries, flows, findings, unknowns, and coverage.
- After a candidate gate passes and the packet is built, compare the candidate
  delta with the last accepted packet before starting blind or judge.
- A candidate with no changed section is rejected before blind/judge as
  `candidate produced no generated-output change`.
- Every plan item must declare `expected_delta` sections. The candidate must
  change at least one planned section. A mismatch is rejected before
  blind/judge.
- A pre-judgment rejection consumes the verification retry budget and starts
  the next candidate from the accepted commit. It never promotes and never
  enters the final patch.
- Pre-judgment rejections record revision, attempt, reason, plan, gate,
  candidate patch, delta path, expected sections, and changed sections. The
  report lists them separately from judged evaluations.
- Blind analysis must contain at least one component. An empty blind analysis
  is rejected and the run stays in the blind phase so the orchestrator can
  retry the blind role.
- The packet delta version becomes 2. Old delta artifacts remain readable by
  the presenter as legacy shapes, but new runs use the enriched sections.

## Consequences

Positive:

- Ineffective candidates stop before blind and judge.
- Plans state the observable packet movement they promise.
- The report explains why a candidate was rejected without a judgment.
- Empty blind analyses no longer become judge input.
- Verification retries are spent only on candidates that changed the output.

Negative:

- A candidate that changes only an unlisted section, such as architecture
  summary text, is rejected unless coverage is declared.
- The delta guard adds a packet read and comparison per gate pass.
- Plans must be more specific; vague plans fail validation earlier.

## Rules

- Never start blind or judge when the candidate delta is missing or unchanged
  in every planned section.
- Never promote a pre-judgment rejection.
- Never let an empty blind analysis advance to judge.
- Never treat the delta guard as approval; it only rejects no-op candidates.
- Keep the accepted packet as the delta base for every retry.
