import { realpath, stat } from "node:fs/promises"
import { isAbsolute, relative, resolve, sep } from "node:path"
import { attempt, attemptAsync, type Result, ok, fail } from "../core/result"
import { WorkbenchFailureFactory, type WorkbenchFailure } from "./failure"

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
}

export class WorkbenchStaticAssets {
  private readonly root: string

  constructor(directory: string) {
    this.root = resolve(directory)
  }

  async ready(): Promise<boolean> {
    const [exists, existsError] = await attemptAsync(() =>
      Bun.file(resolve(this.root, "index.html")).exists(),
    )

    return existsError === null && exists === true
  }

  async serve(request: Request): Promise<Result<Response, WorkbenchFailure>> {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return fail({
        code: "WORKBENCH-METHOD",
        message: `method ${request.method} is not allowed`,
        status: 405,
      })
    }

    const url = new URL(request.url)
    const [path, pathError] = this.path(url.pathname)
    if (pathError !== null) return fail(pathError)
    if (path === null) return fail(WorkbenchFailureFactory.notFound("asset not found"))

    const [canonical, canonicalError] = await this.canonical(path)
    if (canonicalError !== null) return fail(canonicalError)
    if (canonical === null) return fail(WorkbenchFailureFactory.notFound("asset not found"))
    const file = Bun.file(canonical)

    const headers = new Headers({
      "content-type": CONTENT_TYPES[this.extension(canonical)] ?? "application/octet-stream",
      "cache-control": "no-store",
    })

    return ok(new Response(request.method === "HEAD" ? null : file, { headers }))
  }

  private path(pathname: string): Result<string | null, WorkbenchFailure> {
    const [decoded, decodeError] = attempt(() => decodeURIComponent(pathname))
    if (decodeError !== null || decoded === null) {
      return fail(WorkbenchFailureFactory.badRequest("invalid asset path"))
    }

    const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "")
    const candidate = resolve(this.root, relative)
    if (candidate !== this.root && !candidate.startsWith(`${this.root}${sep}`)) {
      return fail(WorkbenchFailureFactory.forbiddenPath())
    }

    return ok(candidate)
  }

  private async canonical(path: string): Promise<Result<string, WorkbenchFailure>> {
    const [root, rootError] = await attemptAsync(() => realpath(this.root))
    if (rootError !== null || root === null) {
      return fail(WorkbenchFailureFactory.notFound("asset not found"))
    }
    const [resolved, resolvedError] = await attemptAsync(() => realpath(path))
    if (resolvedError !== null || resolved === null) {
      return fail(WorkbenchFailureFactory.notFound("asset not found"))
    }
    if (!this.contained(root, resolved)) {
      return fail(WorkbenchFailureFactory.forbiddenPath())
    }
    const [metadata, metadataError] = await attemptAsync(() => stat(resolved))
    if (metadataError !== null || metadata === null || !metadata.isFile()) {
      return fail(WorkbenchFailureFactory.notFound("asset not found"))
    }

    return ok(resolved)
  }

  private contained(root: string, path: string): boolean {
    const difference = relative(root, path)
    if (difference === "") return true
    if (isAbsolute(difference)) return false

    return difference !== ".." && !difference.startsWith(`..${sep}`)
  }

  private extension(path: string): string {
    const index = path.lastIndexOf(".")
    if (index === -1) return ""

    return path.slice(index).toLowerCase()
  }
}
