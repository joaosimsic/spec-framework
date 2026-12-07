import { describe, expect, test } from "bun:test"
import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../src/workbench/types"
import { MapBoundaryModel } from "../src/workbench/web/map/scene/map-boundary-model"
import { MapSceneBuilder } from "../src/workbench/web/map/scene/map-scene"
import { MapStatus } from "../src/workbench/web/map/scene/map-status"
import { MapClusterLabelLayout } from "../src/workbench/web/map/scene/map-cluster-labels"
import { MapSceneViewport } from "../src/workbench/web/map/scene/map-viewport"
import { MAP_HEIGHT, MAP_WIDTH } from "../src/workbench/web/map/scene/map-layout"
import {
  MAP_TEXT_SIZE,
  mapTextHeight,
  mapTextWidth,
} from "../src/workbench/web/map/scene/map-typography"
import { MapGraphFilter, MapVisibility } from "../src/workbench/web/map/scene/map-visibility"

function node(overrides: Partial<WorkbenchSystemNode>): WorkbenchSystemNode {
  return {
    id: "node:default",
    label: "Default",
    kind: "component",
    kind_label: "Component",
    parent_id: null,
    child_count: 0,
    confidence: "observed",
    provenance: "test",
    source: "observed",
    file_path: null,
    start_line: null,
    end_line: null,
    signature: null,
    visibility: null,
    exported: null,
    entry_point_kind: null,
    mapping_source: null,
    label_role: null,
    label_anchor: null,
    label_evidence: [],
    summary: null,
    entry_points: [],
    public_surface: [],
    data_access: [],
    tests: [],
    unknowns: [],
    hypothesis: null,
    ...overrides,
  }
}

function edge(overrides: Partial<WorkbenchSystemEdge>): WorkbenchSystemEdge {
  return {
    id: "edge:default",
    sourceId: "cmp:a",
    targetId: "cmp:b",
    type: "calls",
    label: "calls",
    resolution: "resolved",
    confidence: "observed",
    provenance: "test",
    evidence: [],
    ...overrides,
  }
}

const nodes = [
  node({ id: "system", label: "System", kind: "system" }),
  node({ id: "sub:cap", label: "Capabilities", kind: "subsystem", parent_id: "system" }),
  node({ id: "cmp:a", label: "Alpha", parent_id: "sub:cap" }),
  node({ id: "cmp:b", label: "Beta", parent_id: "sub:cap" }),
  node({ id: "sub:http", label: "HTTP interfaces", kind: "subsystem", parent_id: "system" }),
  node({ id: "iface:session", label: "Session", kind: "interface", parent_id: "sub:http" }),
  node({
    id: "data:sqlite",
    label: "SQLite",
    kind: "data_store",
    parent_id: "system",
    label_anchor: "database",
    data_access: [{ kind: "read", channel: "database", target: "query", evidence: ["SYM-1"] }],
  }),
  node({
    id: "ext:git",
    label: "Git",
    kind: "external_system",
    parent_id: "system",
    provenance: "analysis:external-process",
  }),
]

const edges = [
  edge({ id: "call:a-b", sourceId: "cmp:a", targetId: "cmp:b" }),
  edge({
    id: "read:a-data",
    sourceId: "cmp:a",
    targetId: "data:sqlite",
    type: "reads",
    label: "reads",
    evidence: [{ kind: "source", reference: "query", file: "src/db.ts", line: 4 }],
  }),
  edge({
    id: "use:b-ext",
    sourceId: "cmp:b",
    targetId: "ext:git",
    type: "uses_external",
    label: "uses external",
    evidence: [{ kind: "source", reference: "spawn", file: "src/git.ts", line: 2 }],
  }),
  edge({
    id: "import:a-b",
    sourceId: "cmp:a",
    targetId: "cmp:b",
    type: "imports",
    label: "imports",
  }),
]

describe("map scene", () => {
  test("builds internal clusters and boundary layers", () => {
    const boundary = MapBoundaryModel.build({ nodes, edges, flows: [], entryPoints: [] })
    const scene = MapSceneBuilder.build(nodes, edges, null, MapGraphFilter.initial(), 1, boundary)
    expect(scene.clusters.map((cluster) => cluster.label).sort()).toEqual(["Capabilities"])
    expect(scene.sceneNodes).toHaveLength(2)
    expect(scene.boundary.points.map((point) => point.label).sort()).toEqual(["Git", "SQLite"])
    expect(scene.boundary.crossings).toHaveLength(2)
    expect(scene.system?.label).toBe("System")
    expect(scene.labelMode).toBe("clusters")
  })

  test("keeps cluster shells while hiding internal members", () => {
    const categories = new Set<"internal" | "interfaces" | "external">(["external"])
    const boundary = MapBoundaryModel.build({ nodes, edges, flows: [], entryPoints: [] })
    const scene = MapSceneBuilder.build(nodes, edges, null, categories, 1, boundary)
    const cluster = scene.clusters.find((item) => item.label === "Capabilities")
    expect(cluster).toBeDefined()
    expect(cluster?.visibleCount).toBe(0)
    expect(scene.sceneNodes).toHaveLength(0)
    expect(scene.boundary.points.length).toBeGreaterThan(0)

    const expanded = MapSceneBuilder.build(nodes, edges, null, categories, 1.5, boundary)
    expect(expanded.sceneEdges.some((item) => item.kind === "aggregate")).toBe(false)

    const noInterfaces = new Set<"internal" | "interfaces" | "external">(["internal", "external"])
    const withoutPorts = MapSceneBuilder.build(nodes, edges, null, noInterfaces, 1, boundary)
    expect(withoutPorts.boundary.points.length).toBeGreaterThan(0)
    expect(withoutPorts.boundary.ports).toHaveLength(0)
    expect(withoutPorts.boundary.crossings).toHaveLength(0)
  })

  test("places ports on the ring and external points outside it", () => {
    const boundary = MapBoundaryModel.build({ nodes, edges, flows: [], entryPoints: [] })
    const scene = MapSceneBuilder.build(nodes, edges, null, MapGraphFilter.initial(), 1, boundary)
    const port = scene.boundary.ports.find((item) => item.pointId !== null)
    const point = scene.boundary.points[0]
    expect(port).toBeDefined()
    expect(point).toBeDefined()
    if (port === undefined || point === undefined) throw new Error("fixture missing")
    const center = { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 }
    expect(Math.hypot(port.x - center.x, port.y - center.y)).toBeCloseTo(scene.boundary.ringRadius)
    expect(Math.hypot(point.x - center.x, point.y - center.y)).toBeGreaterThan(
      scene.boundary.ringRadius,
    )
  })

  test("expands every visible cluster without a selection", () => {
    const overview = MapSceneBuilder.build(nodes, edges, null, MapGraphFilter.initial(), 1)
    expect(overview.labelMode).toBe("clusters")
    expect(overview.sceneEdges.some((item) => item.kind === "relation")).toBe(false)

    const contents = MapSceneBuilder.build(nodes, edges, null, MapGraphFilter.initial(), 1.5)
    expect(contents.labelMode).toBe("nodes")
    expect(
      contents.sceneEdges.some(
        (item) =>
          item.kind === "relation" && item.sourceId === "cmp:a" && item.targetId === "cmp:b",
      ),
    ).toBe(true)
    expect(contents.sceneEdges.some((item) => item.type === "imports")).toBe(false)

    const relations = MapSceneBuilder.build(
      nodes,
      edges,
      null,
      MapGraphFilter.initial(),
      MapVisibility.relationZoom,
    )
    expect(relations.labelMode).toBe("relations")
    expect(
      relations.sceneEdges.some(
        (item) => item.kind === "relation" && item.type === "imports" && item.label === "imports",
      ),
    ).toBe(true)
    expect(MapVisibility.clusterLimit(MapVisibility.relationZoom)).toBe(Number.POSITIVE_INFINITY)
  })

  test("spreads cluster contents while keeping the camera frame stable", () => {
    const base = MapSceneBuilder.build(nodes, edges, null, MapGraphFilter.initial(), 1)
    const expanded = MapSceneBuilder.build(
      nodes,
      edges,
      null,
      MapGraphFilter.initial(),
      MapVisibility.relationZoom,
    )
    const baseCluster = base.clusters.find((cluster) => cluster.label === "Capabilities")
    const expandedCluster = expanded.clusters.find((cluster) => cluster.label === "Capabilities")
    const baseNode = base.sceneNodes.find((node) => node.id === "cmp:a")
    const expandedNode = expanded.sceneNodes.find((node) => node.id === "cmp:a")
    if (
      baseCluster === undefined ||
      expandedCluster === undefined ||
      baseNode === undefined ||
      expandedNode === undefined
    ) {
      throw new Error("fixture missing")
    }
    const center = { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 }
    expect(Math.hypot(expandedCluster.x - center.x, expandedCluster.y - center.y)).toBeCloseTo(
      Math.hypot(baseCluster.x - center.x, baseCluster.y - center.y),
    )
    expect(expandedCluster.radius).toBeGreaterThan(baseCluster.radius)
    expect(
      Math.hypot(expandedNode.x - expandedCluster.x, expandedNode.y - expandedCluster.y),
    ).toBeGreaterThan(Math.hypot(baseNode.x - baseCluster.x, baseNode.y - baseCluster.y))
    expect(expandedNode.radius).toBe(baseNode.radius)
    expect(expandedNode.radius * MapVisibility.relationZoom).toBeGreaterThan(baseNode.radius)
    expect(expanded.contentScale).toBeLessThan(base.contentScale)
    expect(MapVisibility.contentScale(10) * 10).toBeCloseTo(1.2)
    expect(MapSceneViewport.bounds(expanded)).toEqual(MapSceneViewport.bounds(base))
  })

  test("snaps crossing segments to cluster and point geometry", () => {
    const boundary = MapBoundaryModel.build({ nodes, edges, flows: [], entryPoints: [] })
    const scene = MapSceneBuilder.build(nodes, edges, null, MapGraphFilter.initial(), 1, boundary)
    const crossing = scene.boundary.crossings[0]
    expect(crossing).toBeDefined()
    if (crossing === undefined) throw new Error("fixture missing")
    const cluster = scene.clusters.find((item) => item.id === crossing.clusterId)
    expect(cluster).toBeDefined()
    expect(
      Math.hypot(crossing.sourceX - (cluster?.x ?? 0), crossing.sourceY - (cluster?.y ?? 0)),
    ).toBeGreaterThan(0)
    expect(crossing.targetX).toBeGreaterThan(0)
  })

  test("fits the viewport and places cluster labels", () => {
    const scene = MapSceneBuilder.build(nodes, edges, "cmp:a", MapGraphFilter.initial(), 1)
    const view = MapSceneViewport.bounds(scene)
    expect(view.width).toBe(MAP_WIDTH)
    expect(view.height).toBe(MAP_HEIGHT)
    const labels = MapClusterLabelLayout.place(scene.clusters, scene.bounds)
    expect(labels.some((label) => label.cluster.label === "Capabilities")).toBe(true)
    expect(labels.every((label) => label.x >= 8 && label.y >= 8)).toBe(true)
    expect(labels.every((label) => label.height >= 32)).toBe(true)
  })

  test("keeps map annotations at readable sizes", () => {
    expect(Math.min(...Object.values(MAP_TEXT_SIZE))).toBeGreaterThanOrEqual(12)
    expect(mapTextHeight(MAP_TEXT_SIZE.node)).toBe(27)
    expect(mapTextWidth("Alpha", MAP_TEXT_SIZE.node)).toBeCloseTo(64)
  })

  test("reports selection status and text", () => {
    expect(MapStatus.summary(nodes, 2)).toBe("2 clusters · 2 capabilities · 2 external points")
    const selected = MapStatus.selection(nodes[2] ?? null, edges)
    expect(selected).toContain("Alpha selected")
    expect(MapStatus.zoom(2)).toContain("nodes and connections revealed")
  })
})
