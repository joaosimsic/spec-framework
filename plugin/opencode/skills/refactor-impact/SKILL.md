---
name: spec-refactor-impact
description: Use when planning a refactor or improvement against the current architecture and the target design. Covers gap findings, affected components, and what the change touches.
---

# Spec refactor impact

1. Call `spec_status` and `spec_context`.
2. Call `spec_design_view` to load the target design, then `spec_design_gap` to load the distance between code and design.
3. Name the affected derived components, target elements, and relations for the planned change.
4. Call `spec_query` for each affected element and `spec_behavior` for its behavior outlines, type/value definitions, and flow evidence. Answer impact from generated output alone; source is optional evidence verification, never required.
5. Run `spec_validate` before reporting anything as checked.
6. If the discussion changes the target design, use the spec-design skill to draft proposals. Never write `design/architecture.json` yourself; the sole LLM write is appending a pending proposal via `spec_design_propose`.
7. Stop before deciding. The human confirms scope and accepts or rejects proposals in the workbench.
