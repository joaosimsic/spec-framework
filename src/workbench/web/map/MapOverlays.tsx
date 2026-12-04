import { MapLegend } from "./MapLegend"
import { MapStatus } from "./scene/map-status"

export function MapBreadcrumb({ segments }: { segments: string[] }) {
  return (
    <nav className="map-breadcrumb" aria-label="Map location">
      {segments.map((segment, index) => (
        <span key={`${segment}-${index}`} className="map-breadcrumb-segment">
          {index === 0 ? null : <span className="map-breadcrumb-divider">/</span>}
          <span className={index === segments.length - 1 ? "map-breadcrumb-current" : ""}>
            {segment}
          </span>
        </span>
      ))}
    </nav>
  )
}

export function MapZoomIndicator({ zoom }: { zoom: number }) {
  const slots = MapStatus.zoomSlots(zoom)

  return (
    <div className="map-zoom-indicator" aria-label={MapStatus.zoom(zoom)}>
      <span className="map-zoom-label">Scroll</span>
      <span className="map-zoom-dots" aria-hidden="true">
        {[1, 2, 3].map((slot) => (
          <span
            key={slot}
            className={slot <= slots ? "map-zoom-dot map-zoom-dot-on" : "map-zoom-dot"}
          />
        ))}
      </span>
      <span className="map-zoom-percent">{Math.round(zoom * 100)}%</span>
    </div>
  )
}

export function MapOverlays({
  breadcrumb,
  zoom,
  hiddenClusterCount,
}: {
  breadcrumb: string[]
  zoom: number
  hiddenClusterCount: number
}) {
  return (
    <>
      <div className="map-overlay map-overlay-bottom">
        <MapBreadcrumb segments={breadcrumb} />
        {hiddenClusterCount === 0 ? null : (
          <div className="map-hidden-clusters">
            +{hiddenClusterCount} subsystems collapsed · zoom to expand
          </div>
        )}
        <MapZoomIndicator zoom={zoom} />
        <span className="map-hint">Scroll to expand contents · drag to pan</span>
        <MapLegend />
      </div>
    </>
  )
}
