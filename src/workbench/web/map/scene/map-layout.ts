import { MapVisibility } from "./map-visibility"
import type { MapCluster, MapSceneMode, PlacedCluster } from "./types"

export const MAP_WIDTH = 2000
export const MAP_HEIGHT = 1700
const CENTER_X = MAP_WIDTH / 2
const CENTER_Y = MAP_HEIGHT / 2

export const BOUNDARY_RADIUS = 640
export const EXTERNAL_RADIUS = 790

export class MapSceneLayout {
  static clusters(
    clusters: MapCluster[],
    mode: MapSceneMode,
    selectedClusterId: string | null,
    visibleCounts: Map<string, number>,
    zoom = 1,
  ): PlacedCluster[] {
    const selected = clusters.find((cluster) => cluster.id === selectedClusterId) ?? null
    const radiusScale = mode === "overview" ? MapVisibility.clusterRadiusScale(zoom) : 1
    const placed = clusters.map((cluster) =>
      MapSceneLayout.placeCluster(
        cluster,
        selected,
        mode,
        visibleCounts.get(cluster.id) ?? 0,
        radiusScale,
      ),
    )
    if (selected === null || mode === "overview") return MapSceneLayout.overview(placed)

    return MapSceneLayout.selected(placed, selected.id)
  }

  private static placeCluster(
    cluster: MapCluster,
    selected: MapCluster | null,
    mode: MapSceneMode,
    visibleCount: number,
    radiusScale: number,
  ): PlacedCluster {
    const expanded = selected?.id === cluster.id && mode !== "overview"
    const radius = expanded
      ? MapSceneLayout.clamp(150 + Math.sqrt(cluster.nodeIds.length) * 22, 200, 290)
      : MapSceneLayout.clamp(58 + Math.sqrt(cluster.nodeIds.length) * 16, 64, 138)

    return {
      ...cluster,
      x: CENTER_X,
      y: CENTER_Y,
      radius: radius * radiusScale,
      visibleCount,
    }
  }

  private static overview(clusters: PlacedCluster[]): PlacedCluster[] {
    if (clusters.length <= 8) {
      MapSceneLayout.ring(clusters, 360)

      return clusters
    }
    MapSceneLayout.ring(clusters.slice(0, 6), 340)
    MapSceneLayout.ring(clusters.slice(6), 560)

    return clusters
  }

  private static selected(clusters: PlacedCluster[], selectedId: string): PlacedCluster[] {
    const selected = clusters.find((cluster) => cluster.id === selectedId)
    if (selected === undefined) return MapSceneLayout.overview(clusters)
    selected.x = CENTER_X
    selected.y = CENTER_Y
    MapSceneLayout.ring(
      clusters.filter((cluster) => cluster.id !== selectedId),
      480,
    )

    return clusters
  }

  private static ring(clusters: PlacedCluster[], radius: number): void {
    const step = (Math.PI * 2) / Math.max(1, clusters.length)
    for (const [index, cluster] of clusters.entries()) {
      const angle = -Math.PI / 2 + step * index
      cluster.x = CENTER_X + Math.cos(angle) * radius
      cluster.y = CENTER_Y + Math.sin(angle) * radius
    }
  }

  private static clamp(value: number, minimum: number, maximum: number): number {
    return Math.min(maximum, Math.max(minimum, value))
  }
}
