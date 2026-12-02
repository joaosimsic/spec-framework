import { createHash } from "node:crypto"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { BlindPacket, PacketBuildRequest, PacketBuilder, ViewCapture } from "./types"

interface WorkbenchHandle {
  url: string
  close(): void
}

interface WorkbenchServer {
  start(): Promise<Result<WorkbenchHandle, string>>
}

interface WorkbenchModule {
  WorkbenchServer: new (options: {
    target: string
    host: string
    port: number
    assetDirectory: string
    analysisRoots: string[]
    logger: { log(message: string): void }
  }) => WorkbenchServer
}

export class WorkbenchPacketBuilder implements PacketBuilder {
  constructor(
    private readonly assetDirectory: string,
    private readonly capture: ViewCapture,
  ) {}

  async build(request: PacketBuildRequest): Promise<Result<BlindPacket, string>> {
    const [module, importError] = await attemptAsync(async () => {
      const loaded = (await import(
        pathToFileURL(join(request.toolRoot, "src", "workbench", "server.ts")).href
      )) as unknown
      return loaded as WorkbenchModule
    })
    if (importError !== null || module === null) {
      return fail(`workbench module unavailable: ${importError ?? "unknown import failure"}`)
    }
    const server = new module.WorkbenchServer({
      target: request.subjectRoot,
      host: "127.0.0.1",
      port: 0,
      assetDirectory: this.assetDirectory,
      analysisRoots: [request.subjectRoot],
      logger: { log: () => undefined },
    })
    const [handle, startError] = await server.start()
    if (startError !== null || handle === null) return fail(startError ?? "workbench did not start")
    const [packet, packetError] = await attemptAsync(() => this.collect(request, handle.url))
    handle.close()
    if (packetError !== null || packet === null) return fail(packetError ?? "packet failed")

    return ok(packet)
  }

  private async collect(request: PacketBuildRequest, url: string): Promise<BlindPacket> {
    const viewDirectory = join(request.outputDirectory, "view")
    await mkdir(request.outputDirectory, { recursive: true })
    await mkdir(viewDirectory, { recursive: true })
    const files: string[] = []
    const sections: Array<{ name: string; path: string }> = [
      { name: "architecture.json", path: "/api/v1/projects/current/architecture" },
      { name: "graph-depth-2.json", path: "/api/v1/projects/current/graph?depth=2&limit=2000" },
      { name: "graph-depth-4.json", path: "/api/v1/projects/current/graph?depth=4&limit=2000" },
      { name: "findings.json", path: "/api/v1/projects/current/findings" },
      { name: "flows.json", path: "/api/v1/projects/current/flows" },
    ]
    for (const section of sections) {
      const data = await this.get(url, section.path)
      const path = join(request.outputDirectory, section.name)
      await Bun.write(path, `${JSON.stringify(data, null, 2)}\n`)
      files.push(path)
    }
    if (request.previousDirectory !== undefined) {
      const delta = await this.delta(request.previousDirectory, request.outputDirectory)
      if (delta !== null) files.push(delta)
    }
    const [captured, captureError] = await this.capture.capture(url, viewDirectory)
    if (captureError !== null || captured === null) {
      throw new Error(captureError ?? "end-user view capture failed")
    }
    files.push(...captured.files)
    const specPath = join(request.subjectRoot, "spec", "generated", "spec.gen.json")
    const [spec, specError] = await attemptAsync(() => Bun.file(specPath).arrayBuffer())
    if (specError !== null || spec === null) throw new Error("generated spec is unavailable")
    const specHash = createHash("sha256").update(new Uint8Array(spec)).digest("hex")
    const manifestPath = join(request.outputDirectory, "packet.json")
    const manifest = {
      version: 1,
      subject: { name: request.subjectName, commit: request.subjectCommit },
      tool: { commit: request.toolCommit },
      spec_hash: specHash,
      files: files.map((path) => path.slice(request.outputDirectory.length + 1)).sort(),
      endpoints: sections.map((section) => section.path),
    }
    await Bun.write(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    files.push(manifestPath)

    return {
      directory: request.outputDirectory,
      manifestPath,
      files: files.sort(),
      subjectName: request.subjectName,
      subjectCommit: request.subjectCommit,
      toolCommit: request.toolCommit,
      specHash,
    }
  }

  private async delta(previousDirectory: string, outputDirectory: string): Promise<string | null> {
    const [previousGraph, previousFindings, currentGraph, currentFindings] = await Promise.all([
      this.readData(join(previousDirectory, "graph-depth-4.json")),
      this.readData(join(previousDirectory, "findings.json")),
      this.readData(join(outputDirectory, "graph-depth-4.json")),
      this.readData(join(outputDirectory, "findings.json")),
    ])
    if (
      previousGraph === null ||
      previousFindings === null ||
      currentGraph === null ||
      currentFindings === null
    ) {
      return null
    }
    const previousNodes = this.byId(this.nodes(previousGraph))
    const currentNodes = this.byId(this.nodes(currentGraph))
    const previousEdges = this.edges(previousGraph)
    const currentEdges = this.edges(currentGraph)
    const previousFindingsById = this.byId(this.items(previousFindings))
    const currentFindingsById = this.byId(this.items(currentFindings))
    const nodeIds = new Set([...previousNodes.keys(), ...currentNodes.keys()])
    const changedNodes = [...nodeIds]
      .filter((id) => {
        const previous = previousNodes.get(id)
        const current = currentNodes.get(id)
        return (
          previous !== undefined &&
          current !== undefined &&
          JSON.stringify(previous) !== JSON.stringify(current)
        )
      })
      .sort()
    const addedNodes = [...currentNodes.keys()].filter((id) => !previousNodes.has(id)).sort()
    const removedNodes = [...previousNodes.keys()].filter((id) => !currentNodes.has(id)).sort()
    const addedEdges = [...currentEdges].filter((edge) => !previousEdges.has(edge)).sort()
    const removedEdges = [...previousEdges].filter((edge) => !currentEdges.has(edge)).sort()
    const addedFindings = [...currentFindingsById.keys()]
      .filter((id) => !previousFindingsById.has(id))
      .sort()
    const removedFindings = [...previousFindingsById.keys()]
      .filter((id) => !currentFindingsById.has(id))
      .sort()
    const path = join(outputDirectory, "delta.json")
    await Bun.write(
      path,
      `${JSON.stringify(
        {
          version: 1,
          nodes: { added: addedNodes, removed: removedNodes, changed: changedNodes },
          edges: { added: addedEdges, removed: removedEdges },
          findings: { added: addedFindings, removed: removedFindings },
        },
        null,
        2,
      )}\n`,
    )

    return path
  }

  private async readData(path: string): Promise<unknown | null> {
    const [text, error] = await attemptAsync(() => Bun.file(path).text())
    if (error !== null || text === null) return null
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null || typeof parsed !== "object") return null

    return (parsed as Record<string, unknown>)["data"] ?? parsed
  }

  private nodes(value: unknown): unknown[] {
    if (typeof value !== "object" || value === null) return []
    const nodes = (value as Record<string, unknown>)["nodes"]

    return Array.isArray(nodes) ? nodes : []
  }

  private items(value: unknown): unknown[] {
    return Array.isArray(value) ? value : []
  }

  private edges(value: unknown): Set<string> {
    if (typeof value !== "object" || value === null) return new Set()
    const edges = (value as Record<string, unknown>)["edges"]
    if (!Array.isArray(edges)) return new Set()

    return new Set(
      edges
        .map((edge) => {
          if (typeof edge !== "object" || edge === null) return null
          const record = edge as Record<string, unknown>
          const source = record["sourceId"]
          const target = record["targetId"]
          const type = record["type"]
          if (
            typeof source !== "string" ||
            typeof target !== "string" ||
            typeof type !== "string"
          ) {
            return null
          }
          return `${source}>${type}>${target}`
        })
        .filter((value): value is string => value !== null),
    )
  }

  private byId(values: unknown[]): Map<string, unknown> {
    const result = new Map<string, unknown>()
    for (const value of values) {
      if (typeof value !== "object" || value === null) continue
      const id = (value as Record<string, unknown>)["id"]
      if (typeof id === "string") result.set(id, value)
    }

    return result
  }

  private async get(url: string, path: string): Promise<unknown> {
    const response = await fetch(`${url}${path}`)
    if (!response.ok) throw new Error(`workbench ${path} returned ${response.status}`)
    const body = (await response.json()) as unknown
    if (typeof body !== "object" || body === null) throw new Error(`workbench ${path} is empty`)

    return body
  }
}
