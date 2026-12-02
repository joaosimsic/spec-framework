import { join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { PacketDelta, PacketDeltaSection, PacketDeltaSectionName } from "./types"

export const PACKET_DELTA_SECTIONS = [
  "components",
  "relations",
  "boundaries",
  "flows",
  "findings",
  "unknowns",
  "coverage",
] as const satisfies readonly PacketDeltaSectionName[]

const BOUNDARY_KINDS = new Set(["data_store", "external_system", "interface"])

export class PacketDeltaBuilder {
  static async write(
    previousDirectory: string,
    outputDirectory: string,
  ): Promise<Result<PacketDelta, string>> {
    const delta = await this.build(previousDirectory, outputDirectory)
    if (delta[1] !== null || delta[0] === null) return fail(delta[1] ?? "candidate delta failed")
    const written = await attemptAsync(() =>
      Bun.write(join(outputDirectory, "delta.json"), `${JSON.stringify(delta[0], null, 2)}\n`),
    )
    if (written[1] !== null || written[0] === 0) {
      return fail(written[1] ?? "candidate delta was not written")
    }

    return ok(delta[0])
  }

  static async build(
    previousDirectory: string,
    outputDirectory: string,
  ): Promise<Result<PacketDelta, string>> {
    const [previousArchitecture, previousGraph, previousFlows, previousFindings] =
      await Promise.all([
        readJson(join(previousDirectory, "architecture.json")),
        readJson(join(previousDirectory, "graph-depth-4.json")),
        readJson(join(previousDirectory, "flows.json")),
        readJson(join(previousDirectory, "findings.json")),
      ])
    const [currentArchitecture, currentGraph, currentFlows, currentFindings] = await Promise.all([
      readJson(join(outputDirectory, "architecture.json")),
      readJson(join(outputDirectory, "graph-depth-4.json")),
      readJson(join(outputDirectory, "flows.json")),
      readJson(join(outputDirectory, "findings.json")),
    ])
    if (
      previousArchitecture[1] !== null ||
      previousGraph[1] !== null ||
      previousFlows[1] !== null ||
      previousFindings[1] !== null ||
      currentArchitecture[1] !== null ||
      currentGraph[1] !== null ||
      currentFlows[1] !== null ||
      currentFindings[1] !== null
    ) {
      return fail("candidate delta inputs are unavailable")
    }
    const previousNodes = nodes(previousGraph[0])
    const currentNodes = nodes(currentGraph[0])
    const previousArchitectureData = data(previousArchitecture[0])
    const currentArchitectureData = data(currentArchitecture[0])
    const sections = {
      components: diffMaps(
        nodeMap(previousNodes, () => true),
        nodeMap(currentNodes, () => true),
      ),
      relations: diffMaps(edgeMap(previousGraph[0]), edgeMap(currentGraph[0])),
      boundaries: diffMaps(
        nodeMap(previousNodes, (node) => BOUNDARY_KINDS.has(kind(node))),
        nodeMap(currentNodes, (node) => BOUNDARY_KINDS.has(kind(node))),
      ),
      flows: diffMaps(byId(arrayData(previousFlows[0])), byId(arrayData(currentFlows[0]))),
      findings: diffMaps(byId(arrayData(previousFindings[0])), byId(arrayData(currentFindings[0]))),
      unknowns: diffMaps(
        byId(arrayData(field(previousArchitectureData, "unknowns"))),
        byId(arrayData(field(currentArchitectureData, "unknowns"))),
      ),
      coverage: coverageDiff(
        field(previousArchitectureData, "coverage"),
        field(currentArchitectureData, "coverage"),
      ),
    } satisfies Record<PacketDeltaSectionName, PacketDeltaSection>
    const delta: PacketDelta = {
      version: 2,
      ...sections,
      changed_sections: PACKET_DELTA_SECTIONS.filter(
        (name) =>
          sections[name].added.length > 0 ||
          sections[name].removed.length > 0 ||
          sections[name].changed.length > 0,
      ),
    }

    return ok(delta)
  }

  static async read(packetDirectory: string): Promise<Result<PacketDelta, string>> {
    const [text, readError] = await attemptAsync(() =>
      Bun.file(join(packetDirectory, "delta.json")).text(),
    )
    if (readError !== null || text === null) return fail("candidate delta is unavailable")
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) return fail("candidate delta is invalid")
    const delta = parseDelta(parsed)
    if (delta === null) return fail("candidate delta has an invalid shape")

    return ok(delta)
  }
}

async function readJson(path: string): Promise<Result<unknown, string>> {
  const [text, readError] = await attemptAsync(() => Bun.file(path).text())
  if (readError !== null || text === null) return fail(`packet file is unavailable: ${path}`)
  const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
  if (parseError !== null || parsed === null) return fail(`packet file is invalid: ${path}`)

  return ok(parsed)
}

function data(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return null
  const record = value as Record<string, unknown>

  return record["data"] ?? value
}

function field(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  return (value as Record<string, unknown>)[name]
}

function arrayData(value: unknown): unknown[] {
  const resolved = data(value)
  if (Array.isArray(resolved)) return resolved

  return []
}

function nodes(value: unknown): unknown[] {
  const resolved = data(value)
  if (typeof resolved !== "object" || resolved === null || Array.isArray(resolved)) return []
  const values = (resolved as Record<string, unknown>)["nodes"]

  return Array.isArray(values) ? values : []
}

function kind(value: unknown): string {
  if (typeof value !== "object" || value === null) return ""
  const valueKind = (value as Record<string, unknown>)["kind"]

  return typeof valueKind === "string" ? valueKind : ""
}

function nodeMap(values: unknown[], accept: (value: unknown) => boolean): Map<string, string> {
  const result = new Map<string, string>()
  for (const value of values) {
    if (!accept(value)) continue
    const id = identifier(value)
    if (id !== null) result.set(id, stable(value))
  }

  return result
}

function byId(values: unknown[]): Map<string, string> {
  const result = new Map<string, string>()
  for (const value of values) {
    const id = identifier(value)
    if (id !== null) result.set(id, stable(value))
  }

  return result
}

function edgeMap(value: unknown): Map<string, string> {
  const resolved = data(value)
  if (typeof resolved !== "object" || resolved === null || Array.isArray(resolved)) return new Map()
  const edges = (resolved as Record<string, unknown>)["edges"]
  if (!Array.isArray(edges)) return new Map()
  const result = new Map<string, string>()
  for (const edge of edges) {
    if (typeof edge !== "object" || edge === null) continue
    const record = edge as Record<string, unknown>
    const source = record["sourceId"]
    const target = record["targetId"]
    const type = record["type"]
    if (typeof source !== "string" || typeof target !== "string" || typeof type !== "string") {
      continue
    }
    result.set(`${source}>${type}>${target}`, stable(edge))
  }

  return result
}

function identifier(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return null
  const id = (value as Record<string, unknown>)["id"]

  return typeof id === "string" ? id : null
}

function diffMaps(previous: Map<string, string>, current: Map<string, string>): PacketDeltaSection {
  return {
    added: [...current.keys()].filter((id) => !previous.has(id)).sort(),
    removed: [...previous.keys()].filter((id) => !current.has(id)).sort(),
    changed: [...previous.keys()]
      .filter((id) => current.has(id) && previous.get(id) !== current.get(id))
      .sort(),
  }
}

function coverageDiff(previous: unknown, current: unknown): PacketDeltaSection {
  return stable(previous) === stable(current)
    ? { added: [], removed: [], changed: [] }
    : { added: [], removed: [], changed: ["coverage"] }
}

function stable(value: unknown): string {
  return JSON.stringify(sort(value))
}

function sort(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sort(item))
  if (typeof value !== "object" || value === null) return value

  return Object.fromEntries(
    Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => [key, sort((value as Record<string, unknown>)[key])]),
  )
}

function parseDelta(value: unknown): PacketDelta | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (record["version"] !== 2) return null
  const sections = PACKET_DELTA_SECTIONS.map((name) => parseSection(record[name]))
  if (sections.some((section) => section === null)) return null
  const changed = record["changed_sections"]
  if (
    !Array.isArray(changed) ||
    changed.some((item) => !PACKET_DELTA_SECTIONS.includes(item as PacketDeltaSectionName))
  ) {
    return null
  }
  const parsedSections = Object.fromEntries(
    PACKET_DELTA_SECTIONS.map((name, index) => [name, sections[index]]),
  ) as Record<PacketDeltaSectionName, PacketDeltaSection>
  const computed = PACKET_DELTA_SECTIONS.filter((name) => hasChanges(parsedSections[name]))
  if (
    computed.length !== changed.length ||
    computed.some((name, index) => name !== changed[index])
  ) {
    return null
  }

  return {
    version: 2,
    components: sections[0] as PacketDeltaSection,
    relations: sections[1] as PacketDeltaSection,
    boundaries: sections[2] as PacketDeltaSection,
    flows: sections[3] as PacketDeltaSection,
    findings: sections[4] as PacketDeltaSection,
    unknowns: sections[5] as PacketDeltaSection,
    coverage: sections[6] as PacketDeltaSection,
    changed_sections: changed as PacketDeltaSectionName[],
  }
}

function hasChanges(section: PacketDeltaSection): boolean {
  return section.added.length > 0 || section.removed.length > 0 || section.changed.length > 0
}

function parseSection(value: unknown): PacketDeltaSection | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const added = stringArray(record["added"])
  const removed = stringArray(record["removed"])
  const changed = stringArray(record["changed"])
  if (added === null || removed === null || changed === null) return null

  return { added, removed, changed }
}

function stringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) return null

  return value as string[]
}
