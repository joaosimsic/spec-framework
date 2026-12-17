# 0052 — Interactive runtime capture

Status: accepted; partially implemented. Capture records and artifact storage are
implemented from decision 0057, and fail-closed Linux sandbox launch with
human-only workbench authority is implemented from decision
[0058](0058-linux-sandbox-backend-and-launch-authority.md), and the CLI live
input adapter with active-session artifact persistence and read routes is
implemented from decision
[0059](0059-cli-capture-adapter-and-session-persistence.md), network
allowlists with TCP/HTTP readiness from decision
[0060](0060-network-allowlist-and-readiness.md), and the HTTP request composer
from decision [0061](0061-http-capture-adapter.md), and the Run surface from
decision [0064](0064-workbench-run-surface.md), and the queue/event adapter
from decision
[0065](0065-queue-event-capture-adapter.md), while broker-native queue
transports, deeper internal trace overlays, and reconciliation remain pending except
the first scenario-scoped unexpected-path rule implemented by decision
[0068](0068-runtime-reconciliation.md) and its Review/query/plugin exposure
implemented by decision
[0069](0069-runtime-findings-review-query.md). Amends
[0016](0016-generated-spec-product.md),
[0048](0048-runtime-evidence-ingestion.md), and
[0051](0051-ai-generated-code-review-and-lineage.md). Output-quality
evaluation of capture evidence is defined by
[0053](0053-output-quality-tests.md). Contract details are defined by
[0057](0057-runtime-capture-contracts.md).

Decision [0070](0070-capture-trace-overlay.md) derives the read-only Map and
Pipeline entry-surface capture overlay from this contract.

## Context

Reviewing an AI-generated codebase from static evidence alone leaves important
review questions unresolved. Static analysis can mark dynamic wiring, route
registration, dependency injection, environment-driven branches, and unresolved
calls as unknowns, but it cannot show what actually ran, which behavior is live
or dead, or which input reached which processing step and sink.

Decision [0048](0048-runtime-evidence-ingestion.md) kept runtime evidence at
arm's length by ingesting an existing LCOV file and deferred sandboxed execution
until a separate security decision. Decision
[0051](0051-ai-generated-code-review-and-lineage.md) made review and
source-system-sink lineage the product goal. The reviewer needs to observe
behavior interactively in the workbench, not only read static inferences.

## Decision

### Separate execution step

- Static analysis remains read-only and never executes repository code.
- Runtime capture is a separate, explicit step launched by the human reviewer.
  The workbench never executes repository code implicitly or during rendering.
- Capture runs only a declared target command inside an OS-level sandbox. The
  sandbox policy, cleanup rules, and authority are defined by
  [0057](0057-runtime-capture-contracts.md); no container runtime is required,
  and attaching to an already-running host process is deferred until a later
  decision defines a safe contract.
- Capturing appends runtime observation artifacts under `.spec/`; it never
  writes `spec/generated/`, source files, or `design/`.

### Workbench console is the first capture path

The reviewer drives the target app from a workbench Run surface:

- an HTTP request composer for web and API entry points;
- a CLI command runner for command entry points;
- a queue or event injector for worker entry points.

The console is the reference implementation of a capture input-adapter contract.
A proxied real-UI adapter is deferred; when added, it produces the same session
and observation records without changing graph, lineage, or review layers.

### Sessions and observations

- A session groups sequential inputs that share state, such as cookies,
  database rows, or files.
- An observation captures one step: input, called handlers and callables,
  branch decisions, state changes, data access, sink crossings, result or
  error, and unresolved or truncated steps.
- Observations link to the same symbols, components, and flows as the static
  model and carry evidence labels distinguishing observed from static-inferred
  and unknown behavior.
- Captured observations are evidence, not proof. Observed execution never
  claims complete runtime behavior, and unobserved behavior remains inferred or
  unknown.
- A captured session can be promoted to a named replayable scenario. Replay
  reproduces the captured evidence deterministically without depending on a
  live process.

### Artifacts and safety

- Runtime capture artifacts are hash-bound to the repository commit, snapshot,
  analyzer version, scenario, and session. Stale or tampered artifacts are
  rejected and remain visible as stale.
- Secrets and raw payloads are redacted at capture before persistence or AI
  delivery. Headers, bodies, environment values, and sink payloads follow the
  same redaction discipline as generated output.
- Capture authority, the sandbox boundary, capture artifact storage layout,
  observation schema, run configuration fields, and static/runtime
  reconciliation fields are defined by
  [0057](0057-runtime-capture-contracts.md). Only the human workbench launch
  has authority; CLI, plugin, and agents remain read-only.

### Static and runtime reconciliation

- Observed paths overlay the generated architecture, flows, and lineage without
  replacing the static model.
- Divergence between static and observed behavior may produce deterministic
  review findings, such as dead behavior, an unexpected runtime path, or a
  previously unresolved edge confirmed by execution.
- Review findings remain evidence-bound and calibrated; capture never grants
  approval and AI never provides a verdict.

## Consequences

Positive:

- Reviewers can judge behavior that static analysis cannot resolve by driving
  declared scenarios from the workbench.
- Live versus dead behavior, actual boundary crossings, and static/runtime
  divergence become reviewable with evidence.
- Runtime observations extend source-free comprehension and source-system-sink
  lineage without weakening the static analysis boundary.

Negative:

- Repository code executes during capture, requiring a sandbox, explicit
  authorization, and stronger secret handling.
- Capture artifacts add schema, snapshot-binding, redaction, and stale-handling
  work across analysis, persistence, workbench, query, and validation.
- Captured evidence is scenario-scoped and still incomplete outside what the
  reviewer exercised.

## Rules

- Never execute repository code during static analysis or workbench rendering.
- Never execute repository code without an explicit human launch of a declared
  scenario in a sandbox.
- Never persist unredacted secrets, request bodies, or sink payloads.
- Never hide an unresolved, truncated, or unobserved runtime step.
- Never present observed execution as complete runtime behavior or approval.
- Never let runtime capture write generated output, source files, or `design/`.
- Never let capture or AI approve, reject, pass, or fail a check.
- Never require a proxied UI adapter to satisfy the capture contract.
