import { createHash } from "node:crypto"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { PacketDeltaBuilder } from "./packet-delta"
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
      { name: "evidence-labels.json", path: "/api/v1/projects/current/evidence-labels" },
      { name: "boundaries.json", path: "/api/v1/projects/current/boundaries" },
      { name: "lineage.json", path: "/api/v1/projects/current/lineage" },
      { name: "flows.json", path: "/api/v1/projects/current/flows" },
      { name: "implementation.json", path: "/api/v1/projects/current/implementation" },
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
    const [specText, specError] = await attemptAsync(() => Bun.file(specPath).text())
    if (specError !== null || specText === null) throw new Error("generated spec is unavailable")
    const specHash = createHash("sha256").update(specText, "utf8").digest("hex")
    const [specData] = await attemptAsync(
      async () => JSON.parse(specText) as Record<string, unknown>,
    )
    if (specData !== null && Array.isArray(specData["behaviors"])) {
      const behaviorsPath = join(request.outputDirectory, "behaviors.json")
      await Bun.write(
        behaviorsPath,
        `${JSON.stringify({ data: specData["behaviors"] }, null, 2)}\n`,
      )
      files.push(behaviorsPath)
    }
    if (specData !== null && Array.isArray(specData["contracts"])) {
      const definitions = specData["contracts"].filter(
        (contract) =>
          typeof contract === "object" &&
          contract !== null &&
          ["type_definition", "value_definition"].includes(
            String((contract as Record<string, unknown>)["kind"] ?? ""),
          ),
      )
      const typesPath = join(request.outputDirectory, "types.json")
      await Bun.write(typesPath, `${JSON.stringify({ data: definitions }, null, 2)}\n`)
      files.push(typesPath)
    }
    const runtimeSource = join(request.subjectRoot, ".spec", "runtime", "latest", "runtime.json")
    const runtimeFile = Bun.file(runtimeSource)
    if (await runtimeFile.exists()) {
      const runtimePath = join(request.outputDirectory, "runtime.json")
      await Bun.write(runtimePath, await runtimeFile.text())
      files.push(runtimePath)
    }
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
    const delta = await PacketDeltaBuilder.write(previousDirectory, outputDirectory)
    if (delta[1] !== null || delta[0] === null) {
      throw new Error(delta[1] ?? "candidate delta failed")
    }

    return join(outputDirectory, "delta.json")
  }

  private async get(url: string, path: string): Promise<unknown> {
    const response = await fetch(`${url}${path}`)
    if (!response.ok) throw new Error(`workbench ${path} returned ${response.status}`)
    const body = (await response.json()) as unknown
    if (typeof body !== "object" || body === null) throw new Error(`workbench ${path} is empty`)

    return body
  }
}
