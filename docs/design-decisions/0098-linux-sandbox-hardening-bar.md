# 0098 — Linux-only sandbox hardening bar and residual-risk policy

Status: accepted. Amends decisions
[0052](0052-interactive-runtime-capture.md),
[0057](0057-runtime-capture-contracts.md),
[0058](0058-linux-sandbox-backend-and-launch-authority.md), and
[0060](0060-network-allowlist-and-readiness.md) for checklist item 9.1.

## Context

The fail-closed Linux bubblewrap backend, pasta/nftables network broker,
human-only loopback launch authority, and hostile-script tests are implemented,
but unresolved choices remained around non-Linux platforms, additional
seccomp/PID/disk/resource-limit controls, and the acceptable verification and
residual-risk bar. The human decision is to keep the supported boundary
Linux-only and define a concrete hardening bar rather than add another backend
or declare the current boundary complete by convention.

## Decision

- Linux bubblewrap is the only supported capture sandbox backend. Non-Linux
  platforms and Linux hosts missing required capabilities fail closed with an
  explicit unsupported/unavailable reason; there is no silent fallback,
  container dependency, or unsandboxed execution.
- The hardening bar documents and enforces these controls when the Linux
  backend claims a hardened launch:
  - required capability probes before launch (bubblewrap/user namespaces,
    network broker readiness, filesystem/workspace isolation, and declared
    process/resource controls);
  - seccomp filtering where supported by the host backend, PID namespace
    isolation, and configured disk/process/memory/resource ceilings;
  - explicit teardown of process groups, temporary workspaces, broker rules,
    and bounded output buffers;
  - residual-risk documentation stating what the sandbox does not protect
    against and which controls are host-conditional.
- If a required control for the declared hardened scope is unavailable, launch
  is rejected fail-closed with a specific reason. Optional host controls may
  be documented as unavailable only if the residual-risk contract explicitly
  bounds the resulting scope.
- Real-backend tests (bubblewrap and network broker) must run and assert the
  hardened behavior when the host probe reports the backend available rather
  than silently skipping on qualifying environments. Probe-failure tests may
  skip only after recording the explicit unavailable reason.
- Security documentation, validation fixtures, and launch errors reflect the
  implemented hardening bar and unsupported-platform behavior; no remote or
  plugin authority to launch is added.

## Consequences

Positive:

- Platform support and failure behavior become explicit and testable instead
  of implying container or unsandboxed fallbacks.
- Required resource/isolation controls reject unsafe launches when unavailable.
- Security documentation matches the verified Linux boundary.

Negative:

- Non-Linux hosts cannot run capture until a future human decision adds a
  backend.
- Requiring controls/probes may reject some restricted Linux environments that
  previously attempted capture.
