import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { WorkbenchServer } from "../src/workbench"

async function createRepository(): Promise<string> {
  const target = await mkdtemp(join(tmpdir(), "workbench-comparison-"))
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

async function analyze(origin: string, token: string, projectId: string): Promise<string> {
  const response = await fetch(`${origin}/api/v1/projects/${projectId}/analyze`, {
    method: "POST",
    headers: headers(origin, token),
    body: "{}",
  })
  expect(response.status).toBe(202)
  const started = (await response.json()) as { data: { id: string } }
  await fetch(`${origin}/api/v1/jobs/${started.data.id}/events`).then((events) => events.text())
  const job = await fetch(`${origin}/api/v1/jobs/${started.data.id}`)
  const body = (await job.json()) as { data: { state: string; snapshot_id: string } }
  expect(body.data.state).toBe("succeeded")
  return body.data.snapshot_id
}

describe("workbench snapshot comparison API", () => {
  test("compares two project snapshots and reports change categories", async () => {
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
        body: JSON.stringify({ name: "comparison", repository_path: target }),
      })
      expect(register.status).toBe(201)
      const project = (await register.json()) as { data: { id: string } }
      const before = await analyze(origin, token, project.data.id)

      await writeFile(
        join(target, "src", "index.ts"),
        'export function value(input: number): number {\n  return input + 1\n}\n\nexport function extra(): string {\n  return "x"\n}\n',
      )
      execFileSync("git", ["add", "."], { cwd: target })
      execFileSync("git", ["commit", "-m", "change"], { cwd: target, stdio: "ignore" })
      const after = await analyze(origin, token, project.data.id)
      expect(after).not.toBe(before)

      const projectCompare = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/compare?from=${before}&to=${after}`,
      )
      expect(projectCompare.status).toBe(200)
      const projectBody = (await projectCompare.json()) as {
        data: {
          from: string
          to: string
          elements: { added: string[]; changed: string[] }
          findings: {
            added: string[]
            resolved: string[]
            changed: string[]
            persisted: string[]
            comparative: unknown[]
          }
          boundaries: { endpoints: unknown; crossings: unknown }
          lineage: { paths: unknown }
        }
      }
      expect(projectBody.data.from).toBe(before)
      expect(projectBody.data.to).toBe(after)
      expect(projectBody.data.elements.changed).toContain("SYM-src/index.ts#value")
      expect(projectBody.data.elements.added).toContain("SYM-src/index.ts#extra")
      expect(Array.isArray(projectBody.data.findings.comparative)).toBe(true)
      expect(projectBody.data.boundaries.endpoints).toBeDefined()
      expect(projectBody.data.lineage.paths).toBeDefined()

      const snapshotCompare = await fetch(`${origin}/api/v1/snapshots/${before}/compare/${after}`)
      expect(snapshotCompare.status).toBe(200)
      const snapshotBody = (await snapshotCompare.json()) as { data: { from: string; to: string } }
      expect(snapshotBody.data.from).toBe(before)
      expect(snapshotBody.data.to).toBe(after)

      const missingQuery = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/compare?from=${before}`,
      )
      expect(missingQuery.status).toBe(400)
      const missingSnapshot = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/compare?from=SNAP-missing&to=${after}`,
      )
      expect(missingSnapshot.status).toBe(404)
      const missingRoute = await fetch(`${origin}/api/v1/snapshots/${before}/compare/`)
      expect(missingRoute.status).toBe(404)
      const unknownRoute = await fetch(`${origin}/api/v1/snapshots/${before}/other/${after}`)
      expect(unknownRoute.status).toBe(404)
    } finally {
      handle.close()
    }
  }, 20000)
})
