import { MAP_TEXT_SIZE, mapTextHeight, mapTextWidth } from "./map-typography"
import type { PlacedCluster } from "./types"

export interface PlacedClusterLabel {
  id: string
  cluster: PlacedCluster
  x: number
  y: number
  width: number
  height: number
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

export class MapClusterLabelLayout {
  static place(
    clusters: PlacedCluster[],
    bounds: { width: number; height: number },
    scale = 1,
  ): PlacedClusterLabel[] {
    const placed: PlacedClusterLabel[] = []
    for (const cluster of [...clusters].sort(
      (left, right) => left.y - right.y || left.x - right.x,
    )) {
      const width = MapClusterLabelLayout.width(cluster, scale)
      const height = Math.max(32, mapTextHeight(MAP_TEXT_SIZE.clusterName) + 12) * scale
      const positions = [
        { x: cluster.x - width / 2, y: cluster.y - cluster.radius - height - 8 * scale },
        { x: cluster.x - width / 2, y: cluster.y + cluster.radius + 10 * scale },
        { x: cluster.x + cluster.radius + 10 * scale, y: cluster.y - height / 2 },
        { x: cluster.x - cluster.radius - width - 10 * scale, y: cluster.y - height / 2 },
      ]
      const box = positions
        .map((position) => ({ ...position, width, height }))
        .find((candidate) =>
          MapClusterLabelLayout.accept(candidate, placed, clusters, cluster, bounds, scale),
        )
      if (box === undefined) continue
      placed.push({ id: cluster.id, cluster, x: box.x, y: box.y, width, height })
    }

    return placed
  }

  static width(cluster: PlacedCluster, scale = 1): number {
    const count = `${cluster.visibleCount}${cluster.visibleCount === cluster.nodeIds.length ? "" : `/${cluster.nodeIds.length}`} nodes · ${cluster.relationCount} rel`

    return (
      Math.max(
        210,
        mapTextWidth(cluster.label, MAP_TEXT_SIZE.clusterName) +
          mapTextWidth(count, MAP_TEXT_SIZE.clusterCount) +
          48,
      ) * scale
    )
  }

  private static accept(
    box: Box,
    placed: PlacedClusterLabel[],
    clusters: PlacedCluster[],
    own: PlacedCluster,
    bounds: { width: number; height: number },
    scale: number,
  ): boolean {
    const inset = 8 * scale
    if (box.x < inset || box.y < inset || box.x + box.width > bounds.width - inset) return false
    if (box.y + box.height > bounds.height - inset) return false
    if (placed.some((label) => MapClusterLabelLayout.overlaps(box, label, scale))) {
      return false
    }

    return clusters.every(
      (cluster) =>
        cluster.id === own.id ||
        !MapClusterLabelLayout.intersectsCircle(box, cluster.x, cluster.y, cluster.radius),
    )
  }

  private static overlaps(left: Box, right: Box, scale: number): boolean {
    return !(
      left.x + left.width + 8 * scale < right.x ||
      right.x + right.width + 8 * scale < left.x ||
      left.y + left.height + 6 * scale < right.y ||
      right.y + right.height + 6 * scale < left.y
    )
  }

  private static intersectsCircle(box: Box, x: number, y: number, radius: number): boolean {
    const closestX = Math.max(box.x, Math.min(x, box.x + box.width))
    const closestY = Math.max(box.y, Math.min(y, box.y + box.height))

    return (closestX - x) ** 2 + (closestY - y) ** 2 < radius ** 2
  }
}
