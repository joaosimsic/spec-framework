# 0061 — HTTP capture adapter

Status: accepted. Implements the HTTP request composer on the session and
observation contract from decision
[0057](0057-runtime-capture-contracts.md), using session persistence from
decision
[0059](0059-cli-capture-adapter-and-session-persistence.md) and the loopback
forwarding and network allowlist policy from decision
[0060](0060-network-allowlist-and-readiness.md). The Run surface is
implemented by decision
[0064](0064-workbench-run-surface.md), and the queue/event injector is
implemented by decision
[0065](0065-queue-event-capture-adapter.md), and entry-surface static linkage
is implemented by decision
[0067](0067-capture-static-linkage.md), and the first runtime reconciliation
rule is implemented by decision
[0068](0068-runtime-reconciliation.md); broker-native queue transports,
internal callable-level linkage, static trace overlays, and remaining
static/runtime reconciliation remain target direction.

## Context

Decision 0059 implemented CLI live input over sandbox stdin. HTTP live inputs
failed closed because a request composer needs a declared target policy,
loopback port forwarding, bounded transport, and capture-time redaction. The
sandbox now forwards loopback readiness ports and exposes the resolved endpoint
through `resolveEndpoint`, so the HTTP adapter can send requests to a service
inside the sandbox without exposing arbitrary host services.

## Decision

### Request input and validation

- The workbench input route accepts an HTTP input as
  `{ "adapter": "http", "request": { "method", "url", "headers?", "body?" } }`.
  CLI inputs keep their existing string form.
- Methods are limited to `DELETE`, `GET`, `HEAD`, `OPTIONS`, `PATCH`, `POST`,
  and `PUT`. URLs must be `http` or `https` URLs without credentials.
- Headers are optional, at most 32 entries, with valid names and values of at
  most 4096 characters. `Host`, `Content-Length`, connection-management,
  transfer, upgrade, and proxy headers are rejected; the composer supplies the
  original host and port as `Host`.
- Bodies are optional UTF-8 strings of at most 65536 bytes and are rejected for
  `GET` and `HEAD`.
- Unknown request fields are rejected so raw or unsupported capture fields
  cannot be persisted.

### Target access

- Loopback targets require `tcp` or `http` readiness on the same port. The
  request uses the sandbox execution's `resolveEndpoint` mapping, so it reaches
  the forwarded sandbox service port.
- Non-loopback targets must match an entry in `sandbox.network_allowlist`
  exactly by normalized host and port. Loopback targets and unlisted
  non-loopback targets fail closed before any request is sent.
- Requests carry no environment values and use only the declared request
  fields. The adapter does not follow redirects.

### Transport and observation

- Requests use bounded `node:http` or `node:https` transport against the
  resolved endpoint, preserve the URL path and query, send the original host
  and port as `Host`, and derive TLS `servername` for hostname targets. Response
  bodies and headers are discarded immediately.
- Each request produces one `basis: "observed"` observation. The input summary
  is `METHOD /pathname` without the query; the input hash is the canonical hash
  of method, URL, headers, and body.
- Response observations record only the numeric status. `2xx` and `3xx` results
  are `ok`; other statuses and transport failures are `error`. Failure
  summaries never include raw transport errors, server headers, or bodies.
- Steps are unlinked with explicit unknown reasons when no unique static HTTP
  route matches; decision [0067](0067-capture-static-linkage.md) links matching
  call/result/error steps to the matched route entry symbol while preserving
  the explicit unknown that internal callable execution was not observed.
  Runtime-derived pathnames in step summaries and link reasons are redacted
  before persistence. Redaction markers record omitted response bodies and, when present, request
  headers, request bodies, and query strings. Raw headers, bodies, query
  values, and response payloads are never persisted.

## Consequences

Positive:

- Interactive HTTP capture works against sandboxed loopback services through
  the existing readiness forwarding, and against explicitly allowlisted TCP
  targets.
- The observation schema and artifact bindings stay unchanged; HTTP evidence is
  redacted, hash-bound, and scenario/session-scoped.

Negative:

- Capture does not follow redirects or persist response details, so an
  observation proves delivery and status only.
- Loopback HTTP capture requires `tcp` or `http` readiness on the service port;
  a log-only scenario cannot target an arbitrary loopback port.
- Queue/event injection is implemented over sandbox stdin by decision
  [0065](0065-queue-event-capture-adapter.md); broker-native transports remain
  target direction.
