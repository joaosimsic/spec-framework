import { describe, expect, test } from "bun:test"
import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../src/workbench/types"
import { MapSceneBuilder } from "../src/workbench/web/map/scene/map-scene"
import { MapStatus } from "../src/workbench/web/map/scene/map-status"
import { MapClusterLabelLayout } from "../src/workbench/web/map/scene/map-cluster-labels"
import { MapSceneViewport } from "../src/workbench/web/map/scene/map-viewport"
import { MAP_HEIGHT, MAP_WIDTH } from "../src/workbench/web/map/scene/map-layout"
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
  node({ id: "data:sqlite", label: "SQLite", kind: "data_store", parent_id: "system" }),
  node({ id: "ext:git", label: "Git", kind: "external_system", parent_id: "system" }),
]

const edges = [
  edge({ id: "call:a-b", sourceId: "cmp:a", targetId: "cmp:b" }),
  edge({
    id: "read:a-data",
    sourceId: "cmp:a",
    targetId: "data:sqlite",
    type: "reads",
    label: "reads",
  }),
  edge({
    id: "use:b-ext",
    sourceId: "cmp:b",
    targetId: "ext:git",
    type: "uses_external",
    label: "uses external",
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
  test("groups capabilities, data, and external nodes into clusters", () => {
    const scene = MapSceneBuilder.build(nodes, edges, null, MapGraphFilter.initial(), 1)
    expect(scene.clusters.map((cluster) => cluster.label).sort()).toEqual([
      "Capabilities",
      "Data",
      "External systems",
      "HTTP interfaces",
    ])
    expect(scene.sceneNodes).toHaveLength(5)
    expect(scene.system?.label).toBe("System")
    expect(scene.labelMode).toBe("clusters")
  })

  test("keeps cluster shells while hiding filtered members", () => {
    const categories = new Set<"capabilities" | "interfaces" | "data" | "external">([
      "capabilities",
    ])
    const scene = MapSceneBuilder.build(nodes, edges, null, categories, 1)
    const data = scene.clusters.find((cluster) => cluster.label === "Data")
    expect(data).toBeDefined()
    expect(data?.visibleCount).toBe(0)
    expect(scene.sceneNodes.some((item) => item.id === "data:sqlite")).toBe(false)
    expect(scene.sceneEdges.some((item) => item.kind === "aggregate")).toBe(false)

    const expanded = MapSceneBuilder.build(nodes, edges, null, categories, 1.5)
    expect(expanded.sceneEdges.some((item) => item.kind === "aggregate")).toBe(false)
  })

  test("aggregates cross-cluster relations and reveals ports on focus", () => {
    const overview = MapSceneBuilder.build(nodes, edges, null, MapGraphFilter.initial(), 1)
    const aggregates = overview.sceneEdges.filter((item) => item.kind === "aggregate")
    expect(aggregates.some((item) => item.count === 1 && item.type === "reads")).toBe(true)
    const focused = MapSceneBuilder.build(nodes, edges, "cmp:a", MapGraphFilter.initial(), 3.5)
    expect(focused.mode).toBe("focus")
    expect(focused.selectedNodeId).toBe("cmp:a")
    expect(focused.ports.some((port) => port.label === "DATA OUT")).toBe(true)
    expect(focused.ports.some((port) => port.label === "EXTERNAL OUT")).toBe(true)
    expect(focused.labelMode).toBe("relations")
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

  test("keeps relation endpoints and ports near visible geometry at high zoom", () => {
    const zoom = 8
    const scene = MapSceneBuilder.build(nodes, edges, "cmp:a", MapGraphFilter.initial(), zoom)
    const source = scene.sceneNodes.find((node) => node.id === "cmp:a")
    const relation = scene.sceneEdges.find(
      (edge) => edge.kind === "relation" && edge.sourceId === "cmp:a" && edge.targetId === "cmp:b",
    )
    const cluster = scene.clusters.find((item) => item.id === scene.selectedClusterId)
    const port = scene.ports.find((item) => item.label === "DATA OUT")
    if (
      source === undefined ||
      relation === undefined ||
      cluster === undefined ||
      port === undefined
    ) {
      throw new Error("fixture missing")
    }
    const sourceGap =
      (Math.hypot(relation.sourceX - source.x, relation.sourceY - source.y) - source.radius) * zoom
    const portGap = (Math.hypot(port.x - cluster.x, port.y - cluster.y) - cluster.radius) * zoom
    expect(sourceGap).toBeCloseTo(6 * MapVisibility.visualScale(zoom))
    expect(sourceGap).toBeLessThan(10)
    expect(portGap).toBeCloseTo(24 * MapVisibility.visualScale(zoom))
    expect(portGap).toBeLessThan(30)
  })

  test("fits the viewport and places cluster labels", () => {
    const scene = MapSceneBuilder.build(nodes, edges, "cmp:a", MapGraphFilter.initial(), 1)
    const view = MapSceneViewport.bounds(scene)
    expect(view.width).toBeLessThan(1800)
    expect(view.height).toBeLessThan(1200)
    const labels = MapClusterLabelLayout.place(scene.clusters, scene.bounds)
    expect(labels.some((label) => label.cluster.label === "Capabilities")).toBe(true)
    expect(labels.every((label) => label.x >= 8 && label.y >= 8)).toBe(true)
  })

  test("reports selection status and text", () => {
    expect(MapStatus.summary(nodes)).toBe("2 subsystems · 2 capabilities")
    const selected = MapStatus.selection(nodes[2] ?? null, edges)
    expect(selected).toContain("Alpha selected")
    expect(MapStatus.zoom(2)).toContain("nodes and connections revealed")
  })
})
