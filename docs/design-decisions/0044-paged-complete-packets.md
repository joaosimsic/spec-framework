# 0044 — Paged, complete packets

Status: accepted. Amends [0024](0024-refinement-loop.md),
[0033](0033-paged-frozen-interview-evidence.md),
[0036](0036-interview-component-dossiers.md),
[0037](0037-interview-pipeline-hardening.md), and
[0042](0042-interview-packet-counts.md). Amended by
[0045](0045-verifiable-source-review-and-answer-budget.md),
[0046](0046-behavior-summary-global-totals.md), and
[0050](0050-source-free-comprehension.md).

## Context

The refinement packet was delivered as one tool result and truncated to 40,000
characters. A validated interview also graded the structural and entry-point
answers partial because the relations summary stopped at 120 rows and the flows
summary showed only one representative per group per entry point. Section
character caps hid complete evidence even though the underlying analysis had it.

Removing every cap is not safe. The current interview packet is 9,113,872 bytes
across 4,374 sections. One tool result or one model context cannot hold it.
Silent host truncation is worse than an explicit budget.

## Decision

- The interview and refinement packets share one frozen paged store.
- No packet has a total character budget and no packet section has an arbitrary
  character cap. The only size boundary is the 24 KiB section split.
- Oversized sections split at line boundaries into numbered parts. Every part
  keeps its required flag.
- Refinement uses the same delivery model as the interview:
  - `spec_refine_packet` returns the section table of contents and screenshots,
    never the whole packet text.
  - `spec_refine_packet_section` returns frozen sections in batches under
    24 KiB.
  - The blind reader and judge fetch every required section before recording.
  - The recorded blind analysis is rejected when a frozen view exists and a
    required section was not read.
- The Relations section lists every architecture relationship.
- The Flows section lists every entry-point group and every flow with ordered
  steps, exact counts, and a no-downstream marker.
- The required `behavior-census` section lists callable families by owner with
  exact callable, branch, loop, parameter, return, throw, and side-effect counts,
  normalized branch conditions, and branch targets.
- Per-contract behavior detail remains available as optional sections with
  deterministic behavior outlines, callee links, and normalized semantics. It
  is delivered on demand through paged query access rather than required reading
  of thousands of contracts.
- Type and value definitions are delivered as a required packet section when
  present.
- Component dossiers remain required and include owned-only surfaces and
  behavior outlines.
- Source anchors never require source reading; they remain evidence metadata.

## Consequences

- Structural, entry-point, and behavior inventory questions can be answered
  without sampling.
- Answerers fetch a small required core plus detail on demand instead of every
  contract section.
- Refinement packet text is frozen and paged, so presenter changes stale old
  views instead of silently changing evidence.
- More tool calls are required for large packets.
- Existing interview reports go stale because every packet view hash changes.

## Rules

- Never return the whole packet text in one tool result.
- Never cap a section below the 24 KiB split.
- Never truncate a required inventory.
- Never require thousands of per-contract sections for one answer.
- Never infer a total from a bounded summary when a complete section exists.
- Never let a missing section become a claim that generated output lacks it.
