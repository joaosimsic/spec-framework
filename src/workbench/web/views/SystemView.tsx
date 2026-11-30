import { useCallback, useEffect, useMemo, useState } from "react"
import { fail, ok } from "../../../core/result"
import {
  getCurrentProject,
  getSystemArchitecture,
  getSystemGraph,
  getSystemImplementation,
  getUnassignedImplementation,
} from "../api"
import {
  Chip,
  DetailSection,
  EmptyPanel,
  FailurePanel,
  LoadingPanel,
  SummaryGrid,
  ViewHeader,
} from "../components/Panels"
import { useApiResource } from "../components/useApiResource"
import type {
  WorkbenchMapping,
  WorkbenchProjectSummary,
  WorkbenchSystemArchitecture,
  WorkbenchSystemEdge,
  WorkbenchSystemGraph,
  WorkbenchSystemNode,
} from "../../types"
import { ForceGraphCanvas } from "./graph/ForceGraphCanvas"
import { ForceGraphLinkSanitizer } from "./graph/force-links"
import type { ForceGraphData } from "./graph/force-types"
import type { WorkbenchViewProps } from "./types"

interface SystemData {
  project: WorkbenchProjectSummary
  architecture: WorkbenchSystemArchitecture
  graph: WorkbenchSystemGraph
  unassigned: WorkbenchSystemNode[]
}

const KIND_ORDER = [
  "system",
  "subsystem",
  "component",
  "interface",
  "data_store",
  "external_system",
  "file",
  "symbol",
]

const MAX_LIST = 24

export function SystemView(_props: WorkbenchViewProps) {
  const load = useCallback(async () => {
    const [project, projectError] = await getCurrentProject()
    if (projectError !== null || project === null) return fail(projectError ?? missing("project"))
    const [architecture, architectureError] = await getSystemArchitecture(project.id)
    if (architectureError !== null || architecture === null) {
      return fail(architectureError ?? missing("analysis"))
    }
    const [graph, graphError] = await getSystemGraph(project.id, 4)
    if (graphError !== null || graph === null) return fail(graphError ?? missing("graph"))
    const [unassigned, unassignedError] = await getUnassignedImplementation(project.id)
    if (unassignedError !== null || unassigned === null) {
      return fail(unassignedError ?? missing("implementation"))
    }

    return ok({ project, architecture, graph, unassigned })
  }, [])
  const system = useApiResource<SystemData>(load)
  const [selected, setSelected] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState("")
  const [showGraph, setShowGraph] = useState(false)
  const [implementation, setImplementation] = useState<{
    nodes: WorkbenchSystemNode[]
    mappings: WorkbenchMapping[]
  }>({ nodes: [], mappings: [] })

  const nodes = system.data?.graph.nodes ?? []
  const edges = system.data?.graph.edges ?? []

  useEffect(() => {
    if (nodes.length === 0 || expanded.size > 0) return
    setExpanded(new Set(nodes.filter((node) => node.kind === "system").map((node) => node.id)))
  }, [nodes, expanded.size])

  useEffect(() => {
    if (selected === null) {
      setImplementation({ nodes: [], mappings: [] })
      return
    }
    let cancelled = false
    void getSystemImplementation(selected).then(([result, error]) => {
      if (cancelled) return
      if (error !== null || result === null) {
        setImplementation({ nodes: [], mappings: [] })
        return
      }
      setImplementation({ nodes: result.nodes, mappings: result.mappings as WorkbenchMapping[] })
    })

    return () => {
      cancelled = true
    }
  }, [selected])

  const childrenByParent = useMemo(() => {
    const values = new Map<string | null, WorkbenchSystemNode[]>()
    for (const node of nodes) {
      const key = node.parent_id
      const list = values.get(key) ?? []
      list.push(node)
      values.set(key, list)
    }
    for (const list of values.values()) list.sort(compareNodes)

    return values
  }, [nodes])

  const rows = useMemo(
    () => flattenRows(childrenByParent, expanded, query),
    [childrenByParent, expanded, query],
  )
  const selectedNode = nodes.find((node) => node.id === selected) ?? null
  const selectedEdges = edges.filter(
    (edge) => edge.sourceId === selected || edge.targetId === selected,
  )
  const universe = useMemo(() => buildUniverse(nodes, edges), [nodes, edges])
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node] as const)), [nodes])

  if (system.loading) return <LoadingPanel label="Loading the derived architecture." />
  if (system.failure !== null)
    return <FailurePanel failure={system.failure} onRetry={() => void system.reload()} />
  if (system.data === null) return <EmptyPanel>No architecture is available.</EmptyPanel>

  const componentCount = nodes.filter((node) => node.kind === "component").length
  const surfaceCount = nodes.filter((node) => node.kind === "interface").length

  return (
    <div className="view">
      <ViewHeader
        eyebrow="System"
        title="Current architecture"
        description="Derived from behavior, interfaces, and data flow. Directories are implementation evidence only."
        actions={
          <button type="button" onClick={() => setShowGraph((value) => !value)}>
            {showGraph ? "Outline view" : "Graph view"}
          </button>
        }
      />
      <SummaryGrid
        items={[
          { label: "components", value: componentCount },
          { label: "surfaces", value: surfaceCount },
          { label: "relations", value: edges.length },
          { label: "unassigned files", value: system.data.unassigned.length, tone: "muted" },
        ]}
      />
      <div className={showGraph ? "console-split console-split-wide" : "console-split"}>
        <section className="panel outline-panel" aria-label="Architecture outline">
          <div className="panel-toolbar">
            <input
              type="search"
              value={query}
              placeholder="Filter by name"
              aria-label="Filter elements"
              onChange={(event) => setQuery(event.target.value)}
            />
            <span className="meta">{rows.length} shown</span>
          </div>
          {showGraph ? (
            <ForceGraphCanvas
              nodes={universe.nodes}
              links={universe.links}
              selected={selected}
              onSelect={setSelected}
              onToggle={() => undefined}
            />
          ) : (
            <ul role="tree" aria-label="Derived architecture" className="tree">
              {rows.map((row) => {
                const hasChildren = (childrenByParent.get(row.node.id) ?? []).length > 0
                const isExpanded = expanded.has(row.node.id)
                return (
                  <li
                    key={row.node.id}
                    role="treeitem"
                    aria-level={row.depth + 1}
                    aria-selected={selected === row.node.id}
                    aria-expanded={hasChildren ? isExpanded : undefined}
                  >
                    <div className="tree-row" style={{ paddingLeft: `${8 + row.depth * 16}px` }}>
                      {hasChildren && query === "" ? (
                        <button
                          type="button"
                          className="tree-toggle"
                          aria-label={`${isExpanded ? "Collapse" : "Expand"} ${row.node.label}`}
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpanded((current) => {
                              const next = new Set(current)
                              if (next.has(row.node.id)) next.delete(row.node.id)
                              else next.add(row.node.id)
                              return next
                            })
                          }
                        >
                          {isExpanded ? "▾" : "▸"}
                        </button>
                      ) : (
                        <span className="tree-toggle tree-toggle-empty" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        className={
                          selected === row.node.id ? "tree-label tree-selected" : "tree-label"
                        }
                        onClick={() => setSelected(row.node.id)}
                      >
                        <span className="tree-kind">{row.node.kind_label}</span>
                        <span className="tree-name">{row.node.label}</span>
                        {row.node.child_count > 0 && (
                          <span className="tree-count">{row.node.child_count}</span>
                        )}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {system.data.unassigned.length > 0 && (
            <details className="outline-footnote">
              <summary>{system.data.unassigned.length} files outside the architecture</summary>
              <ul className="plain-list">
                {system.data.unassigned.slice(0, MAX_LIST).map((node) => (
                  <li key={node.id}>
                    <code>{node.file_path ?? node.label}</code>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <aside className="panel inspector" aria-live="polite" aria-label="Inspector">
          {selectedNode === null ? (
            <p className="empty">Select an element to inspect it.</p>
          ) : (
            <NodeInspector
              node={selectedNode}
              edges={selectedEdges}
              nodeById={nodeById}
              implementation={implementation}
            />
          )}
        </aside>
      </div>
    </div>
  )
}

function NodeInspector({
  node,
  edges,
  nodeById,
  implementation,
}: {
  node: WorkbenchSystemNode
  edges: WorkbenchSystemEdge[]
  nodeById: Map<string, WorkbenchSystemNode>
  implementation: { nodes: WorkbenchSystemNode[]; mappings: WorkbenchMapping[] }
}) {
  const surface = node.public_surface.slice(0, MAX_LIST)
  const relations = edges.filter((edge) => edge.type !== "contains").slice(0, MAX_LIST)

  return (
    <>
      <div className="inspector-head">
        <p className="eyebrow">{node.kind_label}</p>
        <h2>{node.label}</h2>
        {(node.confidence === "ambiguous" || node.confidence === "unknown") && (
          <p className="notice-inline">Its purpose is not clear from the code.</p>
        )}
        {node.label_role === "UNCLASSIFIED" && (
          <p className="notice-inline">What this part does could not be determined.</p>
        )}
      </div>
      {node.summary !== null && <p className="inspector-summary">{node.summary}</p>}

      {node.entry_points.length > 0 && (
        <DetailSection title="Entry points" count={node.entry_points.length}>
          <ul className="chip-list">
            {node.entry_points.slice(0, MAX_LIST).map((value) => (
              <li key={value}>
                <Chip>{value}</Chip>
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      {surface.length > 0 && (
        <DetailSection title="Public surface" count={node.public_surface.length}>
          <ul className="plain-list mono-list">
            {surface.map((value) => (
              <li key={value}>
                <code>{value}</code>
              </li>
            ))}
          </ul>
          {node.public_surface.length > surface.length && (
            <p className="meta">+{node.public_surface.length - surface.length} more</p>
          )}
        </DetailSection>
      )}

      {node.data_access.length > 0 && (
        <DetailSection title="Data access" count={node.data_access.length}>
          <ul className="plain-list">
            {node.data_access.map((value) => (
              <li key={`${value.kind}:${value.channel}:${value.target}`}>
                <span className="tag">{value.kind}</span> {value.channel}{" "}
                <code>{value.target}</code>
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      {relations.length > 0 && (
        <DetailSection title="Relations" count={edges.length}>
          <ul className="plain-list">
            {relations.map((edge) => {
              const otherId = edge.sourceId === node.id ? edge.targetId : edge.sourceId
              const direction = edge.sourceId === node.id ? "→" : "←"
              return (
                <li key={edge.id}>
                  <span className="tag">{edge.label}</span> {direction}{" "}
                  {nodeById.get(otherId)?.label ?? otherId}
                </li>
              )
            })}
          </ul>
        </DetailSection>
      )}

      {node.tests.length > 0 && (
        <DetailSection title="Tests" count={node.tests.length}>
          <ul className="plain-list mono-list">
            {node.tests.slice(0, MAX_LIST).map((value) => (
              <li key={value}>
                <code>{value}</code>
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      {node.unknowns.length > 0 && (
        <DetailSection title="Unknowns" count={node.unknowns.length}>
          <ul className="plain-list">
            {node.unknowns.slice(0, MAX_LIST).map((value) => (
              <li key={value}>{value}</li>
            ))}
          </ul>
        </DetailSection>
      )}

      <DetailSection title="Implementation" count={implementation.nodes.length}>
        {implementation.nodes.length === 0 ? (
          <p className="empty">No mapped files.</p>
        ) : (
          <ul className="plain-list mono-list">
            {implementation.nodes.slice(0, MAX_LIST).map((item) => (
              <li key={item.id}>
                <code>{item.file_path ?? item.label}</code>
              </li>
            ))}
          </ul>
        )}
      </DetailSection>

      {node.hypothesis !== null && (
        <DetailSection title="Hypothesis">
          <p>{node.hypothesis.text}</p>
          <p className="meta">AI-suggested, not verified.</p>
        </DetailSection>
      )}

      <details className="technical-details">
        <summary>Technical details</summary>
        <p className="technical-value">{node.id}</p>
        <p className="technical-value">
          {node.label_role} {node.label_anchor}
        </p>
        <p className="technical-value">{node.provenance}</p>
      </details>
    </>
  )
}

interface Row {
  node: WorkbenchSystemNode
  depth: number
}

function flattenRows(
  childrenByParent: Map<string | null, WorkbenchSystemNode[]>,
  expanded: Set<string>,
  query: string,
): Row[] {
  const normalized = query.trim().toLowerCase()
  if (normalized !== "") {
    return [...childrenByParent.values()]
      .flat()
      .filter((node) => node.label.toLowerCase().includes(normalized))
      .sort(compareNodes)
      .map((node) => ({ node, depth: 0 }))
  }
  const rows: Row[] = []
  const stack: Row[] = [...(childrenByParent.get(null) ?? [])]
    .sort(compareNodes)
    .reverse()
    .map((node) => ({ node, depth: 0 }))
  while (stack.length > 0) {
    const row = stack.pop()
    if (row === undefined) continue
    rows.push(row)
    if (!expanded.has(row.node.id)) continue
    const children = [...(childrenByParent.get(row.node.id) ?? [])].sort(compareNodes).reverse()
    for (const child of children) stack.push({ node: child, depth: row.depth + 1 })
  }

  return rows
}

function compareNodes(left: WorkbenchSystemNode, right: WorkbenchSystemNode): number {
  const kindDifference = KIND_ORDER.indexOf(left.kind) - KIND_ORDER.indexOf(right.kind)

  return kindDifference !== 0 ? kindDifference : left.label.localeCompare(right.label)
}

function buildUniverse(nodes: WorkbenchSystemNode[], edges: WorkbenchSystemEdge[]): ForceGraphData {
  const graphNodes = nodes.map((node) => ({
    ref: node.id,
    label: node.label,
    kind: node.kind,
    kindLabel: node.kind_label,
    parentRef: node.parent_id,
    description: node.summary ?? "",
  }))
  const graphLinks = edges.map((edge) => ({
    ref: edge.id,
    sourceRef: edge.sourceId,
    targetRef: edge.targetId,
    label: edge.label,
    type: edge.type,
  }))

  return {
    nodes: graphNodes,
    links: ForceGraphLinkSanitizer.sanitize(graphNodes, graphLinks),
  }
}

function missing(value: string) {
  return { code: "SYSTEM-NOT-FOUND", message: `${value} unavailable` }
}
