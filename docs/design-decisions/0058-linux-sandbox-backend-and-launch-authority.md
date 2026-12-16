# 0058 — Linux sandbox backend and capture launch authority

Status: accepted. Implements the sandbox and authority boundary from decisions
[0052](0052-interactive-runtime-capture.md) and
[0057](0057-runtime-capture-contracts.md) for declared start scenarios. The
CLI input adapter, session artifact persistence, and artifact-backed workbench
session routes are implemented by decision
[0059](0059-cli-capture-adapter-and-session-persistence.md). Network allowlist
enforcement and TCP/HTTP readiness are implemented by decision
[0060](0060-network-allowlist-and-readiness.md), and the HTTP request composer
is implemented by decision
[0061](0061-http-capture-adapter.md), and the Run surface is implemented by
decision
[0064](0064-workbench-run-surface.md), and the queue/event adapter is
implemented by decision
[0065](0065-queue-event-capture-adapter.md), and entry-surface static linkage
is implemented by decision
[0067](0067-capture-static-linkage.md). Broker-native queue transports,
internal callable-level linkage, static trace overlays, and remaining
reconciliation remain target direction.

## Context

Decision 0057 fixed the sandbox, storage, observation, and authority contracts
but left the first OS-level backend and the human-only launch path to
implementation. The backend must not require a container runtime, must fail
closed, and must never fall back to a plain child process. Launch authority must
not be exposed to CLI, plugin, or agent callers.

## Decision

### Linux backend

- The first sandbox backend is `linux-bubblewrap`, using `bwrap`, `prlimit`, and
  `taskset` from the host. It is unavailable on other platforms and fails
  closed when a tool is missing or the bubblewrap namespace probe fails.
- Every launch creates a fresh sandbox with unshared user, PID, network, IPC,
  UTS, and cgroup namespaces, a new session, dropped capabilities, and disabled
  nested user namespaces. There is no unsandboxed fallback.
- Only approved system runtime paths (`/usr`, `/bin`, `/sbin`, `/lib`,
  `/lib64`, `/nix`, and selected `/etc` runtime files) are mounted read-only.
  The repository is mounted at `/workspace` read-only for `read-only`, or
  copied to an ephemeral workspace bound writable at `/workspace` for `copy`.
  `/tmp` is a tmpfs and `/proc` and a minimal `/dev` are private.
- `read-only` writes fail. `copy` writes affect only the ephemeral workspace,
  which is removed after the process exits or is stopped. Every session creates
  a new workspace or mount, so state reset means a new sandbox.
- Network access is denied by default by the isolated network namespace.
  Decision
  [0060](0060-network-allowlist-and-readiness.md) adds the fail-closed
  pasta/nftables network broker for allowlisted TCP endpoints and TCP/HTTP
  readiness; when the broker tools or probe are unavailable, non-empty
  `network_allowlist` and TCP/HTTP readiness fail closed as unsupported.
- Only declared environment variable names pass to the sandbox, resolved from
  the human launch environment and never persisted. Dynamic loader variables
  (`LD_*`, `DYLD_*`, `GCONV_PATH`) are rejected so they cannot affect host
  sandbox launcher binaries.
- Memory is limited with `prlimit --as`, CPU time with `prlimit --cpu`, CPU
  placement with `taskset` restricted to the allowed CPU set and declared CPU
  count, and wall-clock time by the supervisor timer. Stop sends the declared
  signal, waits the stop timeout, then sends `SIGKILL`. Process-tree teardown
  follows from the PID namespace and bubblewrap's parent-death handling.
- Log, TCP, and HTTP readiness are implemented; TCP and HTTP use the network
  broker from decision
  [0060](0060-network-allowlist-and-readiness.md) and fail closed when it is
  unavailable.

### Launch authority

- Launch capability exists only in a loopback-bound workbench server. A
  non-local workbench has no capture launch service and rejects capture routes.
- The workbench uses the existing local binding, origin, and CSRF checks for
  mutations. `POST /api/v1/projects/:id/capture/launch-token` requires
  `confirmed: true` and a declared scenario ID, and returns a one-time launch
  token scoped to that scenario with a short expiry.
- `POST /api/v1/projects/:id/capture/sessions` requires the scenario ID, the
  launch token, and `confirmed: true`. The token is consumed once. One active
  session per scenario and a bounded concurrent-session limit apply before the
  sandbox starts.
- `POST /api/v1/capture/sessions/:id/stop` stops and cleans up an active
  session. Closing the workbench stops active sessions.
- Launch tokens are not returned by `/api/session`, CLI commands, query
  surfaces, plugin tools, or agents. CLI and plugin surfaces remain read-only
  over capture artifacts.

## Consequences

Positive:

- Declared scenario launch fails closed without an OS-level sandbox backend and
  does not require a container runtime or daemon.
- Host files, network, environment values, and repository writes are isolated,
  and ephemeral state is cleaned up.
- Human launch authority is explicit, local-only, one-time, scenario-scoped,
  and bounded.

Negative:

- Non-Linux platforms fail closed until a backend exists.
- Allowlisted endpoints cover TCP only and hostname resolution is fixed at
  launch; UDP endpoints remain unsupported.
- The copy filesystem mode duplicates repository files and excludes `.spec/`
  and `.git/` from the copy.

## Rules

- Never execute repository code without an OS-level sandbox; never fall back to
  a plain child process.
- Never expose capture launch tokens or launch authority to CLI, plugin, or
  agent callers.
- Never allow unsupported sandbox policy fields to fall through to execution.
- Never persist launch environment values or leave ephemeral workspace state
  behind.
