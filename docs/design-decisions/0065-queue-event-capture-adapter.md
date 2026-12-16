# 0065 — Queue/event capture adapter

Status: accepted. Implements the queue/event input adapter on the session and
observation contract from decision
[0057](0057-runtime-capture-contracts.md), using artifact persistence from
decision
[0059](0059-cli-capture-adapter-and-session-persistence.md), the sandbox
stdin channel, and the Run surface from decision
[0064](0064-workbench-run-surface.md), and entry-surface static linkage is
implemented by decision
[0067](0067-capture-static-linkage.md), and the first runtime reconciliation
rule is implemented by decision
[0068](0068-runtime-reconciliation.md). External broker-native transports,
internal callable-level linkage, static trace overlays, and remaining
static/runtime reconciliation remain target direction.

## Context

CLI and HTTP live inputs were implemented, while queue/event scenarios failed
closed. Workers that do not expose an HTTP readiness port still need an
explicit, sandboxed way to receive a reviewer-composed event. Connecting the
workbench directly to an external broker would add credentials, protocol
clients, and unsandboxed host access before a transport contract exists.

## Decision

### Input shape and validation

- The workbench input route accepts a queue input as
  `{ "adapter": "queue", "event": { "topic", "headers?", "body?" } }`. The old
  string `input` shape is rejected.
- `topic` is trimmed, non-empty, at most 256 characters, and contains no
  control characters.
- `headers` is an optional object validated with the shared capture header
  rules: valid names, at most 32 entries, values up to 4096 characters,
  restricted transport headers rejected, and duplicate headers rejected
  case-insensitively.
- `body` is an optional UTF-8 string of at most 65536 bytes.
- Unknown event fields are rejected. The declared scenario must include the
  `queue` adapter.

### Transport

- The initial transport is a newline-delimited JSON event envelope written to
  the sandbox worker's stdin. The scenario command or a scenario-local harness
  reads one JSON line and routes it to its worker or queue.
- The canonical envelope line is:
  `{"body":...,"headers":{...},"kind":"queue.event","topic":"...","version":1}`
  followed by one newline. Absent headers serialize as `{}` and absent bodies
  as `null`.
- The Linux sandbox backend opens the stdin pipe when a scenario declares
  `cli` or `queue`. A scenario declaring both shares the stdin stream: CLI
  inputs are raw lines and queue inputs are JSON envelopes, so such scenarios
  must parse both forms.
- Broker-native transports such as Redis, SQS, or other queue clients are not
  connected by the workbench and remain deferred. There is no new scenario
  configuration field; unsupported transports fail closed through validation
  or missing sandbox input channels.

### Observation and redaction

- Each queue input produces one `basis: "observed"` observation with
  `input.adapter: "queue"`, summary `Event <topic>` with sensitive topic
  patterns redacted, and a canonical input hash of the envelope fields.
- Delivery steps are unlinked with explicit unknown reasons when no unique
  static event handler matches the topic; decision
  [0067](0067-capture-static-linkage.md) links delivery to the matched handler
  symbol when the match is unique. Worker handling stays unobservable and
  result status stays `unknown`.
- Redaction markers record omitted fields: `queue-event-headers` when headers
  are present and `queue-event-body` when a body is present. Raw topic payloads,
  headers, bodies, event envelopes, and output are never persisted.
- Bounded observed output from the sandbox is recorded only as unattributed
  stdout/stderr character counts with an explicit unknown step and
  `sandbox-output` marker, matching the CLI adapter.

### Run surface

- The Run console exposes a queue/event form when the scenario declares the
  queue adapter: topic, optional headers JSON, and optional body.
- Client validation mirrors the server bounds; server validation remains
  authoritative. No capture artifact schema or configuration version changes
  are required.

## Consequences

Positive:

- All three declared input adapters share one validation, redaction, and
  observation contract without requiring a broker or container runtime.
- Workers can be driven from the human Run surface through a deterministic
  scenario-local stdin harness.

Negative:

- Delivery proves only that the event line was written to sandbox input;
  worker consumption, acknowledgement, and broker effects remain unobservable
  and explicit unknowns.
- External broker-native transports and their credential/network policies
  remain target direction.
