export type MapView =
  | { kind: "map"; selectedId: string | null }
  | { kind: "node"; selectedId: string }
  | { kind: "source"; selectedId: string | null; path: string; line: number | null }

export type WorkbenchSurface = "map" | "pipeline" | "review" | "run" | "checklist"

export class WorkbenchNavigation {
  static initialMap(): MapView {
    return { kind: "map", selectedId: null }
  }

  static selectNode(view: MapView, selectedId: string): MapView {
    if (view.kind === "node") return { kind: "node", selectedId }

    return { kind: "map", selectedId }
  }

  static openNode(view: MapView, selectedId: string): MapView {
    return { kind: "node", selectedId }
  }

  static openSource(
    view: MapView,
    selectedId: string | null,
    path: string,
    line: number | null,
  ): MapView {
    return { kind: "source", selectedId, path, line }
  }

  static back(view: MapView): MapView {
    if (view.kind === "source") {
      return view.selectedId === null
        ? { kind: "map", selectedId: null }
        : { kind: "node", selectedId: view.selectedId }
    }
    if (view.kind === "node") return { kind: "map", selectedId: view.selectedId }

    return view
  }
}
