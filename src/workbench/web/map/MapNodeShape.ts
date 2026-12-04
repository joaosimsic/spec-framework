export class MapNodeShape {
  static diamond(kind: string): boolean {
    return kind === "data_store"
  }

  static dashed(kind: string): boolean {
    return kind === "external_system"
  }
}
