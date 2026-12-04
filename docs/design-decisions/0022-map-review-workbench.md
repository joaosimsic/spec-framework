# 0022 — Map and Review workbench surface

Status: accepted. Supersedes the workbench surface portion of
[0020](0020-target-design-human-surface.md). The flows exclusion and source
layout are superseded by [0030](0030-workbench-pipeline-surface.md).

## Context

The workbench accumulated five peer views: System, Flows, Findings, Target,
and Gap. They competed for the same screen and split one review workflow across
separate destinations. Paper Workbench v2 established two persistent surfaces:
a Map for architecture and source, and a Review queue for decisions.

## Decision

- The workbench has two primary surfaces: **Map** and **Review**.
- Map is the default. It contains:
  - the architecture tree and repository files in the navigator;
  - the derived architecture map;
  - a node dossier with relations and implementation files;
  - a source reader pinned to the selected node.
- Review contains one queue for pending design proposals, gap findings, and
  actionable findings. Selecting a queue row opens its reader in the same
  surface.
- The top bar owns Analyze. Starting analysis is a workbench action; the
  snapshot database remains analysis-job output.
- Flows leave the workbench surface. Flow data stays reachable through the CLI
  and opencode plugin.
- Design proposals may carry an optional human-facing `title`. The queue shows
  the operation; the reader shows the title and rationale.
- Source reading is limited to files recorded in the latest snapshot. The
  server never serves arbitrary repository paths.

## Consequences

Positive:

- One selection model connects architecture, node detail, and source.
- Proposals, gaps, and findings share one review destination.
- The workbench matches how engineers move between map and decisions.

Negative:

- Flows are not visible in this two-surface version. The later Pipeline
  surface in [0030](0030-workbench-pipeline-surface.md) adds them back.
- The Review queue hides decided proposals and closed findings.
- Source reading adds a read-only server endpoint with a path-containment
  boundary.

## Rules

- Do not reintroduce five peer workbench views.
- Do not serve source outside the latest snapshot artifacts.
- Do not let AI decide proposals, findings, or gaps.
- Keep generated output read-only.
