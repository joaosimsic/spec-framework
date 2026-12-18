# 0099 — Backlog closure and decision-header maintenance

Status: accepted. Governs checklist items 5.3, 7.12, 10.10, 11.4, and 11.6.

## Context

Triage found four unchecked items whose substantive work is already
implemented and verified: 5.3 (gap-engine plain-language reporting), 10.10
(standing verification rule), 11.4 (design ownership and LLM-never-decides),
and 11.6 (legacy comprehension retirement). Item 7.12 remained partly blocked
because existing decision-record headers were stale and decision 0088 forbids
automated checklist roles from editing `docs/design-decisions/`. A human chose
in-place header amendments rather than superseding records.

## Decision

- Checklist items 5.3, 10.10, 11.4, and 11.6 are verified as implemented and
  checked off with their existing tests/docs/code evidence retained. No new
  mechanism is invented for them.
- For item 7.12, existing decision-record headers are amended **in place**
  rather than replaced by a new superseding record. In particular, headers for
  0032, 0037, 0050, and 0053 state the current refactored output-quality harness
  and report-only metrics/calibration status instead of the obsolete "legacy
  pending refactor" phrasing. This human-authored decision is the authorization
  for those decision-header edits; automated checklist roles remain forbidden
  from writing under `docs/design-decisions/`.
- The remaining non-decision documentation sweep in 7.12 (roadmaps, evaluation,
  validation, plugin prompts/commands, README, and references) is implementable
  by a checklist worker after the human-authored header amendments land, with
  status wording consistent with report-only metrics and remaining target
  direction.
- Decision 0097/0094/0096/0098 and this decision are linked from `docs/index.md`
  as they land.

## Consequences

Positive:

- Already-implemented work is closed without redundant code changes.
- Decision records stay in place as stable references while headers accurately
  describe current status.
- Automated workers still cannot self-author or self-amend decisions.

Negative:

- Header amendments are a human/maintainer action; automated refactors must
  pause for human-authored decision-record edits when a header becomes stale.
