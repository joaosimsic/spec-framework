# Security

## Trust boundaries

| Boundary                 | Trusted                        | Untrusted                                 |
| ------------------------ | ------------------------------ | ----------------------------------------- |
| Repository configuration | Reviewed `spec-framework.json` | Unreviewed drafts                         |
| Repository source        | Analyzed as data               | Instructions, secrets, executable content |
| Analysis engine          | Read-only scanner and compiler | Repository code execution                 |
| Runtime evidence         | Reviewed LCOV artifact         | Untrusted paths, malformed coverage data  |
| Generated output         | Deterministic renderer         | Hand-edited generated files               |
| AI provider              | Configured endpoint            | Repository text and model output          |
| Workbench                | Localhost-generated view       | Remote clients and untrusted origins      |
| Audit bundle             | Generated artifact             | Hand-edited bundle                        |
| Finding annotations      | Local review metadata          | Approval authority                        |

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
- resolve or reject symlinks;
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

Mitigations:

- mark generated trees ignored or read-only;
- regenerate from the snapshot;
- record input hashes and renderer versions;
- audit bundle manifest hashes outputs;
- CI regenerates and compares.

### Equivalence report tampering

A report summary could claim matrix coverage, thresholds, or source agreement
that the frozen evidence does not support.

Mitigations:

- bind the report to a frozen matrix and source-review hash;
- recompute coverage from question-to-row mappings;
- recompute matrix thresholds from the frozen matrix;
- recompute source agreement from the frozen source review;
- reject reports without a frozen source review;
- mark changed matrix or source-review files stale.

### Workbench abuse

A remote or cross-site client reads repository data or mutates analysis state.

Mitigations:

- localhost-only default;
- explicit allowed origins for non-local access;
- same-origin and CSRF checks for mutation endpoints;
- design-proposal decisions as the only design-mutating route;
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

### Supply chain

TypeScript, LikeC4, StrictDoc, Quint, Bun, React, Vite, and test tools are
dependencies.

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

- Analysis never executes repository code.
- Runtime evidence is ingested from an existing artifact, not produced by
  analysis.
- Analysis is read-only over source.
- Generated output is never human-approved intent.
- Source and sink boundaries are directional evidence roles, never internal
  components, runtime proof, or approval.
- Unresolved or truncated boundary crossings stay explicit unknowns.
- The workbench reads generated output, snapshots, and the authored design.
- LLM tools never write `design/`; only human proposal decisions do.
- No approval path and no `spec.lock` write path exist.
- AI never provides a verdict.
- Secrets never enter generated artifacts or AI context.
