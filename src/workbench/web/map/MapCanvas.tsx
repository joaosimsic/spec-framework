import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceRadial,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force"
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react"
import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../types"
import { ForceGraphLinkSanitizer } from "../views/graph/force-links"
import type { ForceGraphLink, ForceGraphNode } from "../views/graph/force-types"
import { useGraphViewport } from "../views/graph/useGraphViewport"
import { HumanLabel } from "../lib/human-label"
import { MapFocus } from "../lib/map-focus"
import { MapLabelEngine } from "./MapLabelEngine"
import { MapNodeShape } from "./MapNodeShape"

export interface MapCanvasHandle {
  zoomIn(): void
  zoomOut(): void
  fit(): void
}

interface MapCanvasProps {
  nodes: WorkbenchSystemNode[]
  edges: WorkbenchSystemEdge[]
  selectedId: string | null
  warningIds: Set<string>
  focused?: boolean
  variant?: "map" | "node" | "source"
  filePath?: string | null
  onSelect(id: string): void
  onOpen(id: string): void
}

interface SimulationNode extends SimulationNodeDatum {
  ref: string
  radius: number
  depth: number
}

interface SimulationLink extends SimulationLinkDatum<SimulationNode> {
  ref: string
  sourceRef: string
  targetRef: string
  label: string
  type: string
}

const WIDTH = 1600
const HEIGHT = 1000
const CENTER_X = WIDTH / 2
const CENTER_Y = HEIGHT / 2

export const MapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas(
  {
    nodes,
    edges,
    selectedId,
    warningIds,
    focused = false,
    variant = "map",
    filePath = null,
    onSelect,
    onOpen,
  },
  ref,
) {
  const positions = useRef(new Map<string, { x: number; y: number }>())
  const simulationRef = useRef<Simulation<SimulationNode, SimulationLink> | null>(null)
  const [tick, setTick] = useState(0)
  const graph = useGraphViewport(WIDTH, HEIGHT, "[data-map-node='true']")
  const baseData = useMemo(
    () => MapCanvasGraph.build(nodes, edges, null, false, null),
    [nodes, edges],
  )
  const focusedData = useMemo(
    () => (focused ? MapCanvasGraph.build(nodes, edges, selectedId, true, filePath) : null),
    [nodes, edges, selectedId, focused, filePath],
  )
  const data = focusedData ?? baseData

  useImperativeHandle(ref, () => ({
    zoomIn: graph.zoomIn,
    zoomOut: graph.zoomOut,
    fit: graph.reset,
  }))

  useEffect(() => {
    simulationRef.current?.stop()
    const depths = MapCanvasGraph.depths(data.nodes)
    const simulationNodes = data.nodes.map((node, index) => {
      const previous = positions.current.get(node.ref)
      const parent = node.parentRef === null ? undefined : positions.current.get(node.parentRef)
      const base = parent ?? { x: CENTER_X, y: CENTER_Y }
      const angle = index * 2.399963229728653
      const distance = parent === undefined ? 24 + index * 5 : 48
      const position = previous ?? {
        x: base.x + Math.cos(angle) * distance,
        y: base.y + Math.sin(angle) * distance,
      }
      return {
        ref: node.ref,
        radius: MapNodeShape.radius(node.kind),
        depth: depths.get(node.ref) ?? 0,
        x: position.x,
        y: position.y,
      }
    })
    const simulationLinks = data.links.map((link) => ({
      ...link,
      source: link.sourceRef,
      target: link.targetRef,
    }))
    const hasHierarchy = [...depths.values()].some((depth) => depth > 0)
    const simulation = forceSimulation<SimulationNode>(simulationNodes)
      .force(
        "link",
        forceLink<SimulationNode, SimulationLink>(simulationLinks)
          .id((node) => node.ref)
          .distance((link) => (link.type === "contains" ? 170 : 300))
          .strength(0.18),
      )
      .force(
        "charge",
        forceManyBody<SimulationNode>().strength((node) =>
          node.radius >= 28 ? -1400 : node.radius >= 20 ? -1100 : -850,
        ),
      )
      .force(
        "collide",
        forceCollide<SimulationNode>()
          .radius((node) => node.radius + 52)
          .iterations(2),
      )
      .force("center", forceCenter<SimulationNode>(CENTER_X, CENTER_Y).strength(0.04))
      .force("x", forceX<SimulationNode>(CENTER_X).strength(0.008))
      .force("y", forceY<SimulationNode>(CENTER_Y).strength(0.008))
      .alphaDecay(0.025)
      .velocityDecay(0.35)
    if (hasHierarchy) {
      simulation.force(
        "radial",
        forceRadial<SimulationNode>(
          (node) => MapCanvasGraph.ring(node.depth, focused),
          CENTER_X,
          CENTER_Y,
        ).strength(0.85),
      )
    }

    const savePositions = (): void => {
      for (const node of simulation.nodes()) {
        positions.current.set(node.ref, { x: node.x ?? CENTER_X, y: node.y ?? CENTER_Y })
      }
    }
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
    simulation.on("tick", () => {
      savePositions()
      setTick((value) => value + 1)
    })
    simulationRef.current = simulation
    simulation.stop()
    if (reducedMotion) {
      for (let step = 0; step < 260; step++) simulation.tick()
    } else {
      simulation.alpha(0.9).restart()
    }
    savePositions()
    setTick((value) => value + 1)

    return () => {
      simulation.stop()
    }
  }, [data])

  const visibleLinks = useMemo(
    () => MapCanvasGraph.visibleLinks(data.links, selectedId, focused),
    [data.links, selectedId, focused],
  )

  const labels = useMemo(() => {
    const candidates = data.nodes.flatMap((node) => {
      const position = positions.current.get(node.ref)
      if (position === undefined) return []
      return [
        {
          id: node.ref,
          text: HumanLabel.of(node.label),
          x: position.x,
          y: position.y,
          radius: MapNodeShape.radius(node.kind),
          selected: selectedId === node.ref,
          rank: MapCanvasGraph.rank(node.kind),
        },
      ]
    })

    return MapLabelEngine.place(candidates, candidates, MapCanvasGraph.viewBounds(variant))
  }, [data.nodes, selectedId, tick])

  return (
    <div className="map-canvas" aria-label="Architecture map">
      <svg
        ref={graph.svgRef}
        viewBox={MapCanvasGraph.viewBox(variant)}
        preserveAspectRatio={variant === "map" ? "xMidYMid meet" : "xMidYMid slice"}
        role="group"
        aria-label={`${data.nodes.length} elements and ${visibleLinks.length} connections`}
        onPointerDown={graph.onPointerDown}
        onPointerMove={graph.onPointerMove}
        onPointerUp={graph.onPointerUp}
        onPointerCancel={graph.onPointerCancel}
      >
        <g transform={graph.transform}>
          <defs>
            <marker
              id="map-edge-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" className="map-edge-arrow" />
            </marker>
          </defs>
          {visibleLinks.map((link) => {
            const source = positions.current.get(link.sourceRef)
            const target = positions.current.get(link.targetRef)
            if (source === undefined || target === undefined) return null
            const showLabel = selectedId === link.sourceRef || selectedId === link.targetRef
            return (
              <g key={link.ref} className={`map-edge map-edge-${link.type}`}>
                <line
                  x1={source.x}
                  y1={source.y}
                  x2={target.x}
                  y2={target.y}
                  vectorEffect="non-scaling-stroke"
                  markerEnd={link.type === "contains" ? undefined : "url(#map-edge-arrow)"}
                />
                {showLabel ? (
                  <text x={(source.x + target.x) / 2} y={(source.y + target.y) / 2 - 7}>
                    {link.label}
                  </text>
                ) : null}
              </g>
            )
          })}
          {data.nodes.map((node) => {
            const position = positions.current.get(node.ref)
            if (position === undefined) return null
            const radius = MapNodeShape.radius(node.kind)
            const selected = selectedId === node.ref
            const warning = warningIds.has(node.ref)
            return (
              <g
                key={node.ref}
                data-map-node="true"
                transform={`translate(${position.x} ${position.y})`}
                className={[
                  MapNodeShape.className(node.kind),
                  selected ? "map-node-selected" : "",
                  warning ? "map-node-warning" : "",
                  MapNodeShape.dashed(node.kind) ? "map-node-dashed" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                role={node.kind === "file" ? undefined : "button"}
                tabIndex={node.kind === "file" ? undefined : 0}
                aria-pressed={node.kind === "file" ? undefined : selected}
                aria-label={`${node.label}, ${node.kindLabel}`}
                onClick={() => {
                  if (node.kind !== "file") onSelect(node.ref)
                }}
                onDoubleClick={() => {
                  if (node.kind !== "file") onOpen(node.ref)
                }}
                onKeyDown={(event) => {
                  if (node.kind === "file") return
                  if (event.key === "Enter") {
                    event.preventDefault()
                    onOpen(node.ref)
                    return
                  }
                  if (event.key !== " ") return
                  event.preventDefault()
                  onSelect(node.ref)
                }}
              >
                {selected ? <circle className="map-node-halo" r={radius + 10} /> : null}
                <NodeShape kind={node.kind} radius={radius} />
                <circle className="map-node-core" r={node.kind === "system" ? 4 : 2.6} />
                <title>
                  {node.label} - {node.kindLabel}
                </title>
              </g>
            )
          })}
          {labels.map((label) => (
            <text
              key={`label-${label.id}`}
              className={
                label.selected ? "map-node-label map-node-label-selected" : "map-node-label"
              }
              x={label.x}
              y={label.y + label.height}
            >
              {label.text}
            </text>
          ))}
        </g>
      </svg>
      <p className="map-hint">Scroll to zoom, drag to pan. Click selects; double-click opens.</p>
    </div>
  )
})

function NodeShape({ kind, radius }: { kind: string; radius: number }) {
  if (MapNodeShape.diamond(kind)) {
    return (
      <rect
        className="map-node-shape"
        x={-radius}
        y={-radius}
        width={radius * 2}
        height={radius * 2}
        rx={4}
        transform="rotate(45)"
      />
    )
  }
  if (kind === "file") {
    return (
      <rect
        className="map-node-shape"
        x={-radius - 8}
        y={-radius + 6}
        width={(radius + 8) * 2}
        height={radius * 2 - 12}
        rx={6}
      />
    )
  }

  return <circle className="map-node-shape" r={radius} />
}

export class MapCanvasGraph {
  static visibleLinks(
    links: ForceGraphLink[],
    selectedId: string | null,
    focused: boolean,
  ): ForceGraphLink[] {
    if (focused || selectedId === null) return links
    return links.filter(
      (link) =>
        link.type === "contains" || link.sourceRef === selectedId || link.targetRef === selectedId,
    )
  }
  static depths(nodes: ForceGraphNode[]): Map<string, number> {
    const byRef = new Map(nodes.map((node) => [node.ref, node] as const))
    const depths = new Map<string, number>()
    for (const node of nodes) {
      let depth = 0
      let parent = node.parentRef
      const seen = new Set<string>()
      while (parent !== null && byRef.has(parent) && !seen.has(parent)) {
        seen.add(parent)
        depth++
        parent = byRef.get(parent)?.parentRef ?? null
      }
      depths.set(node.ref, depth)
    }

    return depths
  }

  static rank(kind: string): number {
    if (kind === "system") return 0
    if (kind === "subsystem") return 1
    if (kind === "component") return 2
    if (kind === "interface" || kind === "data_store") return 3

    return 4
  }

  static ring(depth: number, focused: boolean): number {
    if (depth <= 0) return 0
    if (focused) {
      if (depth === 1) return 100
      if (depth === 2) return 190

      return 260
    }
    if (depth === 1) return 190
    if (depth === 2) return 360

    return 520
  }

  static viewBox(variant: "map" | "node" | "source"): string {
    const bounds = MapCanvasGraph.viewBounds(variant)

    return `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`
  }

  static viewBounds(variant: "map" | "node" | "source"): {
    x: number
    y: number
    width: number
    height: number
  } {
    if (variant === "node") return { x: 400, y: 0, width: 800, height: 1000 }
    if (variant === "source") return { x: 200, y: 100, width: 1200, height: 800 }

    return { x: 0, y: 0, width: WIDTH, height: HEIGHT }
  }

  static build(
    nodes: WorkbenchSystemNode[],
    edges: WorkbenchSystemEdge[],
    selectedId: string | null,
    focused: boolean,
    filePath: string | null,
  ): { nodes: ForceGraphNode[]; links: ForceGraphLink[] } {
    const visible =
      focused && selectedId !== null ? MapFocus.visibleNodes(nodes, edges, selectedId) : nodes
    const refs = new Set(visible.map((node) => node.id))
    const graphNodes: ForceGraphNode[] = visible.map((node) => ({
      ref: node.id,
      label: node.label,
      kind: node.kind,
      kindLabel: node.kind_label,
      parentRef: node.parent_id,
      description: node.summary ?? "",
    }))
    const graphLinks: ForceGraphLink[] = visible.flatMap((node) => {
      if (node.parent_id === null || !refs.has(node.parent_id)) return []
      return [
        {
          ref: `contains:${node.id}`,
          sourceRef: node.parent_id,
          targetRef: node.id,
          label: "contains",
          type: "contains",
        },
      ]
    })
    for (const edge of edges) {
      if (!refs.has(edge.sourceId) || !refs.has(edge.targetId)) continue
      graphLinks.push({
        ref: edge.id,
        sourceRef: edge.sourceId,
        targetRef: edge.targetId,
        label: edge.label,
        type: edge.type,
      })
    }
    if (filePath !== null && selectedId !== null) {
      const ref = `file:${filePath}`
      graphNodes.push({
        ref,
        label: filePath.split("/").pop() ?? filePath,
        kind: "file",
        kindLabel: "File",
        parentRef: null,
      })
      graphLinks.push({
        ref: `mapped:${filePath}`,
        sourceRef: selectedId,
        targetRef: ref,
        label: "mapped to",
        type: "mapped",
      })
    }

    return {
      nodes: graphNodes,
      links: ForceGraphLinkSanitizer.sanitize(graphNodes, graphLinks),
    }
  }
}
