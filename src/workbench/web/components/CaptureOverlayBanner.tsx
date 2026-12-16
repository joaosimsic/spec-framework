import type { ApiFailure } from "../api"
import { CaptureOverlayModel } from "../lib/capture-overlay-model"
import type { WorkbenchCaptureOverlay } from "../../types"

export function CaptureOverlayBanner({
  overlay,
  failure,
  selectedSessionId,
  onSelect,
}: {
  overlay: WorkbenchCaptureOverlay | null
  failure: ApiFailure | null
  selectedSessionId: string | null
  onSelect(sessionId: string | null): void
}) {
  if (failure !== null) {
    return (
      <div className="capture-overlay-banner capture-overlay-banner-warning" role="alert">
        <strong>Capture overlay unavailable.</strong>
        <span>{failure.message}</span>
        {selectedSessionId === null ? null : (
          <button type="button" className="button button-secondary" onClick={() => onSelect(null)}>
            Show all captures
          </button>
        )}
      </div>
    )
  }
  if (overlay === null || overlay.sessions.length === 0) return null

  return (
    <div className="capture-overlay-banner" role="status">
      <strong>Capture overlay</strong>
      <span>{CaptureOverlayModel.scopeLabel(overlay)}</span>
      <span>Entry-surface links only; internal execution remains unobserved.</span>
    </div>
  )
}
