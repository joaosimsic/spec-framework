import type { ApiFailure } from "../api"
import { CaptureOverlayModel } from "../lib/capture-overlay-model"
import type { WorkbenchCaptureOverlay } from "../../types"

export function CaptureOverlayControl({
  overlay,
  loading,
  failure,
  selectedSessionId,
  onSelect,
}: {
  overlay: WorkbenchCaptureOverlay | null
  loading: boolean
  failure: ApiFailure | null
  selectedSessionId: string | null
  onSelect(sessionId: string | null): void
}) {
  const sessions = overlay?.sessions ?? []
  const selectedMissing =
    selectedSessionId !== null && !sessions.some((session) => session.id === selectedSessionId)

  return (
    <div className="capture-overlay-control" aria-busy={loading}>
      <label>
        <span>Capture overlay</span>
        <select
          aria-label="Capture overlay scope"
          value={selectedSessionId ?? ""}
          disabled={loading && overlay === null}
          onChange={(event) => onSelect(event.target.value === "" ? null : event.target.value)}
        >
          <option value="">All current captures</option>
          {sessions.map((session) => (
            <option key={session.id} value={session.id}>
              {CaptureOverlayModel.sessionLabel(session)}
            </option>
          ))}
          {selectedMissing ? (
            <option value={selectedSessionId}>Selected capture unavailable</option>
          ) : null}
        </select>
      </label>
      <span
        className={
          failure === null
            ? "capture-overlay-status"
            : "capture-overlay-status capture-overlay-status-error"
        }
      >
        {failure !== null
          ? "Overlay unavailable"
          : loading
            ? "Loading"
            : sessions.length === 0
              ? "No captures"
              : `${overlay?.linked_input_count ?? 0}/${overlay?.input_count ?? 0} linked`}
      </span>
    </div>
  )
}
