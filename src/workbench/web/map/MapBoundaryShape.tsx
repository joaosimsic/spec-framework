import { MAP_HEIGHT, MAP_WIDTH } from "./scene/map-layout"
import { MAP_TEXT_SIZE } from "./scene/map-typography"
import type {
  MapSceneBoundary,
  MapSceneBoundaryCrossing,
  MapSceneBoundaryPoint,
  MapSceneBoundaryPort,
} from "./scene/types"

export function BoundaryLayer({
  boundary,
  scale,
  onSelect,
  onOpen,
}: {
  boundary: MapSceneBoundary
  scale: number
  onSelect(id: string): void
  onOpen(id: string): void
}) {
  return (
    <g className="map-boundary">
      <circle
        className="map-boundary-ring"
        cx={MAP_WIDTH / 2}
        cy={MAP_HEIGHT / 2}
        r={boundary.ringRadius}
      />
      <circle
        className="map-boundary-ring map-boundary-ring-inner"
        cx={MAP_WIDTH / 2}
        cy={MAP_HEIGHT / 2}
        r={boundary.ringRadius - 18}
      />
      {boundary.crossings.map((crossing) => (
        <Crossing key={crossing.id} crossing={crossing} scale={scale} />
      ))}
      {boundary.ports.map((port) => (
        <Port key={port.id} port={port} scale={scale} onSelect={onSelect} onOpen={onOpen} />
      ))}
      {boundary.points.map((point) => (
        <Point key={point.id} point={point} scale={scale} onSelect={onSelect} onOpen={onOpen} />
      ))}
    </g>
  )
}

function Crossing({ crossing, scale }: { crossing: MapSceneBoundaryCrossing; scale: number }) {
  const input = crossing.inCount > 0
  const output = crossing.outCount > 0
  const label = `${crossing.inCount + crossing.outCount}`

  return (
    <g className={crossing.selected ? "map-crossing map-crossing-selected" : "map-crossing"}>
      <path
        className={input ? "map-crossing-internal map-crossing-input" : "map-crossing-internal"}
        d={`M ${crossing.sourceX} ${crossing.sourceY} L ${crossing.portX} ${crossing.portY}`}
        vectorEffect="non-scaling-stroke"
      />
      <path
        className={output ? "map-crossing-external map-crossing-output" : "map-crossing-external"}
        d={`M ${crossing.portX} ${crossing.portY} L ${crossing.targetX} ${crossing.targetY}`}
        vectorEffect="non-scaling-stroke"
      />
      <g
        className="map-crossing-count"
        transform={`translate(${crossing.portX} ${crossing.portY})`}
      >
        <text
          textAnchor="middle"
          y={-10 * scale}
          style={{ fontSize: `${MAP_TEXT_SIZE.edge * scale}px` }}
        >
          {label}
        </text>
      </g>
    </g>
  )
}

function Port({
  port,
  scale,
  onSelect,
  onOpen,
}: {
  port: MapSceneBoundaryPort
  scale: number
  onSelect(id: string): void
  onOpen(id: string): void
}) {
  const width = Math.max(58, port.label.length * 7 + 18) * scale
  const height = 24 * scale

  return (
    <g
      className={[
        "map-boundary-port",
        port.selected ? "map-boundary-port-selected" : "",
        port.unresolved ? "map-boundary-port-unresolved" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      transform={`translate(${port.x} ${port.y})`}
      role="button"
      tabIndex={0}
      aria-label={`Boundary port ${port.label}`}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(port.id)
      }}
      onDoubleClick={(event) => {
        event.stopPropagation()
        onOpen(port.id)
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onSelect(port.id)
        }
      }}
    >
      <rect x={-width / 2} y={-height / 2} width={width} height={height} rx={height / 2} />
      <text
        textAnchor="middle"
        y={4 * scale}
        style={{ fontSize: `${MAP_TEXT_SIZE.port * scale}px` }}
      >
        {port.label}
      </text>
      {port.inCount === 0 && port.outCount === 0 ? null : (
        <text
          className="map-boundary-port-count"
          textAnchor="middle"
          y={height / 2 + 12 * scale}
          style={{ fontSize: `${MAP_TEXT_SIZE.clusterCount * scale}px` }}
        >
          {port.inCount === 0 ? "" : `IN ${port.inCount}`}
          {port.inCount > 0 && port.outCount > 0 ? " · " : ""}
          {port.outCount === 0 ? "" : `OUT ${port.outCount}`}
        </text>
      )}
    </g>
  )
}

function Point({
  point,
  scale,
  onSelect,
  onOpen,
}: {
  point: MapSceneBoundaryPoint
  scale: number
  onSelect(id: string): void
  onOpen(id: string): void
}) {
  const centerX = MAP_WIDTH / 2
  const horizontal = point.x < centerX - 80 ? "left" : point.x > centerX + 80 ? "right" : "center"
  const labelAbove = horizontal === "center" && point.y > MAP_HEIGHT / 2
  const labelX =
    horizontal === "left"
      ? -(point.radius + 10 * scale)
      : horizontal === "right"
        ? point.radius + 10 * scale
        : 0
  const labelY =
    horizontal === "center"
      ? labelAbove
        ? -point.radius - 30 * scale
        : point.radius + 18 * scale
      : 5 * scale
  const kindY =
    horizontal === "center"
      ? labelAbove
        ? -point.radius - 15 * scale
        : point.radius + 31 * scale
      : 19 * scale
  const textAnchor = horizontal === "left" ? "end" : horizontal === "right" ? "start" : "middle"

  return (
    <g
      className={[
        "map-boundary-point",
        `map-boundary-point-${point.kind}`,
        point.selected ? "map-boundary-point-selected" : "",
        point.unresolved ? "map-boundary-point-unresolved" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      transform={`translate(${point.x} ${point.y})`}
      role="button"
      tabIndex={0}
      aria-label={`External point ${point.label}`}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(point.id)
      }}
      onDoubleClick={(event) => {
        event.stopPropagation()
        onOpen(point.id)
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onSelect(point.id)
        }
      }}
    >
      {point.selected ? <circle className="map-boundary-point-halo" r={point.radius + 12} /> : null}
      <circle className="map-boundary-point-mark" r={point.radius} />
      <circle className="map-boundary-point-core" r={5 * scale} />
      <text
        className="map-boundary-point-label"
        textAnchor={textAnchor}
        x={labelX}
        y={labelY}
        style={{ fontSize: `${MAP_TEXT_SIZE.system * scale}px` }}
      >
        {point.label}
      </text>
      <text
        className="map-boundary-point-kind"
        textAnchor={textAnchor}
        x={labelX}
        y={kindY}
        style={{ fontSize: `${MAP_TEXT_SIZE.clusterCount * scale}px` }}
      >
        {point.kind.toUpperCase()} · {point.relationCount} REL
      </text>
    </g>
  )
}
