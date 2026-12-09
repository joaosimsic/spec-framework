# 0033 — Paged, frozen interview evidence

Status: accepted. Amends the delivery rules of
[0032](0032-interview-validation-pipeline.md). Amended by
[0038](0038-behavioral-equivalence.md),
[0040](0040-stale-report-recovery.md),
[0041](0041-validator-cited-packet-evidence.md),
[0044](0044-paged-complete-packets.md), and
[0045](0045-verifiable-source-review-and-answer-budget.md).

## Context

The interview pipeline sent one packet tool result and one validation context
result through the opencode host. Both exceeded the host tool-output cap. The
answerer received the first 51,200 bytes of a 91,982-byte packet, cut inside
the findings section. The same runs dropped every screenshot because the image
resizer rejected the attachments. Validation concatenated the 32 KiB report
with the full packet and was also truncated at 50 KiB.

The report stored packet source data but not the rendered text. Validation
re-rendered with current code, so it judged a packet the answerer never saw.
Those runs were rejected as duplicate suggestions even though the delivered
packet was incomplete.

## Decision

### Frozen view

- The interview service renders the packet once, after questions are recorded.
- The rendered text is split into ordered sections and written under
  `.spec/interviews/<report-id>/packet/presented/`.
- The manifest records section ids, titles, byte sizes, hashes, required flags,
  total bytes, and one packet view hash.
- The report stores the packet view hash, manifest path, total bytes, and the
  sections read by the answerer.
- A report is valid evidence only for its recorded packet view hash.

### Paged delivery

- `spec_interview_packet` returns questions and a small table of contents. It
  never returns the full packet text.
- `spec_interview_packet_section` returns requested sections. One call is
  capped at 24 KiB of section content and rejects larger batches instead of
  truncating.
- The answerer must fetch every required section before recording answers.
- Every answer cites `evidence_sections`; the service rejects unknown or
  unserved section ids.
- Read receipts persist in `presented/served.json`.

### Text-only AI delivery

- The answerer and validator receive frozen text sections, not screenshots.
- Screenshots remain available to humans and the workbench.
- The packet includes the workbench text view as a required section.

### Normalized behavior expressions

[0038](0038-behavioral-equivalence.md) extends the frozen text policy.

- Behavior sections may include normalized condition, return, throw, and
  side-effect expressions.
- Raw function bodies, whole files, and arbitrary source blocks remain
  forbidden.
- Secret-like literals are replaced with `[REDACTED]` before the packet view is
  frozen.
- Every expression carries an exact `file:line:column` anchor.
- Behavior sections use the same section hash, paging, and read-receipt rules as
  every other frozen section.
- A changed behavior section changes the packet view hash and stales old
  reports.

### Validation

- `spec_validate_context` returns the report, manifest, and view hash only. It
  never concatenates the packet.
- `spec_validate_packet_section` returns the frozen sections the answerer saw.
- The answerer receipt proves every required section was served. The validator
  reads the sections cited by answers and grades, not every required section.
- The validator gates what the answerer saw, not what current presenter source
  emits. Source tools verify current implementation and novelty only.
- The validation gate schema requires `packet_view_hash` matching the report.
- `spec_validate_start` marks reports stale when the output hash or packet view
  hash differs, and marks legacy reports without a frozen view stale.

## Consequences

Positive:

- No interview tool result can silently exceed the host cap.
- Validation can prove which packet text the answerer received.
- Presenter changes invalidate old reports instead of rewriting their meaning.
- Answer receipts make missing evidence visible.

Negative:

- The answerer makes several section calls instead of one packet call.
- Presenter changes stale pending reports.
- Screenshots are no longer part of AI evidence.

## Rules

- Never return the whole packet text in one tool result.
- Never validate a report without its frozen packet view hash.
- Never let a missing section become a claim that generated output lacks it.
- Never rely on the host to truncate or omit evidence silently.
- Keep screenshots human-facing until delivery limits are proven.
- Never copy raw source blocks into a packet section.
- Never freeze or deliver an unredacted secret-like literal.
