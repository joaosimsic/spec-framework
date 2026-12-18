import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SpecPluginService } from "../src/plugin"
import { GeneratedQuery } from "../src/query"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"
import { AnalysisApiRouter } from "../src/workbench/api/v1-router"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "type-definitions-"))
  await mkdir(join(root, "src"), { recursive: true })
  await mkdir(join(root, "schemas"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify({ name: "type-definitions-fixture", private: true }, null, 2)}\n`,
  )
  await writeFile(
    join(root, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ["src/**/*.ts"],
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(root, "src", "types.ts"),
    [
      "export interface ServerInput {",
      "  host: string",
      "  port?: number",
      "}",
      "",
      'export type Mode = "fast" | "slow"',
      "",
      'export enum Level { Low = "low", High = "high" }',
      "",
      "export class ServerShape {",
      "  host: string",
      "  port: number",
      "",
      "  constructor(host: string, port: number) {",
      "    this.host = host",
      "    this.port = port",
      "  }",
      "",
      "  get address(): string {",
      "    return `${this.host}:${this.port}`",
      "  }",
      "",
      "  describe(): string {",
      "    return this.address",
      "  }",
      "}",
      "",
      "export const serverSettings = {",
      '  host: "localhost",',
      "  port: 8080,",
      '  apiKey: "runtime-secret-value",',
      "  tls: { enabled: true },",
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(
    join(root, "schemas", "server.schema.json"),
    `${JSON.stringify(
      {
        $id: "https://example.test/server.schema.json",
        title: "Server",
        type: "object",
        required: ["host"],
        properties: {
          host: { type: "string", default: "localhost" },
          mode: { type: "string", enum: ["fast", "slow"] },
        },
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(join(root, "schemas", "broken.schema.json"), "{ not json\n")

  return root
}

describe("readable type and value definitions on read surfaces", () => {
  test("discovers definitions through generated spec, query, plugin, and workbench", async () => {
    const target = await createRepository()
    execFileSync("git", ["init"], { cwd: target, stdio: "ignore" })
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: target })
    execFileSync("git", ["config", "user.name", "Test"], { cwd: target })
    execFileSync("git", ["add", "."], { cwd: target })
    execFileSync("git", ["commit", "-m", "initial"], { cwd: target, stdio: "ignore" })
    const [runtime, runtimeError] = await AnalysisRuntime.create(target)
    expect(runtimeError).toBeNull()
    if (runtime === null) return
    const project = runtime.currentProject()
    if (project === null) throw new Error("project unavailable")
    const [job] = runtime.jobs.start(project)
    if (job === null) throw new Error("job unavailable")
    for (let attempt = 0; attempt < 200; attempt++) {
      const current = runtime.jobs.get(job.id)
      if (current !== null && ["succeeded", "failed", "cancelled"].includes(current.state)) break
      await Bun.sleep(50)
    }
    expect(runtime.jobs.get(job.id)?.state).toBe("succeeded")
    const spec = runtime.spec(project)
    expect(spec).not.toBeNull()
    if (spec === null) return
    const surfaceOf = (title: string): string =>
      spec.contracts.find((contract) => contract.title === title)?.surface.join("\n") ?? ""
    expect(surfaceOf("Type ServerInput")).toContain("port?: number")
    expect(surfaceOf("Type Mode")).toContain('"fast" | "slow"')
    expect(surfaceOf("Type Level")).toContain('High = "high"')
    expect(surfaceOf("Type ServerShape")).toContain("get address(): string")
    expect(surfaceOf("Type ServerShape")).toContain("describe(): string")
    expect(surfaceOf("Type ServerShape")).not.toContain("return this.address")
    expect(surfaceOf("Value serverSettings")).toContain('host: "localhost"')
    expect(surfaceOf("Value serverSettings")).toContain('apiKey: "[REDACTED]"')
    expect(surfaceOf("Value serverSettings")).not.toContain("runtime-secret-value")
    const schemaContract = spec.contracts.find(
      (contract) => contract.owner === "schemas/server.schema.json",
    )
    expect(schemaContract?.kind).toBe("json_schema")
    expect(schemaContract?.surface).toContain("required: host")
    expect(schemaContract?.surface).toContain('property mode: type string, enum: "fast" | "slow"')
    expect(
      spec.unknowns.some(
        (unknown) => unknown.reason === "unparseable JSON schema for schemas/broken.schema.json",
      ),
    ).toBe(true)

    const plugin = new SpecPluginService(target, { runtime })
    const [pluginView, pluginError] = await plugin.behaviors({ name: "ServerShape" })
    expect(pluginError).toBeNull()
    expect(pluginView?.definitions).toHaveLength(1)
    expect(pluginView?.definitions[0]?.surface.join("\n")).toContain("host: string")
    const [settingsView, settingsError] = await plugin.behaviors({ name: "serverSettings" })
    expect(settingsError).toBeNull()
    expect(settingsView?.definitions[0]?.kind).toBe("value_definition")
    expect(settingsView?.definitions[0]?.surface.join("\n")).not.toContain("runtime-secret-value")

    const router = new AnalysisApiRouter(runtime)
    const typesUrl = new URL(`http://localhost/api/v1/projects/${project.id}/types`)
    const [typesResponse, typesError] = await router.handle(new Request(typesUrl), typesUrl, [
      "api",
      "v1",
      "projects",
      project.id,
      "types",
    ])
    expect(typesError).toBeNull()
    const typesBody = (await typesResponse?.json()) as {
      data: Array<{ kind: string; title: string }>
    }
    expect(typesBody.data.every((item) => item.kind !== "json_schema")).toBe(true)
    expect(typesBody.data.some((item) => item.title === "Type ServerShape")).toBe(true)
    const contractsUrl = new URL(
      `http://localhost/api/v1/projects/${project.id}/contracts?kind=json_schema`,
    )
    const [contractsResponse, contractsError] = await router.handle(
      new Request(contractsUrl),
      contractsUrl,
      ["api", "v1", "projects", project.id, "contracts"],
    )
    expect(contractsError).toBeNull()
    const contractsBody = (await contractsResponse?.json()) as {
      data: Array<{ kind: string; owner: string | null; status: string; surface: string[] }>
    }
    expect(contractsBody.data.length).toBeGreaterThan(0)
    expect(contractsBody.data.every((item) => item.kind === "json_schema")).toBe(true)
    expect(
      contractsBody.data.some(
        (item) => item.owner === "schemas/broken.schema.json" && item.status === "unknown",
      ),
    ).toBe(true)
    expect(
      contractsBody.data
        .find((item) => item.owner === "schemas/server.schema.json")
        ?.surface.join("\n"),
    ).toContain("required: host")
    runtime.close()

    const [typesQuery, typesQueryError] = await new GeneratedQuery(target).run({
      section: "types",
      name: "ServerShape",
      json: true,
    })
    expect(typesQueryError).toBeNull()
    if (typesQuery === null) return
    const queriedTypes = JSON.parse(typesQuery.output) as Array<{
      kind: string
      title: string
      surface: string[]
    }>
    expect(queriedTypes).toHaveLength(1)
    expect(queriedTypes[0]?.kind).toBe("type_definition")
    expect(queriedTypes[0]?.surface.join("\n")).toContain("get address(): string")
    const [contractsQuery, contractsQueryError] = await new GeneratedQuery(target).run({
      section: "contracts",
      name: "server.schema.json",
      json: true,
    })
    expect(contractsQueryError).toBeNull()
    if (contractsQuery === null) return
    const queriedContracts = JSON.parse(contractsQuery.output) as Array<{
      kind: string
      owner: string | null
      surface: string[]
    }>
    expect(
      queriedContracts.some(
        (contract) =>
          contract.kind === "json_schema" &&
          contract.owner === "schemas/server.schema.json" &&
          contract.surface.join("\n").includes("property mode"),
      ),
    ).toBe(true)
  }, 60000)
})
