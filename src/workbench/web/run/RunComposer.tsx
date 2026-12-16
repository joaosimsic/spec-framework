import { useState, type FormEvent } from "react"
import type { WorkbenchCaptureInput, WorkbenchCaptureScenario } from "../../types"
import { RUN_HTTP_METHODS, RunModel } from "../lib/run-model"

export function RunComposer({
  scenario,
  status,
  integrity,
  busy,
  onSend,
}: {
  scenario: WorkbenchCaptureScenario | null
  status: string | null
  integrity: string
  busy: boolean
  onSend(input: WorkbenchCaptureInput): Promise<boolean>
}) {
  const [formError, setFormError] = useState<string | null>(null)
  const [cliValue, setCliValue] = useState("")
  const [method, setMethod] = useState("GET")
  const [url, setUrl] = useState("")
  const [headers, setHeaders] = useState("")
  const [body, setBody] = useState("")
  const [queueTopic, setQueueTopic] = useState("")
  const [queueHeaders, setQueueHeaders] = useState("")
  const [queueBody, setQueueBody] = useState("")

  if (scenario === null) {
    return (
      <section className="run-card" aria-label="Capture console">
        <h2 className="card-label">Console</h2>
        <p className="run-note">The scenario declaration is unavailable for live inputs.</p>
      </section>
    )
  }

  const cli = RunModel.inputState(scenario, status, integrity, "cli")
  const http = RunModel.inputState(scenario, status, integrity, "http")
  const queue = RunModel.inputState(scenario, status, integrity, "queue")
  const supportsCli = scenario.adapters.includes("cli")
  const supportsHttp = scenario.adapters.includes("http")
  const supportsQueue = scenario.adapters.includes("queue")

  async function submitCli(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const payload = RunModel.cliInput(cliValue)
    if (payload[1] !== null) {
      setFormError(payload[1])
      return
    }
    setFormError(null)
    const sent = await onSend(payload[0])
    if (sent) setCliValue("")
  }

  async function submitQueue(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const payload = RunModel.queueInput({
      topic: queueTopic,
      headers: queueHeaders,
      body: queueBody,
    })
    if (payload[1] !== null) {
      setFormError(payload[1])
      return
    }
    setFormError(null)
    const sent = await onSend(payload[0])
    if (sent) {
      setQueueTopic("")
      setQueueHeaders("")
      setQueueBody("")
    }
  }

  async function submitHttp(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const payload = RunModel.httpInput({ method, url, headers, body })
    if (payload[1] !== null) {
      setFormError(payload[1])
      return
    }
    setFormError(null)
    const sent = await onSend(payload[0])
    if (sent) {
      setMethod("GET")
      setUrl("")
      setHeaders("")
      setBody("")
    }
  }

  return (
    <section className="run-card" aria-label="Capture console">
      <h2 className="card-label">Console</h2>
      {formError === null ? null : (
        <p className="run-danger" role="alert">
          {formError}
        </p>
      )}
      {supportsCli ? (
        <form className="run-form" onSubmit={(event) => void submitCli(event)}>
          <h3 className="run-form-title">CLI input</h3>
          <label className="run-field">
            <span>Command line input</span>
            <input
              type="text"
              value={cliValue}
              disabled={!cli.enabled || busy}
              placeholder="status --short"
              onChange={(event) => setCliValue(event.target.value)}
            />
          </label>
          {cli.enabled ? null : <p className="run-note">{cli.reason}</p>}
          <div className="run-confirm-actions">
            <button type="submit" className="button button-primary" disabled={!cli.enabled || busy}>
              {busy ? "Sending" : "Send CLI input"}
            </button>
          </div>
        </form>
      ) : null}
      {supportsHttp ? (
        <form className="run-form" onSubmit={(event) => void submitHttp(event)}>
          <h3 className="run-form-title">HTTP request</h3>
          <div className="run-http-line">
            <label className="run-field run-method-field">
              <span>Method</span>
              <select
                value={method}
                disabled={!http.enabled || busy}
                onChange={(event) => {
                  setMethod(event.target.value)
                  if (!RunModel.allowsBody(event.target.value)) setBody("")
                }}
              >
                {RUN_HTTP_METHODS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="run-field">
              <span>Request URL</span>
              <input
                type="url"
                value={url}
                disabled={!http.enabled || busy}
                placeholder="http://127.0.0.1:3000/path"
                onChange={(event) => setUrl(event.target.value)}
              />
            </label>
          </div>
          <label className="run-field">
            <span>Request headers (JSON object, optional)</span>
            <textarea
              rows={2}
              value={headers}
              disabled={!http.enabled || busy}
              placeholder='{"authorization": "Bearer hidden"}'
              onChange={(event) => setHeaders(event.target.value)}
            />
          </label>
          <label className="run-field">
            <span>Request body (optional)</span>
            <textarea
              rows={3}
              value={RunModel.allowsBody(method) ? body : ""}
              disabled={!http.enabled || busy || !RunModel.allowsBody(method)}
              onChange={(event) => setBody(event.target.value)}
            />
          </label>
          {http.enabled ? null : <p className="run-note">{http.reason}</p>}
          <p className="run-note">
            Raw requests, headers, and responses are redacted before saving.
          </p>
          <div className="run-confirm-actions">
            <button
              type="submit"
              className="button button-primary"
              disabled={!http.enabled || busy}
            >
              {busy ? "Sending" : "Send HTTP request"}
            </button>
          </div>
        </form>
      ) : null}
      {supportsQueue ? (
        <form className="run-form" onSubmit={(event) => void submitQueue(event)}>
          <h3 className="run-form-title">Queue / event input</h3>
          <label className="run-field">
            <span>Event topic</span>
            <input
              type="text"
              value={queueTopic}
              disabled={!queue.enabled || busy}
              placeholder="orders.created"
              onChange={(event) => setQueueTopic(event.target.value)}
            />
          </label>
          <label className="run-field">
            <span>Event headers (JSON object, optional)</span>
            <textarea
              rows={2}
              value={queueHeaders}
              disabled={!queue.enabled || busy}
              placeholder='{"x-trace-id": "trace-1"}'
              onChange={(event) => setQueueHeaders(event.target.value)}
            />
          </label>
          <label className="run-field">
            <span>Event body (optional)</span>
            <textarea
              rows={3}
              value={queueBody}
              disabled={!queue.enabled || busy}
              onChange={(event) => setQueueBody(event.target.value)}
            />
          </label>
          {queue.enabled ? null : <p className="run-note">{queue.reason}</p>}
          <p className="run-note">
            The event is delivered as one JSON line to the sandbox worker&#39;s stdin. Raw headers
            and body are redacted before saving.
          </p>
          <div className="run-confirm-actions">
            <button
              type="submit"
              className="button button-primary"
              disabled={!queue.enabled || busy}
            >
              {busy ? "Sending" : "Send queue event"}
            </button>
          </div>
        </form>
      ) : null}
      {!supportsCli && !supportsHttp && !supportsQueue ? (
        <p className="run-note">No live input adapters are declared.</p>
      ) : null}
    </section>
  )
}
