# 0031 — Map zoom scales node marks

Status: accepted. Qualifies the map presentation of
[0030](0030-workbench-pipeline-surface.md).

## Context

The Map applies a capped visual scale to annotations while the SVG viewport
scales the whole scene. Node marks were included in the capped scale, so they
stopped growing above a small zoom threshold while cluster shells and node
orbits kept expanding. Edges and ports were positioned with unscaled scene-unit
margins, so their screen gap grew with zoom even after node marks stopped.

## Decision

- Node marks scale with viewport zoom in every map mode. Shape, core, halo, and
  selection halo keep proportional scene-unit sizes.
- Node labels, cluster labels, edge badges, port badges, and system text keep
  the capped visual scale.
- Edge endpoints and port badges use annotation-scaled scene-unit gaps so they
  stay anchored to the visible node and cluster boundaries at every zoom level.
- Cluster centers stay anchored while zoom layout expands.

## Consequences

Positive:

- Zoom reveals larger components instead of leaving fixed-size marks inside a
  growing cluster.
- Edge and port positions stay visually attached to the geometry they describe.
- Text and badges remain readable without growing without bound.

Negative:

- Node marks and their strokes grow with zoom, so high zoom levels show larger
  marks than the previous capped presentation.
- Screenshot review is still required because deterministic checks cannot prove
  visual balance.

## Rules

- Never counter-scale node mark geometry against viewport zoom.
- Never position edges or ports with margins that are not converted through the
  annotation scale.
- Never remove cluster shell placement or label visibility from the zoom
  disclosure sequence.
