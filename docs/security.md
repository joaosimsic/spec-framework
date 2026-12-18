# Security

## Trust boundaries

| Boundary                  | Trusted                                               | Untrusted                                                  |
| ------------------------- | ----------------------------------------------------- | ---------------------------------------------------------- |
| Repository configuration  | Reviewed `spec-framework.json`                        | Unreviewed drafts                                          |
| Repository source         | Analyzed as data                                      | Instructions, secrets, executable content                  |
| Analysis engine           | Read-only scanner and compiler                        | Repository code execution                                  |
| Runtime capture (partial) | Declared scenario, OS-level sandbox, hashed artifacts | Live repository execution, raw payloads, untrusted outputs |
| Runtime evidence          | Reviewed LCOV artifact or capture artifact            | Untrusted paths, malformed coverage data                   |
| Generated output          | Deterministic renderer                                | Hand-edited generated files                                |
| AI provider               | Configured endpoint                                   | Repository text and model output                           |
| Workbench                 | Localhost-generated view                              | Remote clients and untrusted origins                       |
| Audit bundle              | Generated artifact                                    | Hand-edited bundle                                         |
| Finding annotations       | Local review metadata                                 | Approval authority                                         |

## Threats

### Repository text prompt injection

Source comments and documentation may contain instructions aimed at an AI
system.

Mitigations:

- treat repository text as data, never instructions;
- bind AI context to generated elements and source excerpts;
- validate every referenced element, file, and line;
- never let AI call tools or execute commands;
- label AI output `ai_inferred`.

### Path traversal and root escape

Analysis might read files outside a registered root.

Mitigations:

- canonicalize registered roots;
- reject paths outside allowed roots;
- canonicalize candidate paths with `realpath` and require the resolved path to
  stay inside its root, so symlink escapes are rejected for registered
  repositories, latest-snapshot source reads, and static assets; the scanner
  skips symlinks entirely;
- exclude `.spec`, dependencies, build output, and generated trees;
- never write source files during analysis.

### Secret exposure

Source files may contain credentials or environment configuration.

Mitigations:

- exclude `.env`, credential, and secret files from scanning;
- redact API keys, tokens, passwords, and private keys before AI requests;
- redact secret-like literals in normalized behavior expressions before
  persistence, packet delivery, and AI delivery;
- redact source/sink lineage endpoints, crossing evidence, and normalized
  processing expressions before persistence, packet delivery, and AI delivery;
- redact lineage branch conditions, switch-case values, and condition node
  labels with the same secret policy before persistence, so token comparisons
  and case literals never carry raw secret values into lineage paths, packets,
  query/plugin reads, or workbench lineage views;
- redact boundary endpoint identities and labels at target resolution
  (network query strings and URL credentials are excluded from identity;
  queue topics, environment targets, process commands, and database/filesystem
  paths are replaced with `[REDACTED]` markers) before persistence; identities
  without secret-like values are unchanged;
- redact review finding titles, explanations, recommendations, unknowns, and
  evidence notes when the generated spec is built, so packet, query/plugin,
  and workbench Review surfaces show `[REDACTED]` instead of raw secrets while
  exact source anchors are retained; deterministic detector text built from
  labels and conditions is covered by the same boundary;
- capture artifacts stay redacted before persistence and are re-verified by
  sentinel tests over local `.spec/runtime/` and promoted `scenarios/`
  session, observation, and manifest files plus read-back: no CLI input/output,
  HTTP query/header/body/response, queue header/body, environment value, or
  sink-payload sentinels persist (see `tests/runtime-capture-redaction.test.ts`
  and `tests/runtime-security.test.ts`);
- never store raw payloads, request bodies, or unredacted boundary values in
  lineage records;
- keep exact source anchors so a human can inspect the original value;
- never copy raw function bodies, full source files, or arbitrary source blocks
  into generated output;
- never log raw secrets;
- keep provider secrets in environment variables;
- store model metadata and hashes, not secrets.

### Generated output tampering

A human or agent edits `spec/generated/`.

Implemented mitigations:

- generated trees are ignored by Git and regenerated from the snapshot;
- input hashes and renderer versions are recorded;
- the audit bundle manifest hashes its outputs;
- CI regenerates the snapshot and runs `check` and `bundle`.

Target, not yet enforced: read-only filesystem mode for generated trees
(CHECKLIST 9.4 covers artifact hashing and read-only generated output and
remains unchecked for the read-only part). Hand-edited generated files are
therefore detected by regeneration and hash comparison, not prevented by
filesystem permissions.

### Legacy equivalence report tampering (retired)

The legacy comprehension interview/equivalence pipeline and its equivalence
reports are retired under decision
[0053](design-decisions/0053-output-quality-tests.md). No equivalence matrix,
threshold, or report is a current gate, so report-tampering mitigations for
that pipeline are not current mitigations. Stored legacy reports are marked
old-goal evidence and excluded from gating; the current output-quality
harness binds reviewer tasks to frozen output hashes instead.

### Reproducibility boundary

Snapshot and audit-bundle determinism is scoped to the same commit plus the
same analyzer, schema, rule, prompt, model, and renderer versions, with
canonical record ordering and key-sorted serialization; timestamps are metadata,
not identity, and input/output hashes are recorded in the audit manifest.
Derived verification runs and AI interpretations are derived evidence, not
byte-reproducible snapshot content. A captured session set does not change
generated snapshot output, and including capture artifacts in `spec bundle`
or the audit bundle remains target direction (CHECKLIST 8/9.5). Promoted
capture replay validates artifact hashes from the redacted fixture without a
live process.

### Workbench abuse

A remote or cross-site client reads repository data or mutates analysis state.

Mitigations:

- localhost-only default; a non-loopback host refuses to start without at
  least one explicitly configured allowed origin;
- explicit allowed origins for non-local access; unconfigured origins are
  rejected for mutations;
- same-origin and CSRF checks for mutation endpoints;
- design-proposal decisions as the only design-mutating route;
- runtime capture launch routes exist only on a loopback-bound workbench,
  require explicit confirmation plus a one-time scenario-scoped launch token,
  and are not exposed to CLI, plugin, or agent callers;
- registered roots only;
- no arbitrary filesystem access.

### AI reference fabrication

AI cites missing elements, files, or lines.

Mitigations:

- validate structured output against the snapshot;
- reject the whole response on an invalid reference;
- require evidence for findings;
- persist provider, model, prompt version, and input hashes;
- keep AI findings separate from deterministic findings.

### Runtime capture execution

Runtime capture executes repository code and can cause side effects, network
access, secret exposure, or sandbox escape.

Mitigations:

- static analysis and workbench rendering never execute repository code;
- capture is an explicit human-confirmed launch from the workbench of a
  declared start scenario, never implicit; CLI, plugin, and agent callers
  cannot launch;
- execution runs inside an OS-level sandbox with explicit filesystem, network,
  environment, and resource policy from decision
  [0057](design-decisions/0057-runtime-capture-contracts.md); the implemented
  Linux bubblewrap backend from decision
  [0058](design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
  isolates namespaces, mounts approved system paths read-only, mounts the
  repository read-only or in an ephemeral copy, denies network by default,
  filters environment variables, enforces agent limits, cleans up the process
  tree and ephemeral workspace, and fails closed when unavailable; no container
  runtime is required and no unsandboxed child-process fallback exists;
  non-Linux platforms are unsupported and fail closed (the backend probe
  rejects non-Linux platforms and unavailable bubblewrap);
- non-empty network allowlists and TCP/HTTP readiness use the fail-closed
  pasta/nftables network broker from decision
  [0060](design-decisions/0060-network-allowlist-and-readiness.md): an nftables
  output policy drops all UDP and undeclared TCP, accepts only loopback,
  established replies, and resolved allowlisted TCP endpoints, mounts only
  generated host entries for allowlisted hostnames, disables automatic port
  forwarding except the loopback readiness mapping, and fails closed when the
  broker tools are unavailable; readiness targets must be loopback or
  allowlisted;
- initial capture never attaches to an already-running host process;
- sessions reset state by recreating the sandbox and clean up processes after
  use; one active session per scenario and bounded concurrency apply;
- capture requires a current analysis snapshot and binds the session before
  accepting inputs; active local artifacts are updated under a serialized
  store, preserve the immutable binding, and reach explicit terminal status;
- the CLI adapter pipes declared stdin inputs into the sandbox, keeps raw input
  in sandbox memory, persists only a redacted summary, raw-input hash, and
  explicit unknown steps (linked to a uniquely matched static CLI entry symbol
  when available), and records observed output only as unattributed character
  counts plus a length/SHA-256 sink-payload summary; raw output is never
  persisted;
- HTTP capture inputs use bounded method/URL/header/body validation, reach only
  loopback targets matching tcp/http readiness ports or allowlisted TCP targets,
  send through the resolved sandbox endpoint, reduce response headers and
  bodies at capture to status plus a length/SHA-256 sink-payload summary, and
  persist only the redacted method/path summary, canonical request hash,
  numeric status, and redaction markers; runtime-derived paths and topics
  in unlinked static-link reasons are redacted before persistence;
- queue event inputs validate topic, header, and body bounds, write one
  canonical JSON event line to sandbox stdin, keep raw fields in sandbox
  memory, and persist only the topic summary, canonical hash, delivery step
  linked only to a uniquely matched static handler symbol or explicitly
  unlinked, worker-unknown markers, and
  `queue-event-headers`/`queue-event-body` redaction markers; broker-native
  transports are not connected by the workbench;
- secrets, CLI/HTTP/queue headers and bodies, environment values, and sink
  payloads are redacted at capture before persistence or AI delivery; only
  declared environment names are recorded (`environment-values` marker), raw
  values pass only as the sandbox child environment, and dynamic-loader
  variables (`LD_*`, `DYLD_*`, `GCONV_PATH`) are rejected from the allowlist;
  sandbox stdout/stderr
  and HTTP response bodies persist only as character counts, status, and
  length/SHA-256 payload summaries (`sandbox-output`, `http-response-body`,
  and `sink-payload` markers), never as raw text; broker-native queue
  transports remain target direction;
- local capture artifacts live under `.spec/runtime/`; promoted redacted
  scenarios are committed under `scenarios/`; both are hash-bound to commit,
  snapshot, analyzer version, scenario, and session, and stale or tampered
  artifacts are rejected;
- adversarial security tests (`tests/runtime-security.test.ts`) run untrusted
  repository scripts as declared scenario commands in the real bubblewrap
  sandbox (skipped only when the backend probe fails) and prove host
  reads/writes, network egress, environment exfiltration, symlink and
  namespace escapes, and capability or nested-unshare attempts fail in both
  read-only and copy modes, with copy workspaces excluding `.spec/` and
  `.git/` and leaving the host tree unchanged; fail-closed backend and
  loader-variable cases and local/promoted artifact tampering cases (manifest
  hash, session binding, observation content, deletion, reordering, and
  truncation) always run, and hostile-script secret leakage is checked
  against persisted local artifacts, promoted artifacts, and read-back
  sessions;
- capture never writes `spec/generated/`, source files, or `design/`;
- observations are scenario-scoped evidence, never complete runtime behavior or
  approval; reconciliation findings are recomputed read-only and carry explicit
  scenario/session scope; human annotations for runtime findings live only in
  local SQLite metadata with target kind `runtime_finding` and are never written
  into capture or generated artifacts; capture overlays are derived read-only
  from valid, current, stopped captures and exclude active, stale, tampered,
  and snapshot-mismatched artifacts.

### Supply chain

The dependencies in `package.json` are the TypeScript compiler, Ajv, Bun,
React, Vite, and the lint/format/test tooling. LikeC4, StrictDoc, and Quint
are retired curated-spec tools under decision
[0016](design-decisions/0016-generated-spec-product.md): they are not
dependencies, inputs, or generated exports of the current product.

Mitigations:

- pin versions in the lockfile;
- no dynamic plugin loading from untrusted paths;
- record tool versions in snapshots and bundles;
- treat external checker output as evidence with hashes.

### Resource exhaustion

Large repositories or graphs can exhaust memory or CPU.

Mitigations:

- bounded jobs and concurrency;
- scanner exclusions and file limits;
- bounded flow depth and path count;
- pagination and depth limits in graph APIs;
- token budgets and timeouts for AI.

## Product invariants

- Static analysis never executes repository code.
- Runtime capture executes only human-launched declared scenarios in a
  fail-closed OS-level sandbox from decisions
  [0052](design-decisions/0052-interactive-runtime-capture.md),
  [0057](design-decisions/0057-runtime-capture-contracts.md),
  [0058](design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
  and [0064](design-decisions/0064-workbench-run-surface.md),
  and records hashed, redacted observations.
- Runtime evidence is ingested from an existing artifact or captured explicitly
  by the reviewer; analysis never produces it implicitly.
- Static analysis is read-only over source.
- Runtime observations are scenario-scoped evidence, never complete runtime
  behavior, proof, or approval.
- Generated output is never human-approved intent.
- Source and sink boundaries are directional evidence roles, never internal
  components, runtime proof, or approval.
- Unresolved or truncated boundary crossings stay explicit unknowns.
- The workbench reads generated output, snapshots, the authored design, and
  explicit runtime capture artifacts; capture launch is authoritative only
  through the local workbench.
- LLM tools never write `design/architecture.json` directly and never
  accept/reject; the sole LLM write is appending a pending typed proposal to
  `design/proposals.json` via `spec_design_propose`; only human workbench
  decisions apply proposals.
- No approval path and no `spec.lock` write path exist.
- AI never provides a verdict.
- Secrets never enter generated artifacts, runtime capture artifacts, or AI
  context.
