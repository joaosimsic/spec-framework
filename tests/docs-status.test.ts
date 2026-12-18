import { describe, expect, test } from "bun:test"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

const STALE_SECURITY_AND_REPRODUCIBILITY_CLAIMS = [
  "Optional LikeC4 and StrictDoc exports",
  "LikeC4, optional export",
  "StrictDoc, optional export",
  "TypeScript, LikeC4, StrictDoc, Quint, Bun, React, Vite, and test tools are dependencies.",
  "bind the report to a frozen matrix and source-review hash",
  "may be used as optional renderers or external checkers",
  "| Optional exports | LikeC4",
  "LikeC4 may be generated as an optional conceptual export.",
  "The audit bundle remains reproducible and complete.",
  "captured session set produce the same generated output",
  "configured build/test commands, and generated-spec renderer are reproducible",
  "The spec product is reproducible for a commit, analyzer version, rule version, prompt version, and model version.",
]

const REQUIRED_SCOPED_CLAIMS = [
  {
    documentPath: "docs/vision.md",
    phrases: [
      "schema version",
      "renderer version",
      "canonical ordering",
      "not byte-reproducible snapshot content",
    ],
  },
  {
    documentPath: "docs/principles.md",
    phrases: [
      "A captured session set is not an input to generated snapshot output",
      "schema version",
      "renderer version",
    ],
  },
  {
    documentPath: "docs/ux/presentation.md",
    phrases: ["inclusion of runtime capture artifacts in the bundle remains target direction"],
  },
  {
    documentPath: "docs/landscape.md",
    phrases: ["landscape references, not composed dependencies", "absent from `package.json`"],
  },
  {
    documentPath: "docs/references.md",
    phrases: ["Retired tools (not composed)", "absent from `package.json`"],
  },
  {
    documentPath: "docs/security.md",
    phrases: [
      "non-Linux platforms are unsupported and fail closed",
      "Legacy equivalence report tampering (retired)",
      "dynamic-loader",
      "A captured session set does not change generated snapshot output",
    ],
  },
  {
    documentPath: "docs/tooling.md",
    phrases: ["they are not dependencies, spec inputs, or generated exports"],
  },
]

const STALE_STATUS_PHRASES = [
  "human console launch remains target direction",
  "Directional source-system-sink lineage paths are target direction",
  "target direction: captured runtime session",
  "target direction: hash-bind captured runtime sessions",
  "capture is target direction from decision",
  "Workbench Run capture (target)",
  "Run (target)",
  "architecture.gen.c4",
  "requirements.gen.sdoc",
  "spec.pdf",
  "0053-output-quality-tests.md); not started",
  "harness remains target direction",
  "legacy pending the output-quality refactor",
  "reviewer gate target direction",
  "target direction: source-free review validation on AI-generated code fixtures",
  "Output quality test refactor (target)",
  "Next direction (target) — output-quality test refactor",
  "[ ] Seeded validation/security fixtures for capture",
  "evaluation of what reviewers can understand and judge from output is target direction",
]

const REQUIRED_TARGET_DIRECTION_CLAIMS = [
  {
    documentPath: "docs/roadmap.md",
    phrases: [
      "quality gates and metrics tracking, real-repository runs, and numeric calibration thresholds (7.8) remain pending",
      "checklist verification of the gap engine remains pending",
      "large-graph performance validation and the pending output-quality items above",
      "internal callable/branch/state/sink observation and deeper overlays remain target direction",
      "proxied-UI transport itself remains target direction",
      "per-item `/lineage/:id` and `/review-findings` endpoints remain target direction",
    ],
  },
  {
    documentPath: "docs/roadmap/architecture-intelligence.md",
    phrases: [
      "[x] Seeded validation/security fixtures for capture",
      "display/discoverability measurement (7.5), the refinement tracking ledger",
      "Broker-native queue transports (target direction)",
      "Deeper internal callable/branch/state/sink trace overlay (target direction)",
      "proxied-UI transport itself remains target direction",
    ],
  },
  {
    documentPath: "docs/evaluation.md",
    phrases: [
      "Still target/pending: the display/discoverability measurement method (7.5)",
      "remain pending and must not be reported as available",
      "Deeper internal metrics below remain target direction",
    ],
  },
  {
    documentPath: "docs/api/architecture-intelligence-api.md",
    phrases: [
      "dedicated observation-list route remains target direction",
      "`/lineage/:id`, and `/review-findings` endpoints remain target direction",
    ],
  },
  {
    documentPath: "docs/architecture/audit-bundle.md",
    phrases: [
      "Including runtime capture session/observation summaries, artifact hashes, and static/runtime divergence findings in the bundle remains target direction",
      "bundle inclusion and dead-behavior/resolved-unknown findings remain target",
    ],
  },
  {
    documentPath: "docs/architecture/query-and-agent-interface.md",
    phrases: [
      "these are not yet implemented in v8",
      "dead behavior, resolved unknowns, and deeper internal trace overlays remain target direction",
    ],
  },
  {
    documentPath: "docs/architecture/graph-rendering.md",
    phrases: [
      "worker physics, canvas rendering, and large-graph performance validation remain open",
    ],
  },
  {
    documentPath: "docs/security.md",
    phrases: [
      "Target, not yet enforced: read-only filesystem mode for generated trees",
      "including capture artifacts in `spec bundle` or the audit bundle remains target direction",
    ],
  },
  {
    documentPath: "docs/vision.md",
    phrases: [
      "discoverability measurement, refinement tracking, quality-gate and metric tracking, real-repository runs, and numeric calibration remain pending",
    ],
  },
  {
    documentPath: "docs/principles.md",
    phrases: [
      "numeric calibration thresholds remain pending and must not be presented as available",
      "including capture artifacts in the bundle remains target direction",
    ],
  },
  {
    documentPath: "docs/validation/generated-spec-validation.md",
    phrases: [
      "display/discoverability measurement method (7.5), refinement tracking ledger (7.6), tracked quality gates and metrics, real-repository runs, and numeric calibration thresholds (7.8) remain pending",
    ],
  },
  {
    documentPath: "docs/open-questions.md",
    phrases: [
      "Which base rates keep runtime capture and divergence findings calibrated?",
      "Which OS-level sandbox backend should non-Linux platforms use",
      "what configurable cutoffs and unknown markers are acceptable?",
      "How should promoted replay scenarios be reviewed and updated when the repository changes?",
      "Which provider modes should be supported after the local OpenAI-compatible endpoint?",
      "How should AI finding confidence be calibrated?",
      "Which renderer should produce a PDF audit rendering, if one is added? (No bundle PDF is currently produced.)",
      "Which secret patterns must be excluded before scanning?",
      "Which resource limits prevent denial of service on huge repositories?",
    ],
  },
  {
    documentPath: "README.md",
    phrases: [
      "tracked quality gates and metrics, real-repository runs, and numeric calibration thresholds",
      "broker-native queue transports, internal callable linkage, dead-behavior/resolved-unknown reconciliation, and deeper internal trace overlays remain target direction",
    ],
  },
]

describe("documentation status", () => {
  test("index lists every document and every markdown link resolves", async () => {
    const documents = await collectMarkdownFiles("docs")
    const indexText = await Bun.file("docs/index.md").text()
    const indexLinks = new Set(
      [...indexText.matchAll(/\]\(([^)]+)\)/g)].map((linkMatch) =>
        linkMatch[1].split("#")[0].trim(),
      ),
    )
    const unlisted = documents.filter(
      (documentPath) =>
        documentPath !== "docs/index.md" && !indexLinks.has(documentPath.slice("docs/".length)),
    )
    expect(unlisted).toEqual([])

    documents.push("README.md")
    const brokenLinks: string[] = []
    for (const documentPath of documents) {
      const text = await Bun.file(documentPath).text()
      const directory = documentPath.includes("/")
        ? documentPath.slice(0, documentPath.lastIndexOf("/"))
        : "."
      for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
        const link = match[1].split("#")[0].trim()
        if (link === "" || link.startsWith("http://") || link.startsWith("https://")) continue
        const target = join(directory, link)
        if (!(await Bun.file(target).exists())) brokenLinks.push(`${documentPath}: ${link}`)
      }
    }
    expect(brokenLinks).toEqual([])
  })

  test("implemented slices are not labelled target direction", async () => {
    const documents = await collectMarkdownFiles("docs")
    documents.push("README.md")
    const stale: string[] = []
    for (const documentPath of documents) {
      const text = await Bun.file(documentPath).text()
      for (const phrase of STALE_STATUS_PHRASES) {
        if (text.includes(phrase)) stale.push(`${documentPath}: ${phrase}`)
      }
    }
    expect(stale).toEqual([])
  })

  test("security privacy and reproducibility claims stay scoped in every product doc", async () => {
    const documents = (await collectMarkdownFiles("docs")).filter(
      (documentPath) => !documentPath.includes("design-decisions"),
    )
    documents.push("README.md")
    const stale: string[] = []
    const normalizedDocuments = new Map<string, string>()
    for (const documentPath of documents) {
      const text = await Bun.file(documentPath).text()
      const normalized = text.split(/\s+/).join(" ")
      normalizedDocuments.set(documentPath, normalized)
      for (const phrase of STALE_SECURITY_AND_REPRODUCIBILITY_CLAIMS) {
        if (normalized.includes(phrase)) stale.push(`${documentPath}: ${phrase}`)
      }
    }
    expect(stale).toEqual([])

    const missing: string[] = []
    for (const requirement of REQUIRED_SCOPED_CLAIMS) {
      const normalized = normalizedDocuments.get(requirement.documentPath) ?? ""
      for (const phrase of requirement.phrases) {
        if (!normalized.includes(phrase)) {
          missing.push(`${requirement.documentPath}: ${phrase}`)
        }
      }
    }
    expect(missing).toEqual([])
  })

  test("pending work stays marked target direction, partial, or pending", async () => {
    const documents = (await collectMarkdownFiles("docs")).filter(
      (documentPath) => !documentPath.includes("design-decisions"),
    )
    documents.push("README.md")
    const normalizedDocuments = new Map<string, string>()
    const stale: string[] = []
    for (const documentPath of documents) {
      const text = await Bun.file(documentPath).text()
      const normalized = text.split(/\s+/).join(" ")
      normalizedDocuments.set(documentPath, normalized)
      for (const phrase of STALE_STATUS_PHRASES) {
        if (normalized.includes(phrase)) stale.push(`${documentPath}: ${phrase}`)
      }
    }
    expect(stale).toEqual([])

    const missing: string[] = []
    for (const requirement of REQUIRED_TARGET_DIRECTION_CLAIMS) {
      const normalized = normalizedDocuments.get(requirement.documentPath) ?? ""
      for (const phrase of requirement.phrases) {
        if (!normalized.includes(phrase)) {
          missing.push(`${requirement.documentPath}: ${phrase}`)
        }
      }
    }
    expect(missing).toEqual([])
  })
})

async function collectMarkdownFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await collectMarkdownFiles(path)))
    if (entry.isFile() && entry.name.endsWith(".md")) files.push(path)
  }
  return files.sort()
}
