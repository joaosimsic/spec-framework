import type { MapScene } from "./types"

export class MapSceneViewport {
  static bounds(scene: MapScene): { x: number; y: number; width: number; height: number } {
    return scene.frame
  }
}
