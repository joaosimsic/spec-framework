import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { AnalysisRootPolicy } from "../src/projects"
import { WorkbenchServer } from "../src/workbench"
import { WorkbenchStaticAssets } from "../src/workbench/static-assets"

async function createTargetDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "workbench-containment-"))
}

function mutationHeaders(origin: string, token: string): Record<string, string> {
  return {
    "content-type": "application/json",
    origin,
    "x-csrf-token": token,
  }
}

describe("AnalysisRootPolicy", () => {
  test("resolves repositories inside the canonical root and rejects outside paths", async () => {
    const allowedRoot = await mkdtemp(join(tmpdir(), "root-policy-allowed-"))
    const outsideRoot = await mkdtemp(join(tmpdir(), "root-policy-outside-"))
    const insideRepository = join(allowedRoot, "inside-repository")
    const outsideRepository = join(outsideRoot, "outside-repository")
    await mkdir(insideRepository)
    await mkdir(outsideRepository)

    const [policy, policyError] = await AnalysisRootPolicy.create(allowedRoot)
    expect(policyError).toBeNull()
    if (policy === null) return

    const [resolved, resolvedError] = await policy.resolve(insideRepository)
    expect(resolvedError).toBeNull()
    expect(resolved).toBe(await realpath(insideRepository))

    const dottedRepository = join(allowedRoot, "..inside-repository")
    await mkdir(dottedRepository)
    const [dottedResolved, dottedError] = await policy.resolve(dottedRepository)
    expect(dottedError).toBeNull()
    expect(dottedResolved).toBe(await realpath(dottedRepository))

    const [outsideResolved, outsideError] = await policy.resolve(outsideRepository)
    expect(outsideResolved).toBeNull()
    expect(outsideError).toBe("repository path is outside the allowed roots")

    await symlink(outsideRepository, join(allowedRoot, "escape-link"), "dir")
    const [escapeResolved, escapeError] = await policy.resolve(join(allowedRoot, "escape-link"))
    expect(escapeResolved).toBeNull()
    expect(escapeError).toBe("repository path is outside the allowed roots")
  })

  test("honours configured roots instead of the default target root", async () => {
    const allowedRoot = await mkdtemp(join(tmpdir(), "root-policy-configured-"))
    const defaultTarget = await mkdtemp(join(tmpdir(), "root-policy-default-"))
    const insideRepository = join(allowedRoot, "inside-repository")
    await mkdir(insideRepository)

    const [policy, policyError] = await AnalysisRootPolicy.create(defaultTarget, [allowedRoot])
    expect(policyError).toBeNull()
    if (policy === null) return

    const [resolved, resolvedError] = await policy.resolve(insideRepository)
    expect(resolvedError).toBeNull()
    expect(resolved).toBe(await realpath(insideRepository))

    const [defaultResolved, defaultError] = await policy.resolve(defaultTarget)
    expect(defaultResolved).toBeNull()
    expect(defaultError).toBe("repository path is outside the allowed roots")
  })
})

describe("WorkbenchServer binding", () => {
  test("refuses a non-loopback host without allowed origins", async () => {
    const target = await createTargetDirectory()
    const server = new WorkbenchServer({
      target,
      host: "0.0.0.0",
      port: 0,
      token: "test-token",
      assetDirectory: join(target, "missing"),
    })

    const [handle, startError] = await server.start()
    expect(handle).toBeNull()
    expect(startError).toBe("non-local workbench access requires an explicit allowed origin")
    handle?.close()
  })

  test("defaults to the loopback host", async () => {
    const target = await createTargetDirectory()
    const server = new WorkbenchServer({
      target,
      port: 0,
      token: "test-token",
      assetDirectory: join(target, "missing"),
    })

    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return

    try {
      expect(handle.url.startsWith("http://127.0.0.1:")).toBe(true)
    } finally {
      handle.close()
    }
  })

  test("starts non-loopback with an allowed origin and keeps capture launch local-only", async () => {
    const target = await createTargetDirectory()
    const token = "test-token"
    const allowedOrigin = "http://127.0.0.1:5173"
    const server = new WorkbenchServer({
      target,
      host: "0.0.0.0",
      port: 0,
      allowedOrigins: [allowedOrigin],
      token,
      assetDirectory: join(target, "missing"),
    })

    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return

    const fetchOrigin = `http://127.0.0.1:${handle.port}`

    try {
      const captureResponse = await fetch(
        `${fetchOrigin}/api/v1/projects/project-1/capture/sessions`,
      )
      expect(captureResponse.status).toBe(403)
      expect(await captureResponse.text()).toContain(
        "runtime capture launch requires a local workbench",
      )

      const allowedMutation = await fetch(`${fetchOrigin}/api/v1/projects`, {
        method: "POST",
        headers: mutationHeaders(allowedOrigin, token),
        body: JSON.stringify({ name: "sample", repository_path: target }),
      })
      expect(allowedMutation.status).toBe(201)

      const rejectedMutation = await fetch(`${fetchOrigin}/api/v1/projects`, {
        method: "POST",
        headers: mutationHeaders("http://127.0.0.1:9999", token),
        body: JSON.stringify({ name: "sample", repository_path: target }),
      })
      expect(rejectedMutation.status).toBe(403)
    } finally {
      handle.close()
    }
  })
})

describe("WorkbenchStaticAssets", () => {
  test("serves canonical in-root files and rejects traversal and symlink escapes", async () => {
    const assetRoot = await mkdtemp(join(tmpdir(), "static-assets-root-"))
    const outsideRoot = await mkdtemp(join(tmpdir(), "static-assets-outside-"))
    await writeFile(join(assetRoot, "index.html"), "<h1>home</h1>\n")
    await writeFile(join(assetRoot, "application.js"), "export const value = 1\n")
    await writeFile(join(outsideRoot, "secret.txt"), "outside sentinel\n")
    await symlink(join(outsideRoot, "secret.txt"), join(assetRoot, "linked-secret.txt"))
    await symlink(outsideRoot, join(assetRoot, "linked-outside"), "dir")
    await symlink(join(assetRoot, "application.js"), join(assetRoot, "linked-application.js"))

    const assets = new WorkbenchStaticAssets(assetRoot)
    expect(await assets.ready()).toBe(true)

    const [homeResponse, homeError] = await assets.serve(new Request("http://127.0.0.1:4173/"))
    expect(homeError).toBeNull()
    if (homeResponse === null) return
    expect(await homeResponse.text()).toContain("home")

    const [linkedInsideResponse, linkedInsideError] = await assets.serve(
      new Request("http://127.0.0.1:4173/linked-application.js"),
    )
    expect(linkedInsideError).toBeNull()
    if (linkedInsideResponse === null) return
    expect(await linkedInsideResponse.text()).toContain("export const value")

    const [traversalResponse, traversalFailure] = await assets.serve(
      new Request("http://127.0.0.1:4173/%2e%2e%2fsecret.txt"),
    )
    expect(traversalResponse).toBeNull()
    expect(traversalFailure?.status).toBe(403)

    const [linkedFileResponse, linkedFileFailure] = await assets.serve(
      new Request("http://127.0.0.1:4173/linked-secret.txt"),
    )
    expect(linkedFileResponse).toBeNull()
    expect(linkedFileFailure?.status).toBe(403)

    const [linkedDirectoryResponse, linkedDirectoryFailure] = await assets.serve(
      new Request("http://127.0.0.1:4173/linked-outside/secret.txt"),
    )
    expect(linkedDirectoryResponse).toBeNull()
    expect(linkedDirectoryFailure?.status).toBe(403)

    const [missingResponse, missingFailure] = await assets.serve(
      new Request("http://127.0.0.1:4173/missing.txt"),
    )
    expect(missingResponse).toBeNull()
    expect(missingFailure?.status).toBe(404)
  })
})
