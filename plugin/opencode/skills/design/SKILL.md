---
name: spec-design
description: Use when an architecture discussion should land in the target design. Covers drafting typed proposals from conversation, never writing the design file directly.
---

# Spec design

1. Call `spec_design_view` to load the current target design and recorded proposals.
2. Turn the discussion's agreements into one proposal per change with `spec_design_propose`. Give every proposal a short title and a rationale that quotes the decision from the conversation.
3. Use stable, human-readable ids for elements and relations (for example `element:payments`, `relation:cli-uses-config`).
4. Give each element `anchors` that identify it in code: package names, command names, or route paths. Anchors are hints for deterministic gap matching, not evidence.
5. One element, one responsibility. Name the responsibility in one sentence in the `responsibility` field.
6. Prefer many small proposals over one large proposal; the human reviews each one.
7. If code already exists, call `spec_design_gap` and `spec_behavior` afterward so the human sees existing behavior and what the new design changes in practice from generated output alone.
8. Never edit `design/architecture.json` or `design/proposals.json` directly, and never accept or reject a proposal. The sole LLM write is appending a pending typed proposal via `spec_design_propose`; only human workbench decisions apply proposals.
