import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../../types"
import { HumanLabel } from "../../lib/human-label"
import type { MapLabelMode } from "./types"
import { MapVisibility } from "./map-visibility"

const SIGNAL_TYPES = new Set(["calls", "reads", "writes", "uses_external", "implements", "exposes"])

export class MapStatus {
  static summary(nodes: WorkbenchSystemNode[], externalPoints = 0): string {
    const clusters = nodes.filter((node) => node.kind === "subsystem").length
    const capabilities = nodes.filter((node) => node.kind === "component").length

    return `${MapStatus.count(clusters, "cluster")} · ${MapStatus.count(capabilities, "capability", "capabilities")} · ${MapStatus.count(externalPoints, "external point")}`
  }

  static selection(node: WorkbenchSystemNode | null, edges: WorkbenchSystemEdge[]): string | null {
    if (node === null) return null
    const relations = edges.filter(
      (edge) =>
        SIGNAL_TYPES.has(edge.type) && (edge.sourceId === node.id || edge.targetId === node.id),
    ).length

    return `${HumanLabel.of(node.label)} selected · ${MapStatus.count(relations, "relation")}`
  }

  static zoom(zoom: number): string {
    return `Scroll ${Math.round(zoom * 100)}% · ${MapStatus.label(MapVisibility.labelMode(zoom))}`
  }

  static zoomSlots(zoom: number): number {
    if (zoom < MapVisibility.nodeZoom) return 1
    if (zoom < MapVisibility.relationZoom) return 2

    return 3
  }

  private static label(mode: MapLabelMode): string {
    if (mode === "clusters") return "cluster labels only"
    if (mode === "nodes") return "nodes and connections revealed"

    return "all relations revealed"
  }

  private static count(value: number, noun: string, plural = `${noun}s`): string {
    return `${value} ${value === 1 ? noun : plural}`
  }
}
