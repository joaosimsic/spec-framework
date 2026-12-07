import { useEffect, useMemo, useRef, useState } from "react"
import type { WorkbenchSystemNode } from "../../types"
import { HumanLabel } from "../lib/human-label"
import { MapTreeModel } from "../lib/map-tree"
import type { MapBoundaryModel } from "../map/scene/map-boundary-model"

const VISIBLE_FILE_LIMIT = 8

export function MapNavigator({
  projectName,
  nodes,
  files,
  boundary,
  selectedId,
  onSelect,
  onOpenNode,
  onOpenFile,
}: {
  projectName: string
  nodes: WorkbenchSystemNode[]
  files: WorkbenchSystemNode[]
  boundary: MapBoundaryModel
  selectedId: string | null
  onSelect(id: string): void
  onOpenNode(id: string): void
  onOpenFile(path: string): void
}) {
  const [query, setQuery] = useState("")
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [allFiles, setAllFiles] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setExpanded((current) => (current.size === 0 ? MapTreeModel.defaultExpanded(nodes) : current))
  }, [nodes])

  useEffect(() => {
    if (selectedId === null) return
    const ancestors = MapTreeModel.ancestors(nodes, selectedId)
    setExpanded((current) => new Set([...current, selectedId, ...ancestors]))
  }, [nodes, selectedId])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKeyDown)

    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const architectureNodes = useMemo(
    () =>
      nodes.filter(
        (node) => node.kind === "system" || node.kind === "subsystem" || node.kind === "component",
      ),
    [nodes],
  )
  const rows = useMemo(
    () => MapTreeModel.architectureRows(architectureNodes, expanded, query),
    [architectureNodes, expanded, query],
  )
  const repositoryRows = useMemo(() => MapTreeModel.repositoryRows(files, query), [files, query])
  const interfaces = boundary.interfaces.filter(
    (item) => query === "" || item.label.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const externalPoints = boundary.points.filter(
    (item) => query === "" || item.label.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <aside className="navigator" aria-label="Repository navigator">
      <div className="navigator-header">
        <h2 className="navigator-project">{projectName}</h2>
        <label className="search-field">
          <SearchIcon />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search architecture and files"
            aria-label="Search architecture and files"
            onChange={(event) => setQuery(event.target.value)}
          />
          <kbd>⌘K</kbd>
        </label>
      </div>
      <div className="navigator-scroll">
        <section className="nav-group" aria-labelledby="architecture-heading">
          <h3 id="architecture-heading" className="nav-group-title">
            Architecture
          </h3>
          <ul className="tree-list" role="tree" aria-label="Architecture">
            {rows.map((row) => {
              const hasChildren = row.node.child_count > 0
              const isExpanded = expanded.has(row.node.id)
              const selected = selectedId === row.node.id
              return (
                <li
                  key={row.node.id}
                  role="treeitem"
                  aria-level={row.depth + 1}
                  aria-selected={selected}
                  aria-expanded={hasChildren ? isExpanded : undefined}
                >
                  <div className={selected ? "tree-row tree-row-selected" : "tree-row"}>
                    <button
                      type="button"
                      className="tree-chevron"
                      disabled={!hasChildren || query !== ""}
                      aria-label={`${isExpanded ? "Collapse" : "Expand"} ${row.node.label}`}
                      onClick={() =>
                        setExpanded((current) => {
                          const next = new Set(current)
                          if (next.has(row.node.id)) next.delete(row.node.id)
                          else next.add(row.node.id)
                          return next
                        })
                      }
                    >
                      {hasChildren ? (isExpanded ? "⌄" : "›") : ""}
                    </button>
                    <button
                      type="button"
                      className="tree-row-main"
                      style={{ paddingLeft: `${row.depth * 16}px` }}
                      onClick={() => onSelect(row.node.id)}
                      onDoubleClick={() => onOpenNode(row.node.id)}
                    >
                      <span className={`kind-dot kind-dot-${row.node.kind}`} aria-hidden="true" />
                      <span className="tree-row-label">{HumanLabel.of(row.node.label)}</span>
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
        <section className="nav-group" aria-labelledby="boundary-heading">
          <h3 id="boundary-heading" className="nav-group-title">
            Boundary
          </h3>
          <p className="boundary-group-label">
            Interfaces <span>{interfaces.length}</span>
          </p>
          <ul className="tree-list" role="tree" aria-label="Boundary interfaces">
            {interfaces.map((item) => (
              <li key={item.id} role="treeitem" aria-selected={selectedId === item.portId}>
                <div
                  className={
                    selectedId === item.portId
                      ? "tree-row tree-row-selected boundary-row"
                      : "tree-row boundary-row"
                  }
                >
                  <button
                    type="button"
                    className="tree-row-main"
                    onClick={() => onSelect(item.portId)}
                    onDoubleClick={() => onOpenNode(item.nodeId)}
                  >
                    <span className="kind-dot kind-dot-interface" aria-hidden="true" />
                    <span className="tree-row-label">{item.label}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className="boundary-group-label">
            External points <span>{externalPoints.length}</span>
          </p>
          <ul className="tree-list" role="tree" aria-label="External points">
            {externalPoints.map((item) => (
              <li key={item.id} role="treeitem" aria-selected={selectedId === item.id}>
                <div
                  className={
                    selectedId === item.id
                      ? "tree-row tree-row-selected boundary-row"
                      : "tree-row boundary-row"
                  }
                >
                  <button
                    type="button"
                    className="tree-row-main"
                    onClick={() => onSelect(item.id)}
                    onDoubleClick={() => {
                      if (item.primaryNodeId !== null) onOpenNode(item.primaryNodeId)
                    }}
                  >
                    <span className={`boundary-dot boundary-dot-${item.kind}`} aria-hidden="true" />
                    <span className="tree-row-label">{item.label}</span>
                    <span className="boundary-count">{item.relationCount}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="nav-group" aria-labelledby="repository-heading">
          <h3 id="repository-heading" className="nav-group-title">
            Repository
          </h3>
          <ul className="file-list" aria-label="Repository files">
            {(allFiles || query !== ""
              ? repositoryRows
              : repositoryRows.slice(0, VISIBLE_FILE_LIMIT)
            ).map((file) => (
              <li key={file.id}>
                <button
                  type="button"
                  className="file-row"
                  onClick={() => onOpenFile(file.file_path ?? file.label)}
                >
                  <FileIcon />
                  <span>{file.file_path ?? file.label}</span>
                </button>
              </li>
            ))}
          </ul>
          {repositoryRows.length > VISIBLE_FILE_LIMIT && query === "" ? (
            <button
              type="button"
              className="nav-more"
              onClick={() => setAllFiles((value) => !value)}
            >
              {allFiles
                ? "Show fewer files"
                : `+${repositoryRows.length - VISIBLE_FILE_LIMIT} more files`}
            </button>
          ) : null}
        </section>
      </div>
    </aside>
  )
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9.1 9.1L12 12" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

function FileIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2.5 1.5h4l3 3v6h-7z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M6.5 1.5v3h3" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}
