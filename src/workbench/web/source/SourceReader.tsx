import { useEffect, useRef } from "react"
import type { WorkbenchSourceFile } from "../../types"
import type { ApiFailure } from "../api"
import { LoadingState } from "../components/States"
import { CodeHighlighter } from "../lib/code-highlighter"

export function SourceReader({
  source,
  failure,
  loading,
  line,
  onRetry,
  onCopy,
}: {
  source: WorkbenchSourceFile | null
  failure: ApiFailure | null
  loading: boolean
  line: number | null
  onRetry(): void
  onCopy(path: string): void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (line === null || scrollRef.current === null) return
    const target = scrollRef.current.querySelector(`[data-code-line="${line}"]`)
    if (target instanceof HTMLElement) target.scrollIntoView({ block: "center" })
  }, [line, source])

  if (loading) return <LoadingState label="Loading source." />
  if (failure !== null) return <SourceFailure failure={failure} onRetry={onRetry} />
  if (source === null) return null

  const lines = source.text.split(/\r?\n/)
  return (
    <div className="source-reader">
      <div className="code-toolbar">
        <FileIcon />
        <code className="code-toolbar-path">{source.path}</code>
        <span className="code-language">{SourceLanguage.label(source.path)}</span>
        <span className="code-line-count">{source.line_count} lines</span>
        <button
          type="button"
          className="icon-button"
          aria-label="Copy path"
          onClick={() => onCopy(source.path)}
        >
          <CopyIcon />
        </button>
      </div>
      <div
        ref={scrollRef}
        className="code-scroll"
        role="region"
        aria-label={`${source.path} source`}
        tabIndex={0}
      >
        <ol className="code-lines">
          {lines.map((text, index) => {
            const number = index + 1
            const tokens = CodeHighlighter.tokenize(text, SourceLanguage.highlight(source))
            return (
              <li
                key={number}
                data-code-line={number}
                className={line === number ? "code-line code-line-focused" : "code-line"}
              >
                <span className="code-line-number" aria-hidden="true">
                  {number}
                </span>
                <code>
                  {tokens.map((token, tokenIndex) => (
                    <span key={tokenIndex} className={`token-${token.kind}`}>
                      {token.text}
                    </span>
                  ))}
                </code>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}

function SourceFailure({ failure, onRetry }: { failure: ApiFailure; onRetry(): void }) {
  return (
    <div className="source-failure" role="alert">
      <span className="state-label">Error</span>
      <h2>This file could not be read.</h2>
      <p>
        The path is no longer part of the latest snapshot, or the workspace changed after analysis.
      </p>
      <p className="source-failure-detail">{failure.message}</p>
      <button type="button" className="button button-secondary" onClick={onRetry}>
        Retry
      </button>
    </div>
  )
}

class SourceLanguage {
  static highlight(source: WorkbenchSourceFile): string {
    return source.path.endsWith(".json") ? "json" : source.language
  }

  static label(path: string): string {
    if (path.endsWith(".tsx")) return "TSX"
    if (path.endsWith(".ts")) return "TS"
    if (path.endsWith(".jsx")) return "JSX"
    if (path.endsWith(".json")) return "JSON"

    return "JS"
  }
}

function FileIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
      <path d="M2.5 1.5h4l2 2v6h-6z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M6.5 1.5v2h2" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <rect
        x="3"
        y="3"
        width="5"
        height="6"
        rx="1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path d="M5 3V2h4v6H8" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}
