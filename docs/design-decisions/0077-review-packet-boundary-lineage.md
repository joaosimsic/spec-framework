# 0077 — Boundary and lineage review packet sections

Status: accepted. Extends review packets from decision
[0076](0076-boundary-lineage-read-surfaces.md) with generated directional
boundary and lineage evidence. Packet delta classification for directional
boundary and lineage changes remains target direction.

## Context

Review packets contained findings, flows, architecture, behavior contracts, and
the workbench text view, but not the generated directional boundary catalog or
branch-aware lineage paths. Reviewers and blind packet readers had to leave the
packet to inspect source-to-system-to-sink evidence.

## Decision

- The workbench packet builder fetches and writes:
  - `boundaries.json` from `/api/v1/projects/current/boundaries`;
  - `lineage.json` from `/api/v1/projects/current/lineage`.
- The packet manifest lists both files and endpoints.
- The packet presenter loads them when present (older handcrafted or existing
  packets without these files remain valid) and adds required sections:
  - **Directional Boundaries**: endpoint and crossing counts, endpoint kind,
    channel, roles, target status/identity/reason, label, confidence, evidence,
    and unknowns; crossing endpoint, owner component/symbol/interface, role,
    direction, operation, resolution, basis, confidence, evidence, and unknowns.
  - **Source-to-Sink Lineage**: node and path counts, node catalog with kind,
    reference, label, confidence, and unknowns; path identity, entry point,
    status, source/sink crossings, confidence, evidence, explicit unknowns, and
    ordered steps with node kind/label, branch condition/case/edge, and state
    operation/target.
- Both revision packets and interview packets include the sections when the
  files are present. All packet output stays source-free: no source bodies are
  added, secrets remain absent, and explicit unknowns stay visible.
- Existing packet delta sections remain unchanged; dedicated directional
  boundary and lineage delta fields remain target direction.

## Consequences

Positive:

- Blind review and interview packet readers can inspect directional boundary
  ownership and branch-aware source-to-sink lineage from frozen packet sections
  without source reads or live API calls.
- Missing optional files fail closed by omitting the sections rather than
  fabricating evidence.

Negative:

- Packets include more generated evidence, increasing section size.
- Packet delta reporting still tracks boundary graph elements rather than the
  new directional boundary and lineage records.
