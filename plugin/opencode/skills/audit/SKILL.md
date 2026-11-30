---
name: spec-audit
description: Use when reviewing a project's architecture health. Covers derived findings, gaps against the target design, and what remains unclear.
---

# Spec audit

1. Call `spec_status`. If no snapshot exists, run `spec_analyze` and wait for the job to finish.
2. Call `spec_findings` and group the results by consequence for humans.
3. Call `spec_design_view`. If a target design exists, call `spec_design_gap` and report each gap statement.
4. Call `spec_validate` before reporting anything as checked.
5. Keep internal ids and analyzer bookkeeping behind an explicit technical-details request.
6. Do not claim verification without a checker result. You never pass, fail, approve, or reject anything.
