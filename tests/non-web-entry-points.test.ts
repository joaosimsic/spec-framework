import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { RepositoryScanner } from "../src/analysis/scanner"
import type { IrSnapshot } from "../src/analysis/ir"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import type { EntryPointOptions } from "../src/analysis/adapters/typescript/entry-points"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { RuntimeCaptureStaticMatcher } from "../src/runtime/capture-static-matcher"
import { PipelineModel } from "../src/workbench/web/lib/pipeline-model"

const fixtureRoot = join(import.meta.dir, "fixtures", "repositories", "non-web-basic")

async function analyze(
  options: EntryPointOptions = { include: [], exclude: [] },
): Promise<IrSnapshot> {
  const [scan, scanError] = await new RepositoryScanner().scan(fixtureRoot)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(fixtureRoot, scan.files, {
    entryPoints: options,
  })
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")

  return snapshot
}

describe("non-web entry points", () => {
  test("extracts CLI, library, and event-handler entries without HTTP deterministically", async () => {
    const firstSnapshot = await analyze()
    const secondSnapshot = await analyze()
    expect(JSON.stringify(secondSnapshot)).toBe(JSON.stringify(firstSnapshot))

    const elementIds = new Set(firstSnapshot.elements.map((element) => element.id))
    for (const entryPoint of firstSnapshot.entryPoints) {
      expect(elementIds.has(entryPoint.nodeId)).toBe(true)
      expect(entryPoint.provenance).not.toBe("")
      expect(entryPoint.confidence).toBe("observed")
    }
    expect(firstSnapshot.entryPoints.some((entryPoint) => entryPoint.kind === "http_route")).toBe(
      false,
    )

    const cliEntries = firstSnapshot.entryPoints
      .filter((entryPoint) => entryPoint.kind === "cli")
      .sort((left, right) => left.label.localeCompare(right.label))
    expect(cliEntries.map((entryPoint) => entryPoint.label)).toEqual(["inspect", "process"])
    expect(cliEntries.map((entryPoint) => entryPoint.nodeId)).toEqual([
      "SYM-src/main.ts#inspectCommand",
      "SYM-src/main.ts#processCommand",
    ])
    for (const cliEntry of cliEntries) {
      expect(cliEntry.metadata["bin"]).toBe("bin/cli.ts")
      expect(cliEntry.provenance).toStartWith("typescript:src/main.ts:")
    }

    const libraryEntries = firstSnapshot.entryPoints.filter(
      (entryPoint) => entryPoint.kind === "library_api",
    )
    expect(libraryEntries.map((entryPoint) => entryPoint.label).sort()).toEqual([
      "onOrderCreated",
      "onOrderShipped",
      "processPublicOrder",
      "registerEvents",
    ])
    for (const typeOnlyName of ["PublicConfig", "PublicOrderId", "EventBus", "internalThing"]) {
      expect(libraryEntries.some((entryPoint) => entryPoint.label === typeOnlyName)).toBe(false)
    }

    const eventEntries = firstSnapshot.entryPoints
      .filter((entryPoint) => entryPoint.kind === "event_handler")
      .sort((left, right) => left.label.localeCompare(right.label))
    expect(eventEntries.map((entryPoint) => entryPoint.label)).toEqual([
      "orders.created",
      "orders.shipped",
    ])
    expect(eventEntries[0]).toMatchObject({
      id: "ENTRY-event_handler-src/events.ts#orders.created:onOrderCreated",
      nodeId: "SYM-src/events.ts#onOrderCreated",
      kind: "event_handler",
      label: "orders.created",
      provenance: "typescript:src/events.ts:17",
      confidence: "observed",
      metadata: {
        path: "src/events.ts",
        topic: "orders.created",
        name: "orders.created",
        handler: "onOrderCreated",
      },
    })
    expect(eventEntries[1]?.nodeId).toBe("SYM-src/events.ts#onOrderShipped")
    expect(eventEntries[1]?.metadata["topic"]).toBe("orders.shipped")
    expect(eventEntries[1]?.metadata["handler"]).toBe("onOrderShipped")
  })

  test("reaches file, network, environment, and queue boundaries from non-web entries", async () => {
    const snapshot = await analyze()
    const flows = new FlowAnalyzer().analyze(
      snapshot.elements,
      snapshot.relationships,
      snapshot.entryPoints,
    )
    expect(flows.map((flow) => flow.entryPointId).sort()).toEqual(
      snapshot.entryPoints.map((entryPoint) => entryPoint.id).sort(),
    )

    const registerEntry = snapshot.entryPoints.find(
      (entryPoint) => entryPoint.label === "registerEvents",
    )
    const processingFlows = flows.filter((flow) => flow.entryPointId !== registerEntry?.id)
    expect(processingFlows.length).toBeGreaterThan(0)
    for (const flow of processingFlows) {
      expect(flow.sources.map((access) => access.channel)).toContain("filesystem")
      expect(flow.sources.map((access) => access.channel)).toContain("environment")
      expect(flow.sources.map((access) => access.channel)).toContain("network")
      expect(flow.sinks.map((access) => access.channel)).toContain("filesystem")
      expect(flow.sinks.map((access) => access.channel)).toContain("network")
      expect(flow.sinks.map((access) => access.channel)).toContain("queue")
      expect(flow.sources.some((access) => access.target === "config/orders.json")).toBe(true)
      expect(flow.sources.some((access) => access.target === "API_TOKEN")).toBe(true)
      expect(flow.sinks.some((access) => access.target === "data/output.json")).toBe(true)
      expect(flow.sinks.some((access) => access.target === "orders.processed")).toBe(true)
      expect(flow.unknowns.some((unknown) => unknown.includes("unresolved network"))).toBe(true)
    }
    const registerFlow = flows.find((flow) => flow.entryPointId === registerEntry?.id)
    expect(registerFlow?.sources.map((access) => access.target).sort()).toEqual([
      "orders.created",
      "orders.shipped",
    ])

    const processElement = snapshot.elements.find(
      (element) => element.id === "SYM-src/process.ts#processOrder",
    )
    expect(processElement?.dataAccess).toContainEqual(
      expect.objectContaining({
        kind: "write",
        channel: "network",
        source: "socket.connect",
        target: "localhost:9000",
      }),
    )
    expect(processElement?.dataAccess).toContainEqual(
      expect.objectContaining({ kind: "read", channel: "network", source: "fetch" }),
    )
    expect(processElement?.dataAccess).toContainEqual(
      expect.objectContaining({
        kind: "write",
        channel: "queue",
        source: "bus.publish",
        target: "orders.processed",
      }),
    )

    const { endpoints, crossings } = snapshot.boundaries
    const configurationOutput = endpoints.find(
      (endpoint) => endpoint.target.identity === "config/orders.json",
    )
    expect(configurationOutput).toMatchObject({
      kind: "storage",
      channel: "filesystem",
      roles: ["source"],
      target: { status: "resolved", identity: "config/orders.json", reason: null },
    })
    const writtenOutput = endpoints.find(
      (endpoint) => endpoint.target.identity === "data/output.json",
    )
    expect(writtenOutput).toMatchObject({ kind: "storage", channel: "filesystem" })
    expect(writtenOutput?.roles).toEqual(["sink"])
    const environment = endpoints.find((endpoint) => endpoint.channel === "environment")
    expect(environment).toMatchObject({
      kind: "configuration",
      target: { status: "resolved", identity: "API_TOKEN", reason: null },
    })
    const networkSource = endpoints.find((endpoint) => endpoint.channel === "https")
    expect(networkSource?.target.identity).toBe("https://api.example.test/v1/orders")
    const queueSink = endpoints.find(
      (endpoint) => endpoint.channel === "queue" && endpoint.target.identity === "orders.processed",
    )
    expect(queueSink).toMatchObject({ kind: "stream", roles: ["sink"] })
    const queueSource = endpoints.find(
      (endpoint) => endpoint.channel === "queue" && endpoint.target.identity === "orders.created",
    )
    expect(queueSource?.roles).toEqual(["source"])

    const unresolvedNetwork = endpoints.filter(
      (endpoint) => endpoint.kind === "network" && endpoint.target.status === "unresolved",
    )
    expect(unresolvedNetwork.length).toBeGreaterThanOrEqual(2)
    for (const endpoint of unresolvedNetwork) {
      expect(endpoint.channel).toBe("unknown")
      expect(endpoint.target.identity).toBeNull()
      expect(endpoint.unknowns.length).toBeGreaterThan(0)
    }
    expect(new Set(unresolvedNetwork.map((endpoint) => endpoint.target.reason))).toEqual(
      new Set(["dynamic", "unknown-source"]),
    )
    const processCrossings = crossings.filter(
      (crossing) => crossing.owner.symbolId === "SYM-src/process.ts#processOrder",
    )
    expect(processCrossings.map((crossing) => crossing.role)).toContain("source")
    expect(processCrossings.map((crossing) => crossing.role)).toContain("sink")
    expect(JSON.stringify(snapshot.boundaries)).not.toContain("secret")
    expect(JSON.stringify(snapshot.boundaries)).not.toContain("localhost:9000")

    for (const entryPoint of snapshot.entryPoints) {
      const entryPaths = snapshot.lineage.paths.filter(
        (path) => path.entry_point_id === entryPoint.id,
      )
      expect(entryPaths.length).toBeGreaterThan(0)
    }
    const branchConditions = snapshot.lineage.paths.flatMap((lineagePath) =>
      lineagePath.steps.map((step) => step.branch.condition),
    )
    expect(branchConditions).toContain("configuration.length > 0")
  })

  test("anchors and links auto-detected entries downstream without new plumbing", async () => {
    const snapshot = await analyze()
    const flows = new FlowAnalyzer().analyze(
      snapshot.elements,
      snapshot.relationships,
      snapshot.entryPoints,
    )
    const matcher = new RuntimeCaptureStaticMatcher(snapshot.entryPoints)
    const queueResolution = matcher.resolve({ adapter: "queue", topic: "orders.created" })
    expect(queueResolution.linked).toBe(true)
    if (queueResolution.linked) {
      expect(queueResolution.entry_point.nodeId).toBe("SYM-src/events.ts#onOrderCreated")
      expect(queueResolution.entry_point.kind).toBe("event_handler")
    }
    expect(matcher.resolve({ adapter: "queue", topic: "orders.unknown" })).toEqual({
      linked: false,
      reason: "no static event handler matches topic orders.unknown",
    })
    const createdEntry = snapshot.entryPoints.find(
      (entryPoint) => entryPoint.metadata["topic"] === "orders.created",
    )
    if (createdEntry === undefined) throw new Error("created entry unavailable")
    const duplicateEntry = { ...createdEntry, id: `${createdEntry.id}-duplicate` }
    expect(
      new RuntimeCaptureStaticMatcher([...snapshot.entryPoints, duplicateEntry]).resolve({
        adapter: "queue",
        topic: "orders.created",
      }),
    ).toEqual({
      linked: false,
      reason:
        "multiple static event handlers match topic orders.created: orders.created, orders.created",
    })
    const cliResolution = matcher.resolve({
      adapter: "cli",
      command: "non-web",
      args: ["process"],
    })
    expect(cliResolution.linked).toBe(true)
    if (cliResolution.linked) {
      expect(cliResolution.entry_point.kind).toBe("cli")
      expect(cliResolution.entry_point.label).toBe("process")
    }

    const architecture = await new ConceptualArchitectureBuilder().build({
      projectName: "non-web-basic",
      root: fixtureRoot,
      elements: snapshot.elements,
      relationships: snapshot.relationships,
      entryPoints: snapshot.entryPoints,
      flows,
    })
    const conceptualElements = [
      architecture.architecture.system,
      ...architecture.architecture.subsystems,
      ...architecture.architecture.components,
    ]
    const jobsElements = conceptualElements.filter((element) => element.label_role === "JOBS")
    expect(jobsElements.map((element) => element.label_anchor).sort()).toEqual([
      "orders.created",
      "orders.shipped",
    ])
    for (const jobsElement of jobsElements) {
      expect(
        jobsElement.entry_points.some(
          (entryPointId) =>
            snapshot.entryPoints.find((entryPoint) => entryPoint.id === entryPointId)?.kind ===
            "event_handler",
        ),
      ).toBe(true)
      expect(jobsElement.public_surface).toEqual([jobsElement.label_anchor])
    }

    const workbenchEntries = snapshot.entryPoints.map((entryPoint) => ({
      id: entryPoint.id,
      node_id: entryPoint.nodeId,
      kind: entryPoint.kind,
      label: entryPoint.label,
      provenance: entryPoint.provenance,
      confidence: entryPoint.confidence,
      metadata: entryPoint.metadata,
    }))
    const pipelineItems = PipelineModel.build(
      flows,
      workbenchEntries,
      { files: [], symbols: [], mappings: [] },
      [],
    )
    const pipelineGroups = PipelineModel.grouped(pipelineItems)
    expect(pipelineGroups.map((group) => group.key)).toEqual([
      "cli",
      "library_api",
      "event_handler",
    ])
    expect(pipelineGroups.find((group) => group.key === "event_handler")?.label).toBe(
      "Event handler",
    )
    expect(
      pipelineGroups
        .find((group) => group.key === "event_handler")
        ?.items.map((item) => item.label)
        .sort(),
    ).toEqual(["orders.created", "orders.shipped"])
  })

  test("keeps configured overrides working without duplicating auto-detected entries", async () => {
    const baselineSnapshot = await analyze()
    const duplicatedSnapshot = await analyze({
      include: [
        { kind: "event_handler", path: "src/events.ts", name: "orders.created" },
        { kind: "cli", path: "src/main.ts", name: "process" },
        { kind: "library_api", path: "src/lib.ts" },
      ],
      exclude: [],
    })
    expect(duplicatedSnapshot.entryPoints).toEqual(baselineSnapshot.entryPoints)

    const fallbackSnapshot = await analyze({
      include: [{ kind: "event_handler", path: "src/process.ts", name: "orders.audit" }],
      exclude: [],
    })
    const configuredEntries = fallbackSnapshot.entryPoints.filter(
      (entryPoint) => entryPoint.metadata["name"] === "orders.audit",
    )
    expect(configuredEntries).toHaveLength(1)
    expect(configuredEntries[0]).toMatchObject({
      nodeId: "FILE-src/process.ts",
      kind: "event_handler",
      provenance: "configured:src/process.ts",
      metadata: { path: "src/process.ts", name: "orders.audit" },
    })
    expect(fallbackSnapshot.entryPoints).toHaveLength(baselineSnapshot.entryPoints.length + 1)
  })
})
