export class MapNodeShape {
  static radius(kind: string): number {
    if (kind === "system") return 30
    if (kind === "subsystem") return 24
    if (kind === "component") return 18
    if (kind === "file") return 25
    if (kind === "interface" || kind === "data_store" || kind === "external_system") return 16

    return 12
  }

  static className(kind: string): string {
    return `map-node map-node-${kind.replaceAll(/[^a-z0-9_-]/gi, "-")}`
  }

  static diamond(kind: string): boolean {
    return kind === "data_store"
  }

  static dashed(kind: string): boolean {
    return kind === "external_system"
  }
}
