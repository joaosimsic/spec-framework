# 0091 — Capture input-adapter seam: contract and default registry

Status: accepted and implemented for the CLI, HTTP, and queue/event
adapters. The deferred proxied-UI adapter itself remains target direction.
Amends the input-adapter contract in
[0057](0057-runtime-capture-contracts.md); the deferral and the
same-contract rule come from
[0052](0052-interactive-runtime-capture.md) and
[0057](0057-runtime-capture-contracts.md).

## Context

Decisions [0052](0052-interactive-runtime-capture.md) and
[0057](0057-runtime-capture-contracts.md) require every capture input to
implement one contract — send one input, emit one observation — and defer
the proxied-UI adapter: when added, it produces the same session and
observation records without changing graph, lineage, or review layers.
Decisions [0059](0059-cli-capture-adapter-and-session-persistence.md),
[0061](0061-http-capture-adapter.md), and
[0065](0065-queue-event-capture-adapter.md) implemented the CLI, HTTP, and
queue adapters on that contract, and
[0067](0067-capture-static-linkage.md) linked their observations with
explicit unlinked reasons, consumed generically by
[0068](0068-runtime-reconciliation.md) and
[0069](0069-runtime-findings-review-query.md).

In the implementation the seam was implicit: the three adapters shared only
a `send()` shape with different request types, `WorkbenchCaptureSession`
hard-coded the three instances with per-kind generation and link-request
switches, and the static linker and reconciliation engine used closed
per-kind maps and labels. Adding a deferred adapter would have required
editing session dispatch and downstream modules, contrary to the contract.

## Decision

- One exported `RuntimeCaptureInputAdapter` contract lives in
  `src/runtime/capture-input-adapter.ts`: an adapter kind plus
  `send(context)` returning
  `Result<RuntimeObservation, RuntimeSandboxFailure>` over a context with
  the scenario, session id, sequence, input, and sandbox execution, plus an
  optional `linkRequest(input, scenario)` returning a
  `RuntimeCaptureLinkRequest` or `null`.
- Thin kind wrappers (`RuntimeCaptureCliInputAdapter`,
  `RuntimeCaptureHttpInputAdapter`, `RuntimeCaptureQueueInputAdapter`)
  adapt the existing concrete adapters to the contract and own their
  link-request derivation. The concrete adapters and their `send()` APIs
  are unchanged.
- `RUNTIME_CAPTURE_DEFAULT_INPUT_ADAPTERS` is the default registry, keyed
  exactly by `RUNTIME_CAPTURE_ADAPTERS` (`http`, `cli`, `queue`), exported
  through `src/runtime/index.ts` together with the contract and registry
  types.
- `WorkbenchCaptureSession` resolves the adapter from the session registry
  (injected through `inputAdapters`, or the default registry) by
  `input.adapter`, still rejects adapters the scenario does not declare,
  fails closed for unregistered adapters, derives the static link request
  through the adapter, and persists exactly one hash-chained observation
  per accepted input through the existing store. An adapter with no link
  matcher derives a `null` link request and stays explicitly unlinked with
  its own unknown reasons.
- The static linker treats unknown adapter kinds generically (no generic
  unknowns to strip, the `call` step is primary) and reconciliation labels
  unknown kinds with the adapter string itself, so a future kind requires
  no new branch in either module.
- No persisted-schema change: `RUNTIME_CAPTURE_ADAPTERS` remains
  `["http", "cli", "queue"]` and `RUNTIME_CAPTURE_SCHEMA_VERSION` remains
  `1`. No proxied-UI kind, transport, sandbox-backend channel, or Run UI
  control is added, and spec IR/graph generation, lineage paths,
  capture-static-linkage semantics, and runtime reconciliation/review
  findings are untouched.
- The proxied-UI adapter is not implemented. When a later decision adds
  it, it is a new adapter/registry entry and input transport only,
  implementing this contract without changes to graph, lineage, or review
  layers. The contract is proven now with a stub adapter injected through
  the registry/session seam in tests.

## Consequences

Positive:

- A future adapter contributes the same session/observation records through
  one dispatch path; session, store, linkage, reconciliation, and review
  code do not learn a new per-kind branch.
- Existing CLI, HTTP, and queue observations, linkage results, and
  reconciliation findings are unchanged.

Negative:

- The workbench capture router still parses request bodies into the
  persisted `RuntimeCaptureInput` union for the three current kinds; that
  parsing is the HTTP transport boundary for the existing Run surface, not
  part of the per-input adapter seam. A future transport owns its own
  input parsing.
- Adapter registration is a session/composition concern: a custom registry
  replaces the default wholesale, and a missing entry fails closed.
