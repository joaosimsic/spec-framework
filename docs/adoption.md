# Adoption

## Goal

Adopting the framework must not require rewriting the project. It analyzes the
repository and generates a spec product from evidence so you can review and
judge the codebase without relying on its source, especially when the code is
AI-generated and hard to trust or read.

## Existing project

```bash
bun install
bun run build:workbench
bun run bin/spec.ts analyze
bun run bin/spec.ts workbench
```

Register an additional local repository:

```bash
bun run bin/spec.ts projects add /workspace/other-project
bun run bin/spec.ts analyze --analysis-root /workspace/other-project
```

## Configuration

Commit `spec-framework.json` at the repository root:

```json
{
  "version": 2,
  "project": { "name": "my-project" },
  "analysis": {
    "roots": ["."],
    "exclude": ["dist", "coverage"],
    "flow_analysis": true
  },
  "diagnostics": {
    "ARC-002": { "threshold": 12 },
    "ARC-003": { "threshold": 12 }
  }
}
```

Do not hand-write architecture or requirement files. Analysis reconstructs them
from the repository.

## Runnable scenarios (records and Linux launch implemented; adapters target)

Decisions
[0052](design-decisions/0052-interactive-runtime-capture.md),
[0057](design-decisions/0057-runtime-capture-contracts.md), and
[0058](design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
define an explicit human-launched runtime capture path from the workbench Run
surface. Configuration version 2 accepts runnable `kind: "start"` scenarios
under `runtime.scenarios` with start commands, readiness checks, stop policy,
environment allowlists, adapters, and sandbox policy; the capture artifact
record layer validates and replays redacted observations. The Linux bubblewrap
backend launches declared start scenarios fail-closed with log, TCP, or HTTP
readiness, filesystem isolation, deny-by-default networking with allowlisted TCP
endpoints enforced by the pasta/nftables broker, resource limits, cleanup, and
loopback-only human launch tokens; missing broker tools fail closed. The CLI
input adapter, active-session artifact
persistence, terminal statuses, and artifact-backed workbench session
list/detail routes are implemented from decision 0059, and the HTTP request
composer is implemented from decision 0061, and the workbench Run surface with
declared scenario listing and promotion controls is implemented from decision
0064, and the queue/event stdin envelope adapter from decision 0065, and
entry-surface observation static linkage from decision 0067 and the
entry-surface Map/Pipeline overlay from decision 0070; broker-native queue
transports, internal callable-level linkage, and deeper internal trace overlays
remain target direction. Initial capture launches sandboxed start
commands only; host-process
attach and CLI/agent launch are not authorized.

## What is generated

- architecture hierarchy;
- files and symbols;
- observed behavior records;
- observed contracts;
- verification records;
- functional flows;
- target direction: branch-aware source → processing → sink lineage and
  directional boundary crossings;
- deterministic findings for duplicated or scattered behavior, unresolved
  boundary access, unresolved lineage, configured boundary ownership
  violations, configured unexpected source-to-sink paths, repeated boundary
  work, shared boundary ownership, mixed, bypassed, and leaked boundaries,
  inefficient logic, inconsistent handling, unclear behavior ownership, and
  unassigned or ambiguous implementation ownership; target review findings for
  unconfigured unexpected lineage and remaining inefficient logic;
- runtime capture artifact records, read-only query/replay surfaces,
  fail-closed Linux sandbox launch, allowlisted TCP networking and TCP/HTTP
  readiness, the CLI live input adapter with active-session artifact
  persistence, and the HTTP request composer from decisions 0052, 0057, 0058,
  0059, 0060, 0061, and 0065; entry-surface static linkage and the first
  scenario-scoped divergence rule (0067, 0068) are implemented, while
  broker-native queue transports and dead-behavior/resolved-unknown divergence
  findings remain target direction;
- optional AI hypotheses;
- snapshots and comparison;
- audit bundle.

## Incremental adoption

Start with one repository. Review:

1. generated architecture hierarchy and behavior/type dossiers;
2. entry points, flows, and target source-system-sink lineage;
3. unassigned files, unresolved calls, and unresolved boundary crossings;
4. review findings about duplicated behavior, boundaries, and logic;
5. snapshot comparison after a generated change or LLM iteration.

Expand analysis roots or add external checks when useful.

## Support matrix

| Capability                             | Supported now | Fallback                                                      |
| -------------------------------------- | ------------- | ------------------------------------------------------------- |
| TypeScript/JavaScript analysis         | yes           | none                                                          |
| Generated architecture                 | yes           | package/directory grouping                                    |
| Static flows                           | yes           | bounded unresolved findings                                   |
| Source-system-sink lineage/review      | target        | static data access + flows                                    |
| Interactive runtime capture            | partial       | LCOV ingestion, fail-closed Linux launch, CLI/HTTP live input |
| Deterministic diagnostics              | yes           | unknown classification                                        |
| AI hypotheses                          | optional      | none                                                          |
| Rust discovery                         | legacy only   | not part of generated spec                                    |
| Authored LikeC4/StrictDoc/Quint inputs | retired       | regenerate from source                                        |

## Migration from curated specs

- Remove reliance on `spec/architecture`, `spec/requirements`, `spec/formal`,
  `spec/contracts`, and `spec/spec.lock`.
- Add `spec-framework.json`.
- Run analysis and inspect generated output.
- Delete curated spec inputs after the generated equivalent is reviewed.
- Do not copy generated output back into source.

## Adoption checklist

- [ ] `spec-framework.json` committed.
- [ ] `spec analyze` succeeds.
- [ ] Workbench Map opens.
- [ ] Flows and findings are visible.
- [ ] Snapshot comparison works after one change.
- [ ] No workbench route reads curated spec sources.
- [ ] No generated output claims approval.
