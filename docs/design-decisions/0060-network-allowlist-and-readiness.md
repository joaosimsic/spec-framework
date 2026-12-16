# 0060 — Network allowlist enforcement and readiness probes

Status: accepted. Implements network allowlist enforcement and TCP/HTTP
readiness for the fail-closed Linux sandbox from decisions
[0057](0057-runtime-capture-contracts.md) and
[0058](0058-linux-sandbox-backend-and-launch-authority.md). The HTTP request
composer is implemented by decision
[0061](0061-http-capture-adapter.md), and the Run surface is implemented by
decision
[0064](0064-workbench-run-surface.md), and the queue/event adapter is
implemented by decision
[0065](0065-queue-event-capture-adapter.md), and entry-surface static linkage
is implemented by decision
[0067](0067-capture-static-linkage.md). Broker-native queue transports,
internal callable-level linkage, static trace overlays, and remaining
static/runtime reconciliation remain target direction.

## Context

Decision 0058 isolated every launch in an unshared network namespace and
rejected non-empty `network_allowlist` values and `tcp`/`http` readiness as
unsupported. Scenarios that start a local HTTP server or need an allowlisted
endpoint could not launch, and the host supervisor could not probe a server
bound to the sandbox's loopback.

## Decision

### Network broker boundary

- A launch uses the isolated bubblewrap network namespace as before when the
  allowlist is empty and readiness is `log`.
- When `network_allowlist` is non-empty or readiness is `tcp` or `http`, the
  backend runs the scenario in a per-launch user and network namespace managed
  by `pasta` with an nftables output policy installed before the service starts.
  Bubblewrap retains that namespace with `--share-net`. Pasta is the user-mode
  network broker; no container runtime or daemon is required.
- `pasta`, `nft`, and `sh` are optional backend tools. The backend advertises
  `network_allowlist` and `tcp`/`http` readiness only when all three are present
  and a probe in a throwaway pasta namespace can apply an nftables table. A
  missing tool or failed probe fails closed as unsupported for network features
  and leaves log-only, isolated launches unchanged.
- The nftables output chain defaults to drop. It accepts loopback traffic,
  established/related replies, and TCP connections to the resolved IP address
  and port of each allowlist entry. UDP, DNS, and undeclared destinations are
  dropped. Pasta port forwarding is disabled except for the readiness mapping
  below; UDP forwarding is always disabled.
- Allowlist entries are `host:port` TCP endpoints. Hosts may be IPv4 literals,
  bracketed IPv6 literals, or hostnames. Hostnames are resolved on the host at
  launch; resolved addresses become nftables rules and read-only `/etc/hosts`
  entries mounted into the sandbox. A target that cannot resolve fails the
  launch closed. IPv6 entries require a pasta probe that reports routable IPv6;
  otherwise they fail closed as unsupported.
- Network policy applies only to declared launch-time policy; no network
  environment variables or credentials are injected.

### Readiness probes

- `log` readiness keeps waiting for the declared output target.
- `tcp` readiness targets are `host:port`. A probe succeeds when a bounded TCP
  connection is established.
- `http` readiness targets are `http` or `https` URLs without credentials.
  A probe succeeds when a request receives a `2xx` or `3xx` response. Paths and
  query strings are preserved, and the original host and port are sent as the
  `Host` header.
- `tcp` and `http` targets must be loopback addresses inside the sandbox or
  match an entry in `network_allowlist`. Unlisted non-loopback targets fail
  closed before launch so readiness cannot probe arbitrary host services.
- For loopback targets, the broker forwards an ephemeral `127.0.0.1` host port
  to the guest target port. The supervisor probes that loopback forwarding
  endpoint; `resolveEndpoint` maps the guest target to the forwarded host
  endpoint for callers. The host port is released and temporary hosts state is
  removed with the sandbox.
- TCP and HTTP probes retry within `timeout_ms`. A sandbox process that exits
  before the probe succeeds fails immediately as readiness, and the runner
  stops and cleans up the sandbox.

## Consequences

Positive:

- Declared scenarios can bind loopback services and pass TCP or HTTP readiness
  using explicit allowlist policy instead of unsupported fail-closed errors.
- Undeclared outbound TCP and all UDP remain blocked; host and repository state
  remain isolated, and missing broker tools still fail closed.

Negative:

- Network allowlisting covers TCP endpoints; UDP endpoints remain unsupported.
- Hostname allowlist entries resolve once at launch, so address changes while
  a session is active are not followed.
- Loopback readiness exposes only the target port on a host loopback port for
  the lifetime of the sandbox session.
- Hosts with a disabled or unroutable IPv6 network use IPv4-only broker
  networking and reject IPv6 allowlist entries.
