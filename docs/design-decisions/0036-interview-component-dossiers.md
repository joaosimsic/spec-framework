# 0036 — Interview component dossiers

Status: accepted. Extends [0032](0032-interview-validation-pipeline.md) and
[0033](0033-paged-frozen-interview-evidence.md).

## Context

The interview validation found two presentation failures. The Component
Directory cut every summary at 180 characters, hiding data access and test
context, and the Unknowns section stopped after its 3,000-character budget.
The responsibilities and DYN-COVERAGE answers were therefore partial even
though the underlying analysis was present.

A compact-field-only fix would not make the codebase understandable. The
generated public surface was also capped at 24 names per component, so even a
full summary hid most exports.

## Decision

- A required System Purpose section exposes the generated system element's
  full summary and confidence before the census and dossiers.
- The Component Directory remains an index with counts and dossier pointers.
- Every component and interface gets one required dossier. Oversized dossiers
  split at block boundaries into numbered parts below the 24 KiB section limit.
- A dossier contains the full summary, complete public surface, mapped file
  paths, test paths, data access records, every direct incoming and outgoing
  relation, and entry points.
- Entry points list every CLI, HTTP, and Application ID. Library API entries
  list the count and the first ten sorted IDs per component.
- Source evidence is `file:line` anchors only. The packet never contains source
  excerpts. An unresolved anchor is marked `anchor unavailable`, never guessed.
- The generated conceptual component public surface is no longer capped at 24
  names.
- Unknowns are grouped by source category and shared reason, with every source
  name and a total count. The 3,000-character budget and 80-entry cap are
  removed.
- The interview packet keeps the 24 KiB section limit but no longer enforces a
  total packet cap. The answerer fetches required dossier parts in batches.

## Consequences

Positive:

- The responsibilities answer can cover every component with consistent
  evidence.
- The coverage answer can list the complete unknown census.
- Public exports, data access, relations, and entry points are traceable to the
  source line.
- Large repositories grow by adding dossier parts, not by silently truncating.

Negative:

- The interview packet becomes several times larger and requires more section
  fetches.
- Removing the public-surface cap increases generated output and workbench
  payload size.
- Every analysis must be rerun before the new packet view is valid.

## Rules

- Never truncate a component summary in a dossier.
- Never omit a public surface name to satisfy a directory budget.
- Never split a dossier without keeping every line.
- Never fabricate a source anchor.
- Never treat a dossier or anchor as approval of the architecture.
