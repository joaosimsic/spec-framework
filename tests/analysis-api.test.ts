import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { EvidenceLabelSummaryFactory, type GeneratedSpec } from "../src/spec"
import { WorkbenchServer } from "../src/workbench"

async function createRepository(): Promise<string> {
  const target = await mkdtemp(join(tmpdir(), "analysis-api-"))
  await mkdir(join(target, "src"), { recursive: true })
  await writeFile(
    join(target, "src", "index.ts"),
    "export function value(): number {\n  return 1\n}\n",
  )
  await writeFile(join(target, ".gitignore"), ".spec/\n")
  execFileSync("git", ["init"], { cwd: target, stdio: "ignore" })
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: target })
  execFileSync("git", ["config", "user.name", "Test"], { cwd: target })
  execFileSync("git", ["add", "."], { cwd: target })
  execFileSync("git", ["commit", "-m", "initial"], { cwd: target, stdio: "ignore" })

  return target
}

function headers(origin: string, token: string): Record<string, string> {
  return {
    "content-type": "application/json",
    origin,
    "x-csrf-token": token,
  }
}

describe("analysis API", () => {
  test("registers a project, streams a job, and returns a snapshot", async () => {
    const target = await createRepository()
    const token = "test-token"
    const server = new WorkbenchServer({
      target,
      port: 0,
      token,
      assetDirectory: join(target, "missing"),
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url

    try {
      const register = await fetch(`${origin}/api/v1/projects`, {
        method: "POST",
        headers: headers(origin, token),
        body: JSON.stringify({ name: "sample", repository_path: target }),
      })
      expect(register.status).toBe(201)
      const registered = (await register.json()) as { data: { id: string } }

      const analyze = await fetch(`${origin}/api/v1/projects/${registered.data.id}/analyze`, {
        method: "POST",
        headers: headers(origin, token),
        body: "{}",
      })
      expect(analyze.status).toBe(202)
      const started = (await analyze.json()) as { data: { id: string } }

      const events = await fetch(`${origin}/api/v1/jobs/${started.data.id}/events`)
      const stream = await events.text()
      expect(stream).toContain("event: queued")
      expect(stream).toContain("event: completed")

      const job = await fetch(`${origin}/api/v1/jobs/${started.data.id}`)
      const jobBody = (await job.json()) as { data: { state: string; snapshot_id: string } }
      expect(jobBody.data.state).toBe("succeeded")
      expect(jobBody.data.snapshot_id.startsWith("SNAP-")).toBe(true)

      const history = await fetch(`${origin}/api/v1/projects/${registered.data.id}/analysis`)
      const historyBody = (await history.json()) as {
        data: { snapshots: Array<{ id: string }> }
      }
      expect(historyBody.data.snapshots).toHaveLength(1)
      expect(await Bun.file(join(target, "spec", "generated", "analysis.gen.json")).exists()).toBe(
        true,
      )

      const generated = await fetch(`${origin}/api/v1/projects/${registered.data.id}/spec`)
      expect(generated.status).toBe(200)
      const generatedBody = (await generated.json()) as {
        data: {
          requirements: unknown[]
          behaviors: Array<{ nodes: unknown[] }>
          findings: unknown[]
          unknowns: unknown[]
        }
      }
      expect(generatedBody.data).toHaveProperty("requirements")
      expect(generatedBody.data.behaviors.length).toBeGreaterThan(0)
      expect(generatedBody.data.behaviors[0]?.nodes.length).toBeGreaterThan(0)
      expect(JSON.stringify(generatedBody.data)).not.toContain('"approved"')
      expect(
        (
          generatedBody.data as {
            unknowns: Array<{ confidence: string }>
          }
        ).unknowns.every((unknown) => unknown.confidence === "unknown"),
      ).toBe(true)

      const evidenceLabels = await fetch(
        `${origin}/api/v1/projects/${registered.data.id}/evidence-labels`,
      )
      expect(evidenceLabels.status).toBe(200)
      const evidenceLabelsBody = (await evidenceLabels.json()) as {
        data: ReturnType<typeof EvidenceLabelSummaryFactory.summarize>
      }
      expect(evidenceLabelsBody.data).toEqual(
        EvidenceLabelSummaryFactory.summarize(generatedBody.data as GeneratedSpec),
      )

      const boundariesResponse = await fetch(
        `${origin}/api/v1/projects/${registered.data.id}/boundaries`,
      )
      expect(boundariesResponse.status).toBe(200)
      const boundariesBody = (await boundariesResponse.json()) as {
        data: { endpoints: unknown[]; crossings: unknown[] }
      }
      expect(Array.isArray(boundariesBody.data.endpoints)).toBe(true)
      expect(Array.isArray(boundariesBody.data.crossings)).toBe(true)

      const lineageResponse = await fetch(`${origin}/api/v1/projects/${registered.data.id}/lineage`)
      expect(lineageResponse.status).toBe(200)
      const lineageBody = (await lineageResponse.json()) as {
        data: { nodes: unknown[]; paths: unknown[] }
      }
      expect(Array.isArray(lineageBody.data.nodes)).toBe(true)
      expect(Array.isArray(lineageBody.data.paths)).toBe(true)

      const behaviors = await fetch(`${origin}/api/v1/projects/${registered.data.id}/behaviors`)
      const behaviorsBody = (await behaviors.json()) as {
        data: Array<{ symbol_id: string; nodes: Array<{ anchor: { file: string } }> }>
      }
      expect(behaviorsBody.data.length).toBe(generatedBody.data.behaviors.length)
      expect(behaviorsBody.data[0]?.nodes[0]?.anchor.file.endsWith(".ts")).toBe(true)

      const architecture = await fetch(
        `${origin}/api/v1/projects/${registered.data.id}/architecture`,
      )
      const architectureBody = (await architecture.json()) as {
        data: { root_id: string; summary: { nodes: number } }
      }
      expect(architectureBody.data.summary.nodes).toBeGreaterThan(0)

      const graph = await fetch(`${origin}/api/v1/projects/${registered.data.id}/graph?depth=4`)
      const graphBody = (await graph.json()) as {
        data: {
          nodes: Array<{ id: string; kind: string }>
          edges: Array<{
            type: string
            evidence: Array<{ kind: string; reference: string; file: string; line: number }>
          }>
        }
      }
      expect(graphBody.data.nodes.some((node) => node.kind === "file")).toBe(false)
      expect(graphBody.data.edges.length).toBeGreaterThan(0)
      expect(graphBody.data.edges.every((edge) => Array.isArray(edge.evidence))).toBe(true)
      expect(
        graphBody.data.nodes.some((node) =>
          [
            "system",
            "subsystem",
            "component",
            "interface",
            "data_store",
            "external_system",
          ].includes(node.kind),
        ),
      ).toBe(true)

      const implementation = await fetch(
        `${origin}/api/v1/projects/${registered.data.id}/implementation`,
      )
      const implementationBody = (await implementation.json()) as {
        data: {
          files: Array<{ file_path: string }>
          symbols: unknown[]
          mappings: unknown[]
        }
      }
      expect(implementationBody.data.files.length).toBeGreaterThan(0)
      expect(implementationBody.data.mappings.length).toBeGreaterThan(0)

      const flows = await fetch(`${origin}/api/v1/projects/${registered.data.id}/flows`)
      expect(flows.status).toBe(200)
      const flowsBody = (await flows.json()) as { data: Array<{ entryPointId: string }> }
      expect(Array.isArray(flowsBody.data)).toBe(true)

      const entryPoints = await fetch(
        `${origin}/api/v1/projects/${registered.data.id}/entry-points`,
      )
      expect(entryPoints.status).toBe(200)
      const entryPointsBody = (await entryPoints.json()) as {
        data: Array<{ id: string; kind: string; label: string }>
      }
      expect(Array.isArray(entryPointsBody.data)).toBe(true)

      const sourcePath = implementationBody.data.files[0]?.file_path
      expect(sourcePath).toBeDefined()
      if (sourcePath !== undefined) {
        const source = await fetch(
          `${origin}/api/v1/projects/${registered.data.id}/source?path=${encodeURIComponent(sourcePath)}`,
        )
        expect(source.status).toBe(200)
        const sourceBody = (await source.json()) as {
          data: { path: string; text: string; line_count: number }
        }
        expect(sourceBody.data.path).toBe(sourcePath)
        expect(sourceBody.data.text).toContain("export function value")
        expect(sourceBody.data.line_count).toBeGreaterThan(0)
        const range = await fetch(
          `${origin}/api/v1/projects/${registered.data.id}/source?path=${encodeURIComponent(sourcePath)}&start=1&end=2`,
        )
        expect(range.status).toBe(200)
        const rangeBody = (await range.json()) as {
          data: { text: string; start_line: number; line_count: number }
        }
        expect(rangeBody.data.start_line).toBe(1)
        expect(rangeBody.data.text.split("\n").length).toBeLessThanOrEqual(2)
        expect(rangeBody.data.line_count).toBe(sourceBody.data.line_count)
      }

      const unlistedSource = await fetch(
        `${origin}/api/v1/projects/${registered.data.id}/source?path=${encodeURIComponent("../outside.ts")}`,
      )
      expect(unlistedSource.status).toBe(404)

      const designTarget = await fetch(`${origin}/api/v1/design/target`)
      expect(designTarget.status).toBe(200)
      const designTargetBody = (await designTarget.json()) as {
        data: { elements: unknown[]; relations: unknown[] }
      }
      expect(designTargetBody.data.elements).toEqual([])
      expect(designTargetBody.data.relations).toEqual([])

      const designProposals = await fetch(`${origin}/api/v1/design/proposals`)
      expect(designProposals.status).toBe(200)
      const designProposalsBody = (await designProposals.json()) as { data: unknown[] }
      expect(designProposalsBody.data).toEqual([])

      const designGap = await fetch(`${origin}/api/v1/design/gap`)
      expect(designGap.status).toBe(200)
      const designGapBody = (await designGap.json()) as {
        data: { snapshot_id: string | null; design_ready: boolean; findings: unknown[] }
      }
      expect(designGapBody.data.snapshot_id).not.toBeNull()
      expect(designGapBody.data.design_ready).toBe(false)
      expect(designGapBody.data.findings).toEqual([])

      await mkdir(join(target, "design"), { recursive: true })
      await writeFile(
        join(target, "design", "architecture.json"),
        `${JSON.stringify({ version: 1, name: "sample", elements: [], relations: [] }, null, 2)}\n`,
      )
      await writeFile(
        join(target, "design", "proposals.json"),
        `${JSON.stringify(
          {
            version: 1,
            proposals: [
              {
                id: "PROP-1",
                title: "Add the API component",
                operation: {
                  kind: "add_element",
                  element: {
                    id: "element:api",
                    name: "API",
                    kind: "component",
                    parent_id: null,
                    responsibility: "Serves requests.",
                    notes: "",
                    anchors: ["src/index.ts"],
                  },
                },
                rationale: "The discussion agreed on an API.",
                status: "pending",
                created_at: "2026-11-30T00:00:00Z",
                decided_at: null,
              },
              {
                id: "PROP-2",
                operation: {
                  kind: "remove_element",
                  element_id: "element:api",
                },
                rationale: "The discussion dropped the API component.",
                status: "pending",
                created_at: "2026-11-30T00:00:00Z",
                decided_at: null,
              },
            ],
          },
          null,
          2,
        )}\n`,
      )
      const architectureBeforePreview = await readFile(
        join(target, "design", "architecture.json"),
        "utf8",
      )
      const proposalsBeforePreview = await readFile(
        join(target, "design", "proposals.json"),
        "utf8",
      )
      const preview = await fetch(`${origin}/api/v1/design/proposals/PROP-1/preview`)
      expect(preview.status).toBe(200)
      const previewBody = (await preview.json()) as {
        data: {
          path: string
          proposal: { title: string }
          before: { elements: unknown[] }
          after: { elements: unknown[] }
        }
      }
      expect(previewBody.data.path).toBe("design/architecture.json")
      expect(previewBody.data.proposal.title).toBe("Add the API component")
      expect(previewBody.data.before.elements).toEqual([])
      expect(previewBody.data.after.elements).toHaveLength(1)
      expect(await readFile(join(target, "design", "architecture.json"), "utf8")).toBe(
        architectureBeforePreview,
      )
      expect(await readFile(join(target, "design", "proposals.json"), "utf8")).toBe(
        proposalsBeforePreview,
      )

      const unauthorizedReject = await fetch(`${origin}/api/v1/design/proposals/PROP-2/reject`, {
        method: "POST",
        body: "{}",
      })
      expect(unauthorizedReject.status).toBe(403)
      const originOnlyReject = await fetch(`${origin}/api/v1/design/proposals/PROP-2/reject`, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: "{}",
      })
      expect(originOnlyReject.status).toBe(403)
      const unauthorizedAccept = await fetch(`${origin}/api/v1/design/proposals/PROP-1/accept`, {
        method: "POST",
        body: "{}",
      })
      expect(unauthorizedAccept.status).toBe(403)
      const originOnlyAccept = await fetch(`${origin}/api/v1/design/proposals/PROP-1/accept`, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: "{}",
      })
      expect(originOnlyAccept.status).toBe(403)
      expect(await readFile(join(target, "design", "architecture.json"), "utf8")).toBe(
        architectureBeforePreview,
      )
      expect(await readFile(join(target, "design", "proposals.json"), "utf8")).toBe(
        proposalsBeforePreview,
      )

      const accepted = await fetch(`${origin}/api/v1/design/proposals/PROP-1/accept`, {
        method: "POST",
        headers: headers(origin, token),
        body: "{}",
      })
      expect(accepted.status).toBe(200)
      const acceptedBody = (await accepted.json()) as {
        data: { status: string; decided_at: string | null }
      }
      expect(acceptedBody.data.status).toBe("accepted")
      expect(acceptedBody.data.decided_at).not.toBeNull()
      const architectureAfterAccept = await readFile(
        join(target, "design", "architecture.json"),
        "utf8",
      )
      const designAfterAccept = JSON.parse(architectureAfterAccept) as {
        elements: Array<{ id: string }>
      }
      expect(designAfterAccept.elements.map((element) => element.id)).toEqual(["element:api"])

      const secondAccept = await fetch(`${origin}/api/v1/design/proposals/PROP-1/accept`, {
        method: "POST",
        headers: headers(origin, token),
        body: "{}",
      })
      expect(secondAccept.status).toBe(409)
      expect(await readFile(join(target, "design", "architecture.json"), "utf8")).toBe(
        architectureAfterAccept,
      )

      const rejected = await fetch(`${origin}/api/v1/design/proposals/PROP-2/reject`, {
        method: "POST",
        headers: headers(origin, token),
        body: "{}",
      })
      expect(rejected.status).toBe(200)
      const rejectedBody = (await rejected.json()) as {
        data: { status: string; decided_at: string | null }
      }
      expect(rejectedBody.data.status).toBe("rejected")
      expect(rejectedBody.data.decided_at).not.toBeNull()
      expect(await readFile(join(target, "design", "architecture.json"), "utf8")).toBe(
        architectureAfterAccept,
      )

      const secondReject = await fetch(`${origin}/api/v1/design/proposals/PROP-2/reject`, {
        method: "POST",
        headers: headers(origin, token),
        body: "{}",
      })
      expect(secondReject.status).toBe(409)
      expect(await readFile(join(target, "design", "architecture.json"), "utf8")).toBe(
        architectureAfterAccept,
      )
    } finally {
      handle.close()
    }
  })

  test("rejects a source symlink that escapes the repository", async () => {
    const target = await createRepository()
    const outsideRoot = await mkdtemp(join(tmpdir(), "analysis-api-outside-"))
    const outsideSourcePath = join(outsideRoot, "secret.ts")
    await writeFile(outsideSourcePath, 'export const sentinel = "outside-sentinel"\n')
    const token = "test-token"
    const server = new WorkbenchServer({
      target,
      port: 0,
      token,
      assetDirectory: join(target, "missing"),
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url

    try {
      const register = await fetch(`${origin}/api/v1/projects`, {
        method: "POST",
        headers: headers(origin, token),
        body: JSON.stringify({ name: "sample", repository_path: target }),
      })
      expect(register.status).toBe(201)
      const registered = (await register.json()) as { data: { id: string } }

      const analyze = await fetch(`${origin}/api/v1/projects/${registered.data.id}/analyze`, {
        method: "POST",
        headers: headers(origin, token),
        body: "{}",
      })
      expect(analyze.status).toBe(202)
      const started = (await analyze.json()) as { data: { id: string } }
      const events = await fetch(`${origin}/api/v1/jobs/${started.data.id}/events`)
      expect(await events.text()).toContain("event: completed")

      const sourcePath = "src/index.ts"
      const readable = await fetch(
        `${origin}/api/v1/projects/${registered.data.id}/source?path=${encodeURIComponent(sourcePath)}`,
      )
      expect(readable.status).toBe(200)
      expect(await readable.text()).toContain("export function value")

      await rm(join(target, "src", "index.ts"))
      await symlink(outsideSourcePath, join(target, "src", "index.ts"))

      const escaped = await fetch(
        `${origin}/api/v1/projects/${registered.data.id}/source?path=${encodeURIComponent(sourcePath)}`,
      )
      expect(escaped.status).toBe(404)
      expect(await escaped.text()).not.toContain("outside-sentinel")
    } finally {
      handle.close()
    }
  })

  test("design target, gap, and preview reject an invalid design file", async () => {
    const target = await createRepository()
    const token = "test-token"
    const server = new WorkbenchServer({
      target,
      port: 0,
      token,
      assetDirectory: join(target, "missing"),
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url

    try {
      const register = await fetch(`${origin}/api/v1/projects`, {
        method: "POST",
        headers: headers(origin, token),
        body: JSON.stringify({ name: "sample", repository_path: target }),
      })
      expect(register.status).toBe(201)

      await mkdir(join(target, "design"), { recursive: true })
      const invalidDesign = `${JSON.stringify(
        {
          version: 1,
          name: "sample",
          elements: [
            {
              id: "element:cli",
              name: "CLI",
              kind: "component",
              parent_id: null,
              responsibility: "Runs commands.",
              notes: "",
              anchors: [],
            },
            {
              id: "element:config",
              name: "Config",
              kind: "data_store",
              parent_id: null,
              responsibility: "Keeps settings.",
              notes: "",
              anchors: [],
            },
          ],
          relations: [
            {
              id: "relation:cli-reads-config",
              source_id: "element:cli",
              target_id: "element:config",
              kind: "teleports",
              note: "",
            },
          ],
        },
        null,
        2,
      )}\n`
      await writeFile(join(target, "design", "architecture.json"), invalidDesign)
      const proposalsContents = `${JSON.stringify(
        {
          version: 1,
          proposals: [
            {
              id: "PROP-1",
              operation: { kind: "remove_element", element_id: "element:cli" },
              rationale: "Remove the CLI.",
              status: "pending",
              created_at: "2026-11-30T00:00:00Z",
              decided_at: null,
            },
          ],
        },
        null,
        2,
      )}\n`
      await writeFile(join(target, "design", "proposals.json"), proposalsContents)

      const designTarget = await fetch(`${origin}/api/v1/design/target`)
      expect(designTarget.status).not.toBe(200)
      const designGap = await fetch(`${origin}/api/v1/design/gap`)
      expect(designGap.status).not.toBe(200)
      const preview = await fetch(`${origin}/api/v1/design/proposals/PROP-1/preview`)
      expect(preview.status).not.toBe(200)
      expect(await readFile(join(target, "design", "architecture.json"), "utf8")).toBe(
        invalidDesign,
      )
      expect(await readFile(join(target, "design", "proposals.json"), "utf8")).toBe(
        proposalsContents,
      )
    } finally {
      handle.close()
    }
  })
})
