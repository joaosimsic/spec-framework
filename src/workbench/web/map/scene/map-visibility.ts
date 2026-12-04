import type { WorkbenchSystemNode } from "../../../types"
import type { MapFilterCategory, MapLabelMode } from "./types"

export const MAP_FILTER_CATEGORIES = [
  "capabilities",
  "interfaces",
  "data",
  "external",
] as const satisfies readonly MapFilterCategory[]

export class MapGraphFilter {
  static initial(): Set<MapFilterCategory> {
    return new Set(MAP_FILTER_CATEGORIES)
  }

  static visible(node: WorkbenchSystemNode, categories: Set<MapFilterCategory>): boolean {
    if (node.kind === "component") return categories.has("capabilities")
    if (node.kind === "interface") return categories.has("interfaces")
    if (node.kind === "data_store") return categories.has("data")
    if (node.kind === "external_system") return categories.has("external")

    return true
  }
}

export class MapVisibility {
  static readonly nodeZoom = 1.4
  static readonly relationZoom = 2.2

  static labelMode(zoom: number): MapLabelMode {
    if (zoom < MapVisibility.nodeZoom) return "clusters"
    if (zoom < MapVisibility.relationZoom) return "nodes"

    return "relations"
  }

  static clusterLimit(zoom: number): number {
    if (zoom < MapVisibility.nodeZoom) return 15
    if (zoom < MapVisibility.relationZoom) return 30

    return Number.POSITIVE_INFINITY
  }

  static showsInternalEdges(zoom: number): boolean {
    return MapVisibility.labelMode(zoom) !== "clusters"
  }

  static showsLowSignalEdges(zoom: number): boolean {
    return MapVisibility.labelMode(zoom) === "relations"
  }

  static layoutProgress(zoom: number): number {
    return Math.min(1, Math.max(0, (zoom - 1) / (MapVisibility.relationZoom - 1)))
  }

  static clusterRadiusScale(zoom: number): number {
    return 1 + MapVisibility.layoutProgress(zoom) * 0.15
  }

  static nodeOrbitScale(zoom: number): number {
    return 1 + MapVisibility.layoutProgress(zoom) * 0.6
  }

  static visualScale(zoom: number): number {
    return Math.min(1.2, Math.max(1, Math.sqrt(zoom)))
  }

  static contentScale(zoom: number): number {
    return MapVisibility.visualScale(zoom) / zoom
  }
}
