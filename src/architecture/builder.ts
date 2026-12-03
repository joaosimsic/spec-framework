import {
  IrIdentity,
  type IrElement,
  type IrEntryPoint,
  type IrFlow,
  type IrRelationship,
} from "../analysis/ir"
import {
  GeneratedSpecIdentity,
  type GeneratedConceptualElement,
  type GeneratedConfidence,
  type GeneratedCoverage,
  type GeneratedDataAccess,
  type GeneratedImplementation,
  type GeneratedImplementationFile,
  type GeneratedImplementationSymbol,
  type GeneratedLabelRole,
  type GeneratedMapping,
  type GeneratedRelationship,
} from "../spec"
import { ConceptualLabeler } from "./labeler"
import { PackageNameLookup } from "./packages"
import type { ConceptualArchitecture, ConceptualBuildInput } from "./types"

const SYMBOL_TYPES = new Set([
  "function",
  "method",
  "class",
  "interface",
  "type_alias",
  "property",
  "constant",
  "enum",
])

const TRAVERSAL = new Set(["calls", "imports", "references", "inherits", "implements"])
const MERGE_THRESHOLD = 0.9
const MERGE_DEPTH = 2
const PUBLIC_SURFACE_LIMIT = 24
const SUMMARY_LIST_LIMIT = 6
const SUMMARY_EVIDENCE_LIMIT = 3
const NETWORK_PROTOCOLS = new Set(["http:", "https:", "ws:", "wss:"])
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"])
const TEST_PATH = /(?:^tests?\/|\.test\.|\.spec\.)/
const DATA_CHANNEL_CATEGORIES: Record<string, string> = {
  database: "storage",
  filesystem: "storage",
  environment: "configuration input",
  external: "process spawn",
  network: "network transport",
  queue: "event queue",
  standard_stream: "standard stream",
}

interface AnchorGroup {
  key: string
  keys: string[]
  role: GeneratedLabelRole
  anchor: string
  family: string
  entries: IrEntryPoint[]
  nodeIds: Set<string>
  evidence: string[]
  reached: Map<string, number>
}

interface Owner {
  componentKey: string
  distance: number
  ambiguous: Set<string>
  fallback: boolean
}

interface DataObservation {
  key: string
  channel: string
  kinds: Set<"read" | "write">
  targets: Map<string, Set<"read" | "write">>
  elementIds: Set<string>
  componentKeys: Set<string>
}

type ExternalKind = "runtime" | "package" | "network"

interface ExternalObservation {
  name: string
  kind: ExternalKind
  elementIds: Set<string>
  componentKeys: Set<string>
}

interface SystemSummaryInput {
  components: GeneratedConceptualElement[]
  subsystems: GeneratedConceptualElement[]
  interfaces: GeneratedConceptualElement[]
  dataStores: GeneratedConceptualElement[]
  externalSystems: GeneratedConceptualElement[]
  description: string | null
}

export class ConceptualArchitectureBuilder {
  async build(input: ConceptualBuildInput): Promise<ConceptualArchitecture> {
    const byId = new Map(input.elements.map((element) => [element.id, element]))
    const flowByEntry = new Map(input.flows.map((flow) => [flow.entryPointId, flow]))
    const packages = new PackageNameLookup(input.root)
    const description = await packages.description()
    const entryGroups = await this.groups(input, byId, packages)
    const productionRelationships = input.relationships.filter((relationship) => {
      const source = byId.get(relationship.sourceId)
      return source === undefined || !TEST_PATH.test(source.filePath)
    })
    const adjacency = this.adjacency(productionRelationships, byId)
    for (const group of entryGroups) group.reached = this.reach(group.nodeIds, adjacency, byId)
    const capabilities = this.capabilityGroups(entryGroups, input.elements)
    const groups =
      capabilities.length === 0
        ? entryGroups
        : [...entryGroups.filter((group) => group.role !== "CLI"), ...capabilities]
    if (capabilities.length > 0) {
      for (const group of groups) {
        if (group.role === "API") group.reached = new Map()
      }
    }
    for (const group of capabilities) group.reached = this.reach(group.nodeIds, adjacency, byId)
    const merged = this.merge(groups)
    const implementation = this.implementation(input.elements)
    const implementationIds = new Set([
      ...implementation.files.map((file) => file.id),
      ...implementation.symbols.map((symbol) => symbol.id),
    ])
    const componentIds = new Map(
      merged.map((group) => [group.key, GeneratedSpecIdentity.component(group.keys)]),
    )
    const ownership = this.ownership(merged, implementationIds)
    this.closeOwnership(ownership, implementation)
    const subsystemByFamily = new Map<string, GeneratedConceptualElement>()
    const system = this.system(input.projectName, merged.length)
    const components = merged.map((group) =>
      this.component(
        group,
        componentIds,
        subsystemByFamily,
        system.id,
        byId,
        flowByEntry,
        ownership,
        implementation,
        productionRelationships,
        input.relationships,
      ),
    )
    const subsystems = [...subsystemByFamily.values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    )
    const interfaces = this.interfaces(merged, byId, flowByEntry, componentIds, implementation)
    const data = this.dataObservations(input.elements, componentIds, ownership, interfaces)
    const externals = this.externalObservations(merged, byId, componentIds, ownership)
    const dataStores = this.dataStores(data, system.id)
    const externalSystems = this.externalSystems(externals, system.id)
    system.summary = this.systemSummary({
      components,
      subsystems,
      interfaces,
      dataStores,
      externalSystems,
      description,
    })
    const mappings = this.mappings(merged, componentIds, ownership, byId, data, externals)
    const relationships = this.relationships(
      merged,
      componentIds,
      ownership,
      interfaces,
      data,
      externals,
      productionRelationships,
    )
    const coverage = this.coverage(
      merged,
      componentIds,
      ownership,
      implementation,
      input.entryPoints,
      flowByEntry,
      externalSystems,
    )
    const componentByEntry = this.componentMap(
      merged.flatMap((group) =>
        group.entries.map((entry) => [entry.id, componentIds.get(group.key) ?? ""] as const),
      ),
    )
    const componentByImplementation = this.componentMap(
      [...ownership.entries()].map(([implementationId, owner]) => [
        implementationId,
        componentIds.get(owner.componentKey) ?? "",
      ]),
    )

    return {
      architecture: {
        system,
        subsystems,
        components,
        interfaces,
        data_stores: dataStores,
        external_systems: externalSystems,
        relationships,
        coverage,
      },
      implementation,
      mappings,
      component_by_entry: componentByEntry,
      component_by_implementation: componentByImplementation,
    }
  }

  private async groups(
    input: ConceptualBuildInput,
    byId: Map<string, IrElement>,
    packages: PackageNameLookup,
  ): Promise<AnchorGroup[]> {
    const values = new Map<string, AnchorGroup>()
    for (const entry of [...input.entryPoints].sort((left, right) =>
      left.id.localeCompare(right.id),
    )) {
      const group = await this.group(entry, byId.get(entry.nodeId), packages, input.projectName)
      const existing = values.get(group.key)
      if (existing === undefined) {
        values.set(group.key, group)
        continue
      }
      existing.entries.push(entry)
      existing.nodeIds.add(entry.nodeId)
      existing.evidence = [...new Set([...existing.evidence, entry.id])].sort()
    }

    return [...values.values()].sort((left, right) => left.key.localeCompare(right.key))
  }

  private capabilityGroups(entryGroups: AnchorGroup[], elements: IrElement[]): AnchorGroup[] {
    const entryNodes = new Set(entryGroups.flatMap((group) => [...group.nodeIds]))
    const entriesByElement = new Map<string, AnchorGroup[]>()
    for (const group of entryGroups) {
      for (const id of group.reached.keys()) {
        const values = entriesByElement.get(id) ?? []
        values.push(group)
        entriesByElement.set(id, values)
      }
    }
    const modules = new Map<string, Array<{ element: IrElement; entryGroups: Set<string> }>>()
    for (const element of [...elements].sort((left, right) => left.id.localeCompare(right.id))) {
      if (element.type !== "class" || !element.exported) continue
      if (TEST_PATH.test(element.filePath)) continue
      if (entryNodes.has(element.id)) continue
      if (!this.capabilityClass(element.name)) continue
      const moduleKey = this.capabilityModule(element.filePath)
      if (moduleKey === null) continue
      const achieving = entriesByElement.get(element.id) ?? []
      if (achieving.length === 0) continue
      const values = modules.get(moduleKey) ?? []
      values.push({
        element,
        entryGroups: new Set(achieving.map((group) => group.key)),
      })
      modules.set(moduleKey, values)
    }
    const entryByKey = new Map(entryGroups.map((group) => [group.key, group] as const))
    const values: AnchorGroup[] = []
    for (const [moduleKey, candidates] of [...modules.entries()].sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      const groupKeys = new Set(candidates.flatMap((candidate) => [...candidate.entryGroups]))
      const entries = [
        ...new Set(
          [...groupKeys].flatMap((key) =>
            (entryByKey.get(key)?.entries ?? []).map((entry) => entry),
          ),
        ),
      ].sort((left, right) => left.id.localeCompare(right.id))
      const anchor = this.capabilityModuleName(moduleKey)
      const key = `capability:${moduleKey}`
      const nodeIds = new Set(candidates.map((candidate) => candidate.element.id))
      values.push({
        key,
        keys: [key],
        role: "CAPABILITY",
        anchor,
        family: "CAPABILITY",
        entries,
        nodeIds,
        evidence: [
          ...new Set([...entries.map((entry) => entry.id), ...[...nodeIds].sort()]),
        ].sort(),
        reached: new Map(),
      })
    }

    return values.sort((left, right) => left.key.localeCompare(right.key))
  }

  private capabilityModule(path: string): string | null {
    const parts = path.replaceAll("\\", "/").split("/")
    if (parts[0] === "packages" && parts.length >= 3) return `${parts[0]}/${parts[1]}`
    if (!["src", "lib", "app", "server", "client"].includes(parts[0] ?? "")) return null
    const second = parts[1]
    if (second === undefined || second.includes(".")) return null
    return `${parts[0]}/${second}`
  }

  private capabilityModuleName(moduleKey: string): string {
    const parts = moduleKey.split("/")
    return ConceptualLabeler.anchor(parts.at(-1) ?? moduleKey)
  }

  private capabilityClass(name: string): boolean {
    return [
      "Service",
      "Manager",
      "Factory",
      "Engine",
      "Executor",
      "Analyzer",
      "Scanner",
      "Builder",
      "Controller",
      "Router",
      "Server",
      "Runtime",
      "Repository",
      "Database",
      "Store",
      "Loader",
      "Provider",
      "Validator",
      "Interpreter",
      "Presenter",
      "Assembler",
      "Catalog",
      "Applier",
      "Editor",
      "Doctor",
      "Registry",
      "Policy",
      "State",
      "Reader",
      "Writer",
      "Planner",
      "Guard",
      "Parser",
      "Linker",
      "Redactor",
      "Preparer",
      "Capture",
      "Bus",
      "Order",
    ].some((suffix) => name.endsWith(suffix))
  }

  private async group(
    entry: IrEntryPoint,
    element: IrElement | undefined,
    packages: PackageNameLookup,
    projectName: string,
  ): Promise<AnchorGroup> {
    const base = {
      entries: [entry],
      nodeIds: new Set([entry.nodeId]),
      evidence: [entry.id],
      reached: new Map<string, number>(),
    }
    if (entry.kind === "http_route") {
      const route = entry.metadata["route"] ?? entry.label.split(" ").at(-1) ?? "/"
      const anchor = ConceptualLabeler.routeGroup(route)
      return {
        ...base,
        key: `http:${anchor}`,
        keys: [`http:${anchor}`],
        role: "HTTP",
        anchor,
        family: "HTTP",
      }
    }
    if (entry.kind === "library_api") {
      const packageName =
        entry.metadata["anchor"] ?? (await packages.nameFor(element?.filePath ?? "")) ?? projectName
      return {
        ...base,
        key: `api:${packageName}`,
        keys: [`api:${packageName}`],
        role: "API",
        anchor: packageName,
        family: "API",
      }
    }
    if (entry.kind === "application_main") {
      const packageName =
        entry.metadata["web"] === "true"
          ? entry.metadata["name"]
          : ((await packages.nameFor(element?.filePath ?? "")) ?? projectName)
      return {
        ...base,
        key: `app:${packageName}`,
        keys: [`app:${packageName}`],
        role: "APP",
        anchor: packageName,
        family: "APP",
      }
    }
    if (entry.kind === "event_handler") {
      const anchor = entry.metadata["name"] ?? "event"
      return {
        ...base,
        key: `jobs:${anchor}`,
        keys: [`jobs:${anchor}`],
        role: "JOBS",
        anchor,
        family: "JOBS",
      }
    }
    const name = entry.metadata["name"] ?? (entry.kind === "cli" ? "entry" : entry.kind)
    const role: GeneratedLabelRole = entry.kind === "cli" ? "CLI" : "ENTRY"
    return {
      ...base,
      key: `${role.toLowerCase()}:${name}`,
      keys: [`${role.toLowerCase()}:${name}`],
      role,
      anchor: name,
      family: role,
    }
  }

  private adjacency(
    relationships: IrRelationship[],
    byId: Map<string, IrElement>,
  ): Map<string, string[]> {
    const values = new Map<string, string[]>()
    for (const relationship of relationships) {
      if (!TRAVERSAL.has(relationship.type)) continue
      if (relationship.resolution !== "resolved") continue
      if (!byId.has(relationship.sourceId) || !byId.has(relationship.targetId)) continue
      const targets = values.get(relationship.sourceId) ?? []
      targets.push(relationship.targetId)
      values.set(relationship.sourceId, [...new Set(targets)].sort())
    }

    return values
  }

  private reach(
    anchors: Set<string>,
    adjacency: Map<string, string[]>,
    byId: Map<string, IrElement>,
  ): Map<string, number> {
    const distances = new Map<string, number>()
    const pending = [...anchors].sort().map((id) => ({ id, distance: 0 }))
    for (let index = 0; index < pending.length; index++) {
      const current = pending[index]
      if (current === undefined) continue
      if (!byId.has(current.id)) continue
      const existing = distances.get(current.id)
      if (existing !== undefined && existing <= current.distance) continue
      distances.set(current.id, current.distance)
      const element = byId.get(current.id)
      if (element !== undefined && element.type !== "module") {
        const fileId = IrIdentity.file(element.filePath)
        if (byId.has(fileId)) {
          const fileDistance = distances.get(fileId)
          if (fileDistance === undefined || current.distance < fileDistance) {
            distances.set(fileId, current.distance)
          }
        }
      }
      if (current.distance >= 12) continue
      for (const target of adjacency.get(current.id) ?? []) {
        pending.push({ id: target, distance: current.distance + 1 })
      }
    }

    return distances
  }

  private merge(groups: AnchorGroup[]): AnchorGroup[] {
    const parents = groups.map((_, index) => index)
    const find = (index: number): number => {
      const parent = parents[index] ?? index
      if (parent === index) return index
      const root = find(parent)
      parents[index] = root
      return root
    }
    const union = (left: number, right: number): void => {
      const leftRoot = find(left)
      const rightRoot = find(right)
      if (leftRoot !== rightRoot) parents[rightRoot] = leftRoot
    }
    for (let left = 0; left < groups.length; left++) {
      for (let right = left + 1; right < groups.length; right++) {
        const leftGroup = groups[left]
        const rightGroup = groups[right]
        if (leftGroup === undefined || rightGroup === undefined) continue
        if (leftGroup.family !== rightGroup.family) continue
        if (leftGroup.role === "CLI" || rightGroup.role === "CLI") continue
        if (this.overlap(leftGroup.reached, rightGroup.reached) < MERGE_THRESHOLD) continue
        union(left, right)
      }
    }
    const merged = new Map<number, AnchorGroup[]>()
    for (let index = 0; index < groups.length; index++) {
      const root = find(index)
      const group = groups[index]
      if (group === undefined) continue
      const values = merged.get(root) ?? []
      values.push(group)
      merged.set(root, values)
    }

    return [...merged.values()]
      .map((values) => this.merged(values))
      .sort((left, right) => left.key.localeCompare(right.key))
  }

  private merged(values: AnchorGroup[]): AnchorGroup {
    const sorted = [...values].sort((left, right) => left.key.localeCompare(right.key))
    const primary = [...sorted].sort(
      (left, right) =>
        right.entries.length - left.entries.length || left.key.localeCompare(right.key),
    )[0]
    const keys = sorted.flatMap((group) => group.keys).sort()
    const entries = sorted
      .flatMap((group) => group.entries)
      .sort((left, right) => left.id.localeCompare(right.id))
    const reached = new Map<string, number>()
    for (const group of sorted) {
      for (const [id, distance] of this.reachedEntries(group.reached)) {
        const current = reached.get(id)
        if (current === undefined || distance < current) reached.set(id, distance)
      }
    }

    return {
      key: keys.join("|"),
      keys,
      role: primary?.role ?? "UNCLASSIFIED",
      anchor: primary?.anchor ?? "behavior",
      family: primary?.family ?? "UNCLASSIFIED",
      entries,
      nodeIds: new Set(sorted.flatMap((group) => [...group.nodeIds])),
      evidence: sorted.flatMap((group) => group.evidence).sort(),
      reached,
    }
  }

  private overlap(left: Map<string, number>, right: Map<string, number>): number {
    const leftNear = new Set(
      [...left.entries()].filter(([, distance]) => distance <= MERGE_DEPTH).map(([id]) => id),
    )
    const rightNear = new Set(
      [...right.entries()].filter(([, distance]) => distance <= MERGE_DEPTH).map(([id]) => id),
    )
    if (leftNear.size === 0 || rightNear.size === 0) return 0
    let intersection = 0
    for (const id of leftNear) if (rightNear.has(id)) intersection++
    return intersection / (leftNear.size + rightNear.size - intersection)
  }

  private ownership(groups: AnchorGroup[], implementationIds: Set<string>): Map<string, Owner> {
    const owners = new Map<string, Owner>()
    const ordered = [...groups].sort((left, right) => left.key.localeCompare(right.key))
    for (const group of ordered) {
      for (const [implementationId, distance] of group.reached) {
        if (!implementationIds.has(implementationId)) continue
        const existing = owners.get(implementationId)
        if (existing === undefined) {
          owners.set(implementationId, {
            componentKey: group.key,
            distance,
            ambiguous: new Set(),
            fallback: false,
          })
          continue
        }
        if (distance < existing.distance) {
          owners.set(implementationId, {
            componentKey: group.key,
            distance,
            ambiguous: new Set(),
            fallback: false,
          })
          continue
        }
        if (distance === existing.distance) existing.ambiguous.add(group.key)
      }
    }

    return owners
  }

  private closeOwnership(
    ownership: Map<string, Owner>,
    implementation: GeneratedImplementation,
  ): void {
    const fileOwners = new Map<string, Owner>()
    for (const [implementationId, owner] of this.sortedEntries(ownership)) {
      if (!implementationId.startsWith("FILE-")) continue
      fileOwners.set(implementationId, owner)
    }
    for (const symbol of implementation.symbols) {
      if (ownership.has(symbol.id)) continue
      const fileOwner = fileOwners.get(symbol.file_id)
      if (fileOwner === undefined) continue
      ownership.set(symbol.id, {
        componentKey: fileOwner.componentKey,
        distance: fileOwner.distance + 1,
        ambiguous: new Set(fileOwner.ambiguous),
        fallback: true,
      })
    }
  }

  private implementation(elements: IrElement[]): GeneratedImplementation {
    const modules = new Map(
      elements
        .filter((element) => element.type === "module")
        .map((element) => [element.filePath, element]),
    )
    const files: GeneratedImplementationFile[] = [...modules.values()]
      .map((element) => ({
        id: element.id,
        path: element.filePath,
        language: element.language,
      }))
      .sort((left, right) => left.id.localeCompare(right.id))
    const symbols: GeneratedImplementationSymbol[] = elements
      .filter((element) => SYMBOL_TYPES.has(element.type))
      .map((element) => ({
        id: element.id,
        file_id: IrIdentity.file(element.filePath),
        type: element.type,
        name: element.name,
        qualified_name: element.qualifiedName,
        signature: element.signature,
        start_line: Math.max(1, element.startLine),
        end_line: Math.max(1, element.endLine),
        visibility: element.visibility,
        exported: element.exported,
      }))
      .sort((left, right) => left.id.localeCompare(right.id))

    return { files, symbols }
  }

  private system(projectName: string, componentCount: number): GeneratedConceptualElement {
    const label = ConceptualLabeler.label("SYSTEM", projectName)
    return {
      id: GeneratedSpecIdentity.system(projectName),
      type: "system",
      label: label.label,
      label_role: label.role,
      label_anchor: label.anchor,
      label_evidence: ["spec-framework.json#project.name"],
      parent_id: null,
      summary: `${componentCount} behavior-derived components.`,
      confidence: "observed",
      status: "observed",
      provenance: "spec-framework.json#project.name",
      evidence: ["spec-framework.json#project.name"],
      entry_points: [],
      public_surface: [],
      data_access: [],
      tests: [],
      unknowns: [],
    }
  }

  private component(
    group: AnchorGroup,
    componentIds: Map<string, string>,
    subsystemByFamily: Map<string, GeneratedConceptualElement>,
    systemId: string,
    byId: Map<string, IrElement>,
    flowByEntry: Map<string, IrFlow>,
    ownership: Map<string, Owner>,
    implementation: GeneratedImplementation,
    relationships: IrRelationship[],
    testRelationships: IrRelationship[],
  ): GeneratedConceptualElement {
    const label = ConceptualLabeler.label(group.role, group.anchor)
    const componentId = componentIds.get(group.key) ?? GeneratedSpecIdentity.component(group.keys)
    const subsystem = this.subsystem(group.family, group.keys, subsystemByFamily, systemId)
    const data = this.componentData(group, byId, ownership)
    const external = this.componentExternal(group, byId, ownership)
    const tests = this.tests(group, byId, testRelationships)
    const unknowns = [
      ...new Set(group.entries.flatMap((entry) => flowByEntry.get(entry.id)?.unknowns ?? [])),
    ].sort()
    const anchorIds = group.entries.flatMap((entry) => {
      const element = byId.get(entry.nodeId)
      return element === undefined
        ? [entry.nodeId]
        : [entry.nodeId, IrIdentity.file(element.filePath)]
    })
    const anchorSet = new Set(anchorIds.filter((id) => this.isImplementation(id)))
    const mapped = this.sortedEntries(ownership).filter(
      ([, owner]) => owner.componentKey === group.key,
    )
    const mappedIds = new Set([...mapped.map(([id]) => id), ...anchorSet])
    const files = [...mappedIds].filter((id) => id.startsWith("FILE-")).length
    const symbols = [...mappedIds].filter((id) => id.startsWith("SYM-")).length
    const ambiguous = mapped.some(([, owner]) => owner.ambiguous.size > 0)
    const ambiguousElements = mapped.filter(([, owner]) => owner.ambiguous.size > 0).length
    const confidence = ambiguous
      ? "ambiguous"
      : group.role === "CAPABILITY"
        ? "inferred"
        : group.entries.some((entry) => entry.confidence === "observed")
          ? "observed"
          : "inferred"
    const exposed = [
      ...new Set(
        implementation.symbols
          .filter((symbol) => {
            const owner = ownership.get(symbol.id)
            return (
              owner?.componentKey === group.key &&
              (symbol.exported || symbol.visibility === "public")
            )
          })
          .map((symbol) => symbol.name.trim())
          .filter((name) => name !== "" && name !== "constructor"),
      ),
    ].sort()
    const internalCalls = this.internalCalls(group, relationships, ownership, byId)
    const publicSurface = [
      ...new Set([...group.entries.map((entry) => this.surface(entry, byId)), ...exposed]),
    ]
      .sort()
      .slice(0, PUBLIC_SURFACE_LIMIT)
    const summary = this.componentSummary(
      group,
      data,
      external,
      tests,
      exposed,
      internalCalls,
      files,
      symbols,
      unknowns,
      implementation,
      [...mappedIds].sort(),
      ambiguousElements,
    )

    return {
      id: componentId,
      type: "component",
      label: label.label,
      label_role: label.role,
      label_anchor: label.anchor,
      label_evidence: group.keys,
      parent_id: subsystem.id,
      summary,
      confidence,
      status: confidence,
      provenance: "analysis:behavior-anchor",
      evidence: group.evidence,
      entry_points: group.entries.map((entry) => entry.id).sort(),
      public_surface: publicSurface,
      data_access: data,
      tests,
      unknowns,
    }
  }

  private systemSummary(input: SystemSummaryInput): string {
    const componentLabels = input.components.map((component) => component.label)
    const capabilityLabels = input.components
      .filter((component) => component.label_role === "CAPABILITY")
      .map((component) => component.label)
    const entryLabels = input.components
      .filter((component) => component.label_role !== "CAPABILITY")
      .map((component) => component.label)
    const surfaces = this.consumerSurfaces(input.components, input.interfaces)
    const parts: string[] = []
    if (input.description !== null) {
      parts.push(`Purpose (authored): ${this.sentence(input.description)}`)
    } else {
      const behavior = [...new Set([...capabilityLabels, ...entryLabels])]
      const subject =
        behavior.length > 0
          ? this.summaryList(behavior, SUMMARY_LIST_LIMIT)
          : this.summaryList(
              input.interfaces.map((item) => item.label),
              SUMMARY_LIST_LIMIT,
            )
      const through = surfaces.length === 0 ? "" : ` through ${surfaces.join(", ")}`
      parts.push(`Purpose (derived from observed behavior): provides ${subject}${through}.`)
      parts.push("The authored audience and success criteria are absent.")
    }
    parts.push(
      surfaces.length === 0
        ? "Consumer surfaces: none observed."
        : `Consumer surfaces: ${surfaces.join(", ")}.`,
    )
    if (input.subsystems.length > 0) {
      parts.push(
        `Subsystems (${input.subsystems.length}): ${this.summaryList(
          input.subsystems.map((item) => item.label),
          SUMMARY_LIST_LIMIT,
        )}.`,
      )
    }
    parts.push(`Components (${componentLabels.length}): ${this.summaryList(componentLabels, 8)}.`)
    if (input.dataStores.length > 0) {
      parts.push(
        `Data boundaries: ${this.summaryList(
          input.dataStores.map((item) => item.label),
          8,
        )}.`,
      )
    }
    if (input.externalSystems.length > 0) {
      parts.push(
        `External dependencies (${input.externalSystems.length}): ${this.summaryList(
          input.externalSystems.map((item) => item.label),
          SUMMARY_LIST_LIMIT,
        )}.`,
      )
    }
    parts.push(
      "Confidence: observed means anchored to observed entry evidence; inferred means grouped from call reachability; ambiguous means ownership distances tie between components.",
    )

    return parts.join(" ")
  }

  private consumerSurfaces(
    components: GeneratedConceptualElement[],
    interfaces: GeneratedConceptualElement[],
  ): string[] {
    const roles = new Set([
      ...components.map((component) => component.label_role),
      ...interfaces.map((item) => item.label_role),
    ])
    const values: string[] = []
    if (roles.has("CLI")) values.push("CLI commands")
    if (roles.has("HTTP")) values.push("HTTP routes")
    if (roles.has("APP")) values.push("application entry points")
    if (roles.has("API")) values.push("published package")

    return values
  }

  private summaryList(values: string[], limit: number): string {
    if (values.length === 0) return "none"
    const visible = values.slice(0, limit)
    const more = values.length > visible.length ? ` and ${values.length - visible.length} more` : ""

    return `${visible.join(", ")}${more}`
  }

  private sentence(value: string): string {
    const trimmed = value.trim()

    return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
  }

  private subsystem(
    family: string,
    evidence: string[],
    values: Map<string, GeneratedConceptualElement>,
    systemId: string,
  ): GeneratedConceptualElement {
    const existing = values.get(family)
    if (existing !== undefined) {
      existing.label_evidence = [...new Set([...existing.label_evidence, ...evidence])].sort()
      return existing
    }
    const label = ConceptualLabeler.label("FAMILY", family)
    const element: GeneratedConceptualElement = {
      id: GeneratedSpecIdentity.subsystem(family),
      type: "subsystem",
      label: label.label,
      label_role: label.role,
      label_anchor: label.anchor,
      label_evidence: [...new Set(evidence)].sort(),
      parent_id: systemId,
      summary: ConceptualLabeler.familySummary(family),
      confidence: "inferred",
      status: "inferred",
      provenance: "analysis:behavior-family",
      evidence: [...new Set(evidence)].sort(),
      entry_points: [],
      public_surface: [],
      data_access: [],
      tests: [],
      unknowns: [],
    }
    values.set(family, element)

    return element
  }

  private interfaces(
    groups: AnchorGroup[],
    byId: Map<string, IrElement>,
    flowByEntry: Map<string, IrFlow>,
    componentIds: Map<string, string>,
    implementation: GeneratedImplementation,
  ): GeneratedConceptualElement[] {
    return groups
      .filter((group) => group.role === "API" || group.role === "HTTP")
      .map((group) => {
        const label = ConceptualLabeler.label(group.role, group.anchor)
        const access = new Map<string, GeneratedDataAccess>()
        for (const entry of group.entries) {
          for (const item of this.flowData(flowByEntry.get(entry.id))) {
            access.set(`${item.kind}:${item.channel}:${item.target}`, item)
          }
        }
        const surface = [...new Set(group.entries.map((entry) => this.surface(entry, byId)))].sort()
        const confidence: GeneratedConfidence = group.entries.some(
          (entry) => entry.confidence === "observed",
        )
          ? "observed"
          : "inferred"
        const entryIds = group.entries.flatMap((entry) => {
          const element = byId.get(entry.nodeId)
          return element === undefined
            ? [entry.nodeId]
            : [entry.nodeId, IrIdentity.file(element.filePath)]
        })
        const parts = [
          group.role === "HTTP"
            ? `Registers ${group.entries.length} route${group.entries.length === 1 ? "" : "s"} under ${group.anchor}.`
            : `Publishes the ${ConceptualLabeler.label("API", group.anchor).label} package surface.`,
        ]
        if (surface.length > 0) {
          parts.push(`Observed surface: ${this.summaryList(surface, SUMMARY_LIST_LIMIT)}.`)
        }
        if (access.size > 0) {
          parts.push(`${access.size} data access point${access.size === 1 ? "" : "s"} are mapped.`)
        }
        const evidence = this.evidenceClause(entryIds, implementation)
        if (evidence !== "") parts.push(evidence)
        return {
          id: GeneratedSpecIdentity.interface(group.role.toLowerCase(), group.key),
          type: "interface" as const,
          label: `${label.label} interface`,
          label_role: label.role,
          label_anchor: label.anchor,
          label_evidence: group.keys,
          parent_id: componentIds.get(group.key) ?? null,
          summary: parts.join(" "),
          confidence,
          status: confidence,
          provenance: "analysis:entry-surface",
          evidence: group.evidence,
          entry_points: group.entries.map((entry) => entry.id).sort(),
          public_surface: surface,
          data_access: [...access.values()].sort((left, right) =>
            `${left.kind}:${left.channel}:${left.target}`.localeCompare(
              `${right.kind}:${right.channel}:${right.target}`,
            ),
          ),
          tests: [],
          unknowns: [
            ...new Set(group.entries.flatMap((entry) => flowByEntry.get(entry.id)?.unknowns ?? [])),
          ].sort(),
        }
      })
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private flowData(flow: IrFlow | undefined): GeneratedDataAccess[] {
    if (flow === undefined) return []
    const values = new Map<string, GeneratedDataAccess>()
    for (const access of [...flow.sources, ...flow.sinks]) {
      const kind = flow.sources.includes(access) ? "read" : "write"
      const target = this.accessTarget(access)
      const id = `${kind}:${access.channel}:${target}`
      values.set(id, {
        kind,
        channel: access.channel,
        target,
        evidence: [access.nodeId],
      })
    }

    return [...values.values()].sort((left, right) =>
      `${left.kind}:${left.channel}:${left.target}`.localeCompare(
        `${right.kind}:${right.channel}:${right.target}`,
      ),
    )
  }

  private componentData(
    group: AnchorGroup,
    byId: Map<string, IrElement>,
    ownership: Map<string, Owner>,
  ): GeneratedDataAccess[] {
    const values = new Map<string, GeneratedDataAccess>()
    for (const id of this.ownedIds(ownership, group.key, 1)) {
      const element = byId.get(id)
      if (element === undefined) continue
      for (const access of element.dataAccess) {
        const target = this.accessTarget(access)
        const key = `${access.kind}:${access.channel}:${target}`
        const existing = values.get(key)
        if (existing !== undefined) {
          existing.evidence = [...new Set([...existing.evidence, element.id])].sort()
          continue
        }
        values.set(key, {
          kind: access.kind,
          channel: access.channel,
          target,
          evidence: [element.id],
        })
      }
    }

    return [...values.values()].sort((left, right) =>
      `${left.kind}:${left.channel}:${left.target}`.localeCompare(
        `${right.kind}:${right.channel}:${right.target}`,
      ),
    )
  }

  private componentExternal(
    group: AnchorGroup,
    byId: Map<string, IrElement>,
    ownership: Map<string, Owner>,
  ): string[] {
    const values = new Set<string>()
    for (const id of this.ownedIds(ownership, group.key, 1)) {
      const element = byId.get(id)
      if (element === undefined) continue
      for (const imported of element.imports) {
        if (!imported.external) continue
        const packageName = ConceptualLabeler.externalPackage(imported.specifier)
        if (packageName !== null) values.add(packageName)
      }
    }

    return [...values].sort()
  }

  private internalCalls(
    group: AnchorGroup,
    relationships: IrRelationship[],
    ownership: Map<string, Owner>,
    byId: Map<string, IrElement>,
  ): string[] {
    const names = new Set<string>()
    for (const relationship of relationships) {
      if (relationship.type !== "calls") continue
      if (relationship.resolution !== "resolved") continue
      if (relationship.sourceId === relationship.targetId) continue
      const sourceOwner = ownership.get(relationship.sourceId)
      const targetOwner = ownership.get(relationship.targetId)
      if (sourceOwner?.componentKey !== group.key || targetOwner?.componentKey !== group.key) {
        continue
      }
      const name = (byId.get(relationship.targetId)?.name ?? "").trim()
      if (name !== "") names.add(name)
    }

    return [...names].sort()
  }

  private tests(
    group: AnchorGroup,
    byId: Map<string, IrElement>,
    relationships: IrRelationship[],
  ): string[] {
    const anchors = new Set<string>()
    for (const entry of group.entries) {
      anchors.add(entry.nodeId)
      const element = byId.get(entry.nodeId)
      if (element !== undefined) anchors.add(IrIdentity.file(element.filePath))
    }
    const reachable = this.reverseReach(anchors, relationships)
    const testIds = [...byId.values()]
      .filter((element) => element.type === "module" && TEST_PATH.test(element.filePath))
      .map((element) => element.id)
      .sort((left, right) => this.compare(left, right))
      .filter((id) => reachable.has(id))

    return testIds
      .map((id) => byId.get(id)?.filePath ?? id)
      .sort((left, right) => this.compare(left, right))
  }

  private reverseReach(anchors: Set<string>, relationships: IrRelationship[]): Set<string> {
    const reverse = new Map<string, string[]>()
    for (const relationship of [...relationships].sort((left, right) =>
      left.id.localeCompare(right.id),
    )) {
      if (!TRAVERSAL.has(relationship.type)) continue
      if (relationship.resolution !== "resolved") continue
      const values = reverse.get(relationship.targetId) ?? []
      values.push(relationship.sourceId)
      reverse.set(relationship.targetId, values)
    }
    const reachable = new Set<string>()
    const pending = [...anchors]
      .sort((left, right) => this.compare(left, right))
      .map((id) => ({ id, distance: 0 }))
    for (let index = 0; index < pending.length; index++) {
      const current = pending[index]
      if (current === undefined) continue
      if (reachable.has(current.id)) continue
      reachable.add(current.id)
      if (current.distance >= 12) continue
      for (const id of this.sortedStrings(reverse.get(current.id) ?? [])) {
        if (!reachable.has(id)) pending.push({ id, distance: current.distance + 1 })
      }
    }

    return reachable
  }

  private surface(entry: IrEntryPoint, byId: Map<string, IrElement>): string {
    const element = byId.get(entry.nodeId)
    if (entry.kind === "library_api") return element?.qualifiedName ?? entry.label
    return entry.label
  }

  private accessTarget(access: { source?: string; target?: string }): string {
    if (access.target !== undefined && access.target.trim() !== "") {
      return ConceptualLabeler.anchor(access.target)
    }

    return ConceptualLabeler.dataTarget(access.source ?? "")
  }

  private componentSummary(
    group: AnchorGroup,
    data: GeneratedDataAccess[],
    external: string[],
    tests: string[],
    exposed: string[],
    internalCalls: string[],
    files: number,
    symbols: number,
    unknowns: string[],
    implementation: GeneratedImplementation,
    mappingIds: string[],
    ambiguousElements: number,
  ): string {
    const parts: string[] = []
    const surfaces = [...new Set(group.entries.map((entry) => entry.label))].sort()
    if (group.role === "CAPABILITY") {
      const owns =
        exposed.length > 0
          ? `Owns exported symbols ${this.summaryList(exposed, SUMMARY_LIST_LIMIT)}.`
          : "Owns implementation behavior without exported symbol names."
      const mapped =
        files > 0 || symbols > 0 ? ` ${files} files and ${symbols} symbols are mapped.` : ""
      parts.push(`${owns}${mapped}`)
    } else if (group.role === "API") {
      parts.push(`Publishes ${ConceptualLabeler.label("API", group.anchor).label}.`)
    } else if (surfaces.length > 0) {
      const visible = surfaces.slice(0, 4)
      const more =
        surfaces.length > visible.length ? ` and ${surfaces.length - visible.length} more` : ""
      parts.push(
        group.role === "CLI"
          ? `Runs the ${visible.join(", ")} command${visible.length === 1 ? "" : "s"}${more}.`
          : `Handles ${visible.map((surface) => ConceptualLabeler.label(group.role, surface).label).join(", ")}${more}.`,
      )
    }
    if (group.role !== "CAPABILITY" && exposed.length > 0) {
      const visible = exposed.slice(0, SUMMARY_LIST_LIMIT)
      const more =
        exposed.length > visible.length ? ` and ${exposed.length - visible.length} more` : ""
      parts.push(`Exposes ${visible.join(", ")}${more}.`)
    }
    const reads = [
      ...new Set(data.filter((item) => item.kind === "read").map((item) => item.channel)),
    ]
      .sort()
      .map((channel) => ConceptualLabeler.dataChannel(channel))
    const writes = [
      ...new Set(data.filter((item) => item.kind === "write").map((item) => item.channel)),
    ]
      .sort()
      .map((channel) => ConceptualLabeler.dataChannel(channel))
    if (reads.length > 0) parts.push(`Reads ${reads.join(", ")}.`)
    if (writes.length > 0) parts.push(`Writes ${writes.join(", ")}.`)
    if (internalCalls.length > 0) {
      const visible = internalCalls.slice(0, SUMMARY_LIST_LIMIT)
      const more =
        internalCalls.length > visible.length
          ? ` and ${internalCalls.length - visible.length} more`
          : ""
      parts.push(`Coordinates internal calls: ${visible.join(", ")}${more}.`)
    }
    if (external.length > 0) {
      const visible = external
        .slice(0, 4)
        .map((item) => ConceptualLabeler.label("EXTERNAL", item).label)
      const more =
        external.length > visible.length ? ` and ${external.length - visible.length} more` : ""
      parts.push(`Depends on ${visible.join(", ")}${more}.`)
    }
    if (tests.length > 0)
      parts.push(`Covered by ${tests.length} test module${tests.length === 1 ? "" : "s"}.`)
    if (group.role !== "CAPABILITY" && (files > 0 || symbols > 0)) {
      parts.push(`${files} files and ${symbols} symbols are mapped.`)
    }
    if (ambiguousElements > 0) {
      parts.push(
        `Ambiguous: ${ambiguousElements} mapped element${ambiguousElements === 1 ? "" : "s"} have ownership ties with other components.`,
      )
    }
    if (unknowns.length > 0) parts.push(`${unknowns.length} static unknowns were observed.`)
    const evidence = this.evidenceClause(mappingIds, implementation)
    if (evidence !== "") parts.push(evidence)

    return parts.length === 0 ? "No deterministic behavior was observed." : parts.join(" ")
  }

  private evidenceClause(ids: string[], implementation: GeneratedImplementation): string {
    const files = new Map(implementation.files.map((file) => [file.id, file] as const))
    const symbols = new Map(implementation.symbols.map((symbol) => [symbol.id, symbol] as const))
    const references = new Set<string>()
    for (const id of this.sortedStrings(ids)) {
      const symbol = symbols.get(id)
      if (symbol !== undefined) {
        const file = files.get(symbol.file_id)
        if (file !== undefined) references.add(`${file.path}:${symbol.start_line}`)
        continue
      }
      const file = files.get(id)
      if (file !== undefined) references.add(`${file.path}:1`)
    }
    if (references.size === 0) return ""
    const visible = this.sortedStrings([...references]).slice(0, SUMMARY_EVIDENCE_LIMIT)
    const more =
      references.size > visible.length ? ` and ${references.size - visible.length} more` : ""

    return `Evidence (${ids.length} mapping${ids.length === 1 ? "" : "s"}): ${visible.join(", ")}${more}.`
  }

  private componentMap(entries: ReadonlyArray<readonly [string, string]>): Record<string, string> {
    return Object.fromEntries([...entries].sort(([left], [right]) => this.compare(left, right)))
  }

  private reachedEntries(reached: Map<string, number>): Array<[string, number]> {
    return [...reached.entries()].sort(([left], [right]) => this.compare(left, right))
  }

  private sortedEntries<Value>(values: Map<string, Value>): Array<[string, Value]> {
    return [...values.entries()].sort(([left], [right]) => this.compare(left, right))
  }

  private sortedKeys(values: Map<string, unknown>): string[] {
    return [...values.keys()].sort((left, right) => this.compare(left, right))
  }

  private sortedStrings(values: string[]): string[] {
    return [...values].sort((left, right) => this.compare(left, right))
  }

  private ownedIds(
    ownership: Map<string, Owner>,
    componentKey: string,
    maxDistance = Number.POSITIVE_INFINITY,
  ): string[] {
    return this.sortedEntries(ownership)
      .filter(([, owner]) => owner.componentKey === componentKey && owner.distance <= maxDistance)
      .map(([id]) => id)
  }

  private compare(left: string, right: string): number {
    if (left < right) return -1
    if (left > right) return 1

    return 0
  }

  private dataObservations(
    elements: IrElement[],
    componentIds: Map<string, string>,
    ownership: Map<string, Owner>,
    interfaces: GeneratedConceptualElement[],
  ): DataObservation[] {
    const values = new Map<string, DataObservation>()
    for (const element of this.sortedById(elements)) {
      if (TEST_PATH.test(element.filePath)) continue
      const owner = ownership.get(element.id)
      const componentId = owner === undefined ? "" : (componentIds.get(owner.componentKey) ?? "")
      for (const access of element.dataAccess) {
        this.observeData(values, access, [element.id], componentId)
      }
    }
    for (const item of interfaces) {
      if (item.parent_id === null) continue
      for (const access of item.data_access) {
        this.observeData(values, access, access.evidence, item.parent_id)
      }
    }

    return [...values.values()].sort((left, right) => left.key.localeCompare(right.key))
  }

  private sortedById<Value extends { id: string }>(values: Value[]): Value[] {
    return [...values].sort((left, right) => this.compare(left.id, right.id))
  }

  private observeData(
    values: Map<string, DataObservation>,
    access: { kind: "read" | "write"; channel: string; target?: string; source?: string },
    elementIds: string[],
    componentId: string,
  ): void {
    const target = this.accessTarget(access)
    const existing = values.get(access.channel)
    if (existing !== undefined) {
      existing.kinds.add(access.kind)
      for (const id of elementIds) existing.elementIds.add(id)
      if (componentId !== "") existing.componentKeys.add(componentId)
      const kinds = existing.targets.get(target) ?? new Set<"read" | "write">()
      kinds.add(access.kind)
      existing.targets.set(target, kinds)
      return
    }
    values.set(access.channel, {
      key: access.channel,
      channel: access.channel,
      kinds: new Set([access.kind]),
      targets: new Map([[target, new Set([access.kind])]]),
      elementIds: new Set(elementIds),
      componentKeys: new Set(componentId === "" ? [] : [componentId]),
    })
  }

  private externalObservations(
    groups: AnchorGroup[],
    byId: Map<string, IrElement>,
    componentIds: Map<string, string>,
    ownership: Map<string, Owner>,
  ): ExternalObservation[] {
    const values = new Map<string, ExternalObservation>()
    const add = (
      name: string,
      kind: ExternalKind,
      elementId: string,
      componentId: string,
    ): void => {
      const existing = values.get(name)
      if (existing !== undefined) {
        existing.elementIds.add(elementId)
        existing.componentKeys.add(componentId)
        return
      }
      values.set(name, {
        name,
        kind,
        elementIds: new Set([elementId]),
        componentKeys: new Set([componentId]),
      })
    }
    for (const group of groups) {
      const componentId = componentIds.get(group.key) ?? ""
      for (const id of this.ownedIds(ownership, group.key, 1)) {
        const element = byId.get(id)
        if (element === undefined) continue
        for (const imported of element.imports) {
          if (!imported.external) continue
          const packageName = ConceptualLabeler.externalPackage(imported.specifier)
          if (packageName === null) continue
          const kind: ExternalKind =
            imported.specifier.startsWith("node:") || imported.specifier.startsWith("bun:")
              ? "runtime"
              : "package"
          add(packageName, kind, element.id, componentId)
        }
        for (const access of element.dataAccess) {
          if (access.channel !== "network") continue
          const host = this.networkHost(access.target)
          if (host === null) continue
          add(host, "network", element.id, componentId)
        }
      }
    }

    return [...values.values()].sort((left, right) => left.name.localeCompare(right.name))
  }

  private networkHost(target: string | undefined): string | null {
    if (target === undefined) return null
    let url: URL
    try {
      url = new URL(target)
    } catch {
      return null
    }
    if (!NETWORK_PROTOCOLS.has(url.protocol)) return null
    const host = url.hostname.trim().toLowerCase()
    if (host === "" || LOCAL_HOSTS.has(host) || host.endsWith(".localhost")) return null

    return url.host.toLowerCase()
  }

  private dataStores(values: DataObservation[], systemId: string): GeneratedConceptualElement[] {
    return values.map((value) => {
      const label = ConceptualLabeler.label("DATA", value.channel)
      const category = DATA_CHANNEL_CATEGORIES[value.channel] ?? "data channel"
      const targets = [...value.targets.keys()].sort()
      const accesses = targets.flatMap((target) =>
        [...(value.targets.get(target) ?? [])].sort().map((kind) => ({
          kind,
          channel: value.channel,
          target,
          evidence: [...value.elementIds].sort(),
        })),
      )
      const visible = targets.slice(0, SUMMARY_LIST_LIMIT).map((target) => {
        const kinds = [...(value.targets.get(target) ?? [])].sort().join("/")
        return `${target} (${kinds})`
      })
      const more =
        targets.length > visible.length ? ` and ${targets.length - visible.length} more` : ""
      return {
        id: GeneratedSpecIdentity.dataStore(value.channel, value.channel),
        type: "data_store" as const,
        label: label.label,
        label_role: label.role,
        label_anchor: label.anchor,
        label_evidence: [value.channel],
        parent_id: systemId,
        summary: `${category}: ${accesses.length} observed ${ConceptualLabeler.dataChannel(value.channel)} access points: ${visible.join(", ")}${more}.`,
        confidence: "inferred",
        status: "inferred",
        provenance: "analysis:data-access",
        evidence: [...value.elementIds].sort(),
        entry_points: [],
        public_surface: targets,
        data_access: accesses,
        tests: [],
        unknowns: [],
      }
    })
  }

  private externalSystems(
    values: ExternalObservation[],
    systemId: string,
  ): GeneratedConceptualElement[] {
    return values.map((value) => {
      const label = ConceptualLabeler.label("EXTERNAL", value.name)
      const network = value.kind === "network"
      const summary =
        value.kind === "network"
          ? `Contacted by ${value.elementIds.size} modules as a network host.`
          : value.kind === "runtime"
            ? `Imported by ${value.elementIds.size} modules as a runtime built-in import and dependency, not a service boundary.`
            : `Imported by ${value.elementIds.size} modules as a package import and dependency, not a service boundary.`
      return {
        id: GeneratedSpecIdentity.externalSystem(value.name),
        type: "external_system" as const,
        label: label.label,
        label_role: label.role,
        label_anchor: label.anchor,
        label_evidence: [value.name],
        parent_id: systemId,
        summary,
        confidence: network ? "inferred" : "observed",
        status: network ? "inferred" : "observed",
        provenance: network ? "analysis:external-network" : "analysis:external-import",
        evidence: [...value.elementIds].sort(),
        entry_points: [],
        public_surface: [value.name],
        data_access: [],
        tests: [],
        unknowns: [],
      }
    })
  }

  private isImplementation(id: string): boolean {
    return id.startsWith("FILE-") || id.startsWith("SYM-")
  }

  private mappings(
    groups: AnchorGroup[],
    componentIds: Map<string, string>,
    ownership: Map<string, Owner>,
    byId: Map<string, IrElement>,
    data: DataObservation[],
    externals: ExternalObservation[],
  ): GeneratedMapping[] {
    const values = new Map<string, GeneratedMapping>()
    const add = (mapping: GeneratedMapping): void => {
      values.set(mapping.id, mapping)
    }
    for (const group of groups) {
      const componentId = componentIds.get(group.key) ?? ""
      for (const entry of group.entries) {
        const element = byId.get(entry.nodeId)
        const ids =
          element === undefined ? [entry.nodeId] : [entry.nodeId, IrIdentity.file(element.filePath)]
        for (const implementationId of ids) {
          if (!this.isImplementation(implementationId)) continue
          add({
            id: GeneratedSpecIdentity.mapping(componentId, implementationId),
            conceptual_id: componentId,
            implementation_id: implementationId,
            confidence: entry.confidence,
            evidence: [entry.id],
            provenance: "analysis:entry-surface",
          })
        }
      }
      for (const [implementationId, owner] of this.sortedEntries(ownership)) {
        if (owner.componentKey !== group.key) continue
        const creating = group.entries.find((entry) => entry.nodeId === implementationId)
        const confidence =
          owner.ambiguous.size > 0
            ? "ambiguous"
            : owner.distance === 0
              ? (creating?.confidence ?? "observed")
              : "inferred"
        add({
          id: GeneratedSpecIdentity.mapping(componentId, implementationId),
          conceptual_id: componentId,
          implementation_id: implementationId,
          confidence,
          evidence: group.evidence,
          provenance: owner.fallback ? "analysis:file-closure" : "analysis:behavior-reachability",
        })
      }
    }
    for (const group of groups) {
      if (group.role !== "API" && group.role !== "HTTP") continue
      const interfaceId = GeneratedSpecIdentity.interface(group.role.toLowerCase(), group.key)
      for (const entry of group.entries) {
        const element = byId.get(entry.nodeId)
        if (element === undefined) continue
        add({
          id: GeneratedSpecIdentity.mapping(interfaceId, element.id),
          conceptual_id: interfaceId,
          implementation_id: element.id,
          confidence: entry.confidence,
          evidence: [entry.id],
          provenance: "analysis:entry-surface",
        })
      }
    }
    for (const item of data) {
      const dataId = GeneratedSpecIdentity.dataStore(item.channel, item.channel)
      for (const elementId of [...item.elementIds].sort()) {
        add({
          id: GeneratedSpecIdentity.mapping(dataId, elementId),
          conceptual_id: dataId,
          implementation_id: elementId,
          confidence: "inferred",
          evidence: [item.channel],
          provenance: "analysis:data-access",
        })
      }
    }
    for (const item of externals) {
      const externalId = GeneratedSpecIdentity.externalSystem(item.name)
      const network = item.kind === "network"
      for (const elementId of [...item.elementIds].sort()) {
        add({
          id: GeneratedSpecIdentity.mapping(externalId, elementId),
          conceptual_id: externalId,
          implementation_id: elementId,
          confidence: network ? "inferred" : "observed",
          evidence: [item.name],
          provenance: network ? "analysis:external-network" : "analysis:external-import",
        })
      }
    }

    return [...values.values()].sort((left, right) => left.id.localeCompare(right.id))
  }

  private relationships(
    groups: AnchorGroup[],
    componentIds: Map<string, string>,
    ownership: Map<string, Owner>,
    interfaces: GeneratedConceptualElement[],
    data: DataObservation[],
    externals: ExternalObservation[],
    implementationRelationships: IrRelationship[],
  ): GeneratedRelationship[] {
    const values = new Map<string, GeneratedRelationship>()
    const add = (
      sourceId: string,
      targetId: string,
      type: string,
      confidence: GeneratedRelationship["confidence"],
      provenance: string,
    ): void => {
      if (sourceId === "" || targetId === "") return
      const id = GeneratedSpecIdentity.relationship(sourceId, type, targetId)
      if (values.has(id)) return
      values.set(id, {
        id,
        source_id: sourceId,
        target_id: targetId,
        type,
        resolution: "resolved",
        confidence,
        provenance,
      })
    }
    for (const item of interfaces) {
      if (item.parent_id !== null) {
        add(item.parent_id, item.id, "exposes", item.confidence, "analysis:entry-surface")
      }
    }
    for (const item of data) {
      const targetId = GeneratedSpecIdentity.dataStore(item.channel, item.channel)
      for (const componentId of [...item.componentKeys].sort()) {
        for (const kind of [...item.kinds].sort()) {
          add(
            componentId,
            targetId,
            kind === "read" ? "reads" : "writes",
            "inferred",
            "analysis:data-access",
          )
        }
      }
    }
    for (const item of externals) {
      const targetId = GeneratedSpecIdentity.externalSystem(item.name)
      const network = item.kind === "network"
      for (const componentId of [...item.componentKeys].sort()) {
        add(
          componentId,
          targetId,
          "uses_external",
          network ? "inferred" : "observed",
          network ? "analysis:external-network" : "analysis:external-import",
        )
      }
    }
    const roleByKey = new Map(groups.map((group) => [group.key, group.role]))
    for (const relationship of [...implementationRelationships].sort((left, right) =>
      left.id.localeCompare(right.id),
    )) {
      if (!TRAVERSAL.has(relationship.type)) continue
      if (relationship.resolution !== "resolved") continue
      const sourceOwner = ownership.get(relationship.sourceId)
      const targetOwner = ownership.get(relationship.targetId)
      if (sourceOwner === undefined || targetOwner === undefined) continue
      if (sourceOwner.componentKey === targetOwner.componentKey) continue
      if (
        roleByKey.get(sourceOwner.componentKey) === "CLI" &&
        roleByKey.get(targetOwner.componentKey) === "CLI"
      ) {
        continue
      }
      const sourceId = componentIds.get(sourceOwner.componentKey) ?? ""
      const targetId = componentIds.get(targetOwner.componentKey) ?? ""
      add(
        sourceId,
        targetId,
        relationship.type,
        relationship.confidence,
        "analysis:behavior-coupling",
      )
    }

    return [...values.values()].sort((left, right) => left.id.localeCompare(right.id))
  }

  private coverage(
    groups: AnchorGroup[],
    componentIds: Map<string, string>,
    ownership: Map<string, Owner>,
    implementation: GeneratedImplementation,
    entries: IrEntryPoint[],
    flowByEntry: Map<string, IrFlow>,
    externalSystems: GeneratedConceptualElement[],
  ): GeneratedCoverage {
    const mappedKeys = new Set([...ownership.values()].map((owner) => owner.componentKey))
    const componentValues = groups.map((group) => ({
      key: group.key,
      id: componentIds.get(group.key) ?? "",
    }))
    const mapped = componentValues
      .filter((value) => value.id !== "" && mappedKeys.has(value.key))
      .map((value) => value.id)
      .sort()
    const unmapped = componentValues
      .filter((value) => value.id !== "" && !mappedKeys.has(value.key))
      .map((value) => value.id)
      .sort()
    const ambiguous = [...ownership.entries()]
      .filter(([, owner]) => owner.ambiguous.size > 0)
      .map(([id]) => id)
      .sort()
    const partial = componentValues
      .filter((value) =>
        [...ownership.values()].some(
          (owner) => owner.componentKey === value.key && owner.ambiguous.size > 0,
        ),
      )
      .map((value) => value.id)
      .filter((id) => id !== "")
      .sort()
    const unassigned = implementation.files
      .filter((file) => !TEST_PATH.test(file.path))
      .filter((file) => !ownership.has(file.id))
      .map((file) => file.id)
      .sort()
    const withoutSinks = entries
      .filter((entry) => {
        const flow = flowByEntry.get(entry.id)
        return flow !== undefined && flow.sinks.length === 0
      })
      .map((entry) => entry.id)
      .sort()
    const withoutImplementation = entries
      .filter((entry) => !ownership.has(entry.nodeId))
      .map((entry) => entry.id)
      .sort()

    return {
      mapped: [...new Set(mapped)],
      partial: [...new Set(partial)],
      unmapped: [...new Set(unmapped)],
      unassigned,
      stale: [],
      ambiguous,
      entry_points_without_sinks: withoutSinks,
      behavior_without_implementation: withoutImplementation,
      external_systems: externalSystems.map((element) => element.id).sort(),
    }
  }
}
