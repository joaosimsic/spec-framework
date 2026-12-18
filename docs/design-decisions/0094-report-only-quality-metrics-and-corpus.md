# 0094 — Report-only quality metrics, calibration, and human-run corpus

Status: accepted. Amends decisions
[0053](0053-output-quality-tests.md),
[0056](0056-review-finding-contract.md), and
[0068](0068-runtime-reconciliation.md) for checklist items 0.7, 7.5, 7.6,
7.8, 7.9, 7.10, 11.3, and 11.5.

## Context

The output-quality harness, rubric, reviewer/verifier roles, seeded review
fixtures, legacy retirement, and report schemas exist. What remained open was
whether to invent numeric calibration and gate thresholds now, how to measure
key-information display and discoverability, how remaining refinements are
tracked, which metric formulas to report, and how real-repository evaluations
are sourced and run.

The human decision is to keep those measurements report-only: deterministic
facts may gate, while calibration, discoverability, precision/recall, source
agreement, run-stability, and refinement metrics are reported without invented
numeric pass/fail thresholds until a real-corpus threshold decision is recorded.

## Decision

### Deterministic gates versus report-only metrics

- Deterministic gates cover only decided objective invariants:
  - zero source-dependent fair answers for declared sealed reviewer tasks;
  - zero unsupported claims in reviewer answers and reports;
  - complete required reviewer task coverage for the declared scope;
  - frozen output/packet bindings, hashes, staleness rejection, and repeatable
    report reproduction;
  - reviewer and source-verifier separation, with no approval or verdict power
    from evaluation;
  - absence of legacy-old-goal evidence from current output-quality gates.
- Numeric thresholds and pass/fail gates for calibration, hidden-gap gating,
  discoverability, precision/recall, source agreement, run stability, and
  refinement actionability are **not** invented by this decision. Those values
  are computed and reported as report-only metrics. A later human decision may
  set thresholds after real-corpus evidence exists.
- Provider behavior stays as decided: local OpenAI-compatible endpoint is the
  default, remote providers are explicit opt-in with redaction, and no
  provider mode beyond implemented and explicitly configured adapters is
  claimed. Seeded deterministic review precision/recall 1.0 is evidence for
  the seeded fixture gate, not a live-codebase calibration claim. Capture
  divergence base rates, coverage, false-positive budgets, and divergence
  precision/recall targets remain documented report-only targets.

### Discoverability, refinements, and metrics

- Key-information visibility is measured by structured report data that records,
  for each declared fact/task, whether it was displayed or discoverable, the
  surface location, and any explicit missing or hidden-information gap. The
  result is report-only and cites where information appears; no hidden
  information is counted as present merely because it exists in JSON.
- Remaining refinements are reported from per-report suggestions into a
  cross-report refinement ledger with evidence, target surface, lifecycle/open
  and closed state, and closure evidence. Actionable refinements feed the
  refinement suggestion loop; closure tracking is explicit and report-only,
  not a calibrated pass/fail score.
- Quality metrics are tracked separately from code correctness and include
  reviewer task completion, key-information visibility, review-defect
  precision/recall where truth labels are declared, lineage clarity,
  runtime-capture clarity, source agreement, unsupported claims, unknown
  calibration, refinement actionability, and run stability. Missing fields are
  added with explicit definitions and report-only output; no formula is hidden
  or conflated with deterministic correctness gates.
- Output-quality evidence combines seeded/fixture deterministic checks with
  report-only live metrics. It never claims calibrated confidence or numeric
  threshold satisfaction without a later threshold decision.

### Human-run real-repository corpus

- Real-repository output-quality evaluations use a configurable, human-run
  corpus procedure: repository selection, snapshot/version pinning, repetition
  count, provider/model configuration, privacy/redaction rules, and stored
  run artifacts are operator-configured and documented. Automated checklist
  roles and plugin/agent tools do not launch runtime captures or live reviewer
  runs.
- Seeded fixtures and hidden-information fixtures remain the automated proof
  surface. Real-corpus results are report-only until a human records numeric
  calibration thresholds.

## Consequences

Positive:

- Progress on schemas, discoverability reporting, refinement tracking, metric
  definitions, and corpus procedure is no longer blocked on guessing numeric
  thresholds.
- Report-only metrics remain honest and cannot overclaim calibrated quality.
- Agents cannot trigger live captures or reviewer runs implicitly.

Negative:

- Tuning prompts, providers, and confidence mappings remains a human-driven
  empirical exercise until thresholds are recorded.
- Report-only metrics require reviewers to interpret trends rather than rely
  on a single automated pass/fail score.
