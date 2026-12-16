import type { IrEntryPoint } from "../analysis/ir"
import { RuntimeCaptureRedactor } from "./capture-redactor"
import type {
  RuntimeCaptureLinkRequest,
  RuntimeCaptureLinkResolution,
} from "./capture-static-types"

export class RuntimeCaptureStaticMatcher {
  constructor(private readonly entryPoints: IrEntryPoint[]) {}

  static missingMatchReason(reason: string | null): boolean {
    if (reason === null) return false
    return (
      reason.startsWith("no static http route matches ") ||
      reason === "declared scenario command does not match a static CLI entry point" ||
      reason.startsWith("no static event handler matches topic ")
    )
  }

  resolve(request: RuntimeCaptureLinkRequest): RuntimeCaptureLinkResolution {
    switch (request.adapter) {
      case "http":
        return this.http(request.method, request.path)
      case "cli":
        return this.cli(request.command, request.args)
      case "queue":
        return this.queue(request.topic)
      default: {
        const exhaustive: never = request
        return { linked: false, reason: `unsupported adapter ${String(exhaustive)}` }
      }
    }
  }

  private http(method: string, path: string): RuntimeCaptureLinkResolution {
    const normalizedMethod = method.toUpperCase()
    const normalizedPath = this.normalizePath(path)
    const safePath = RuntimeCaptureRedactor.summary(normalizedPath)
    const pathSegments = this.segments(normalizedPath)
    const matches = this.unique(
      this.entryPoints.filter((entryPoint) =>
        this.httpRouteMatches(entryPoint, normalizedMethod, pathSegments),
      ),
    )
    const matched = matches[0]
    if (matched !== undefined && matches.length === 1) {
      return { linked: true, entry_point: matched }
    }
    if (matched === undefined) {
      return {
        linked: false,
        reason: `no static http route matches ${normalizedMethod} ${safePath}`,
      }
    }
    return {
      linked: false,
      reason: `multiple static http routes match ${normalizedMethod} ${safePath}: ${this.labels(matches)}`,
    }
  }

  private cli(command: string, args: string[]): RuntimeCaptureLinkResolution {
    const commandName = command.split(/[\\/]/).at(-1) ?? command
    const tokens = new Set([command, commandName, ...args].filter((token) => token.trim() !== ""))
    const matches = this.unique(
      this.entryPoints.filter((entryPoint) => {
        if (entryPoint.kind !== "cli") return false
        const name = entryPoint.metadata["name"] ?? entryPoint.label
        return name.trim() !== "" && tokens.has(name)
      }),
    )
    const matched = matches[0]
    if (matched !== undefined && matches.length === 1) {
      return { linked: true, entry_point: matched }
    }
    if (matched === undefined) {
      return {
        linked: false,
        reason: "declared scenario command does not match a static CLI entry point",
      }
    }
    return {
      linked: false,
      reason: `multiple static CLI entry points match the declared scenario command: ${this.labels(matches)}`,
    }
  }

  private queue(topic: string): RuntimeCaptureLinkResolution {
    const safeTopic = RuntimeCaptureRedactor.summary(topic)
    const matches = this.unique(
      this.entryPoints.filter((entryPoint) => {
        if (entryPoint.kind !== "event_handler") return false
        const candidate = entryPoint.metadata["topic"] ?? entryPoint.metadata["name"] ?? ""
        return candidate.trim() !== "" && candidate === topic
      }),
    )
    const matched = matches[0]
    if (matched !== undefined && matches.length === 1) {
      return { linked: true, entry_point: matched }
    }
    if (matched === undefined) {
      return { linked: false, reason: `no static event handler matches topic ${safeTopic}` }
    }
    return {
      linked: false,
      reason: `multiple static event handlers match topic ${safeTopic}: ${this.labels(matches)}`,
    }
  }

  private httpRouteMatches(
    entryPoint: IrEntryPoint,
    requestMethod: string,
    requestSegments: string[],
  ): boolean {
    if (entryPoint.kind !== "http_route") return false
    const method = this.routeMethod(entryPoint)
    if (method === null) return false
    if (method !== "ANY" && method !== requestMethod) return false
    return this.routeMatches(this.route(entryPoint), requestSegments)
  }

  private routeMethod(entryPoint: IrEntryPoint): string | null {
    const method = (entryPoint.metadata["method"] ?? "").trim().toUpperCase()
    return method === "" ? null : method
  }

  private route(entryPoint: IrEntryPoint): string | null {
    const route = entryPoint.metadata["route"]
    return route === undefined || route.trim() === "" ? null : route
  }

  private routeMatches(route: string | null, requestSegments: string[]): boolean {
    if (route === null) return false
    const routeSegments = this.segments(this.normalizePath(route))
    if (routeSegments.length !== requestSegments.length) return false
    return routeSegments.every((segment, index) =>
      this.segmentMatches(segment, requestSegments[index] ?? ""),
    )
  }

  private segmentMatches(pattern: string, value: string): boolean {
    if (value === "") return false
    if (pattern.startsWith(":") && pattern.length > 1) return true
    if (pattern.startsWith("[") && pattern.endsWith("]") && pattern.length > 2) return true
    if (pattern.startsWith("{") && pattern.endsWith("}") && pattern.length > 2) return true
    if (pattern === "*") return true
    return pattern === value
  }

  private normalizePath(path: string): string {
    const normalized = path.startsWith("/") ? path : `/${path}`
    if (normalized.length > 1 && normalized.endsWith("/")) return normalized.slice(0, -1)
    return normalized
  }

  private segments(path: string): string[] {
    return path.split("/").slice(1)
  }

  private unique(entryPoints: IrEntryPoint[]): IrEntryPoint[] {
    return [...new Map(entryPoints.map((entryPoint) => [entryPoint.id, entryPoint])).values()]
  }

  private labels(entryPoints: IrEntryPoint[]): string {
    return entryPoints
      .map((entryPoint) => entryPoint.label)
      .sort()
      .join(", ")
  }
}
