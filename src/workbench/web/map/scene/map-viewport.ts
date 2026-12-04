import type { MapScene } from "./types"

export class MapSceneViewport {
  static bounds(scene: MapScene): { x: number; y: number; width: number; height: number } {
    const selected = scene.clusters.find((cluster) => cluster.id === scene.selectedClusterId)
    if (selected !== undefined && scene.mode !== "overview") {
      const padding = 250

      return {
        x: selected.x - selected.radius - padding,
        y: selected.y - selected.radius - padding,
        width: (selected.radius + padding) * 2,
        height: (selected.radius + padding) * 2,
      }
    }
    return scene.frame
  }

  static contentBounds(scene: MapScene): { x: number; y: number; width: number; height: number } {
    if (scene.clusters.length === 0) return scene.frame
    const padding = 160
    const minX = Math.min(...scene.clusters.map((cluster) => cluster.x - cluster.radius))
    const minY = Math.min(...scene.clusters.map((cluster) => cluster.y - cluster.radius))
    const maxX = Math.max(...scene.clusters.map((cluster) => cluster.x + cluster.radius))
    const maxY = Math.max(...scene.clusters.map((cluster) => cluster.y + cluster.radius))

    return {
      x: minX - padding,
      y: minY - padding,
      width: maxX - minX + padding * 2,
      height: maxY - minY + padding * 2,
    }
  }
}
