import type { GeneratedLabelRole } from "../spec"

export interface ConceptualLabel {
  role: GeneratedLabelRole
  anchor: string
  label: string
}

const ANCHOR_LIMIT = 120
const ACRONYMS = new Map([
  ["ai", "AI"],
  ["api", "API"],
  ["app", "App"],
  ["cli", "CLI"],
  ["fs", "fs"],
  ["http", "HTTP"],
  ["json", "JSON"],
  ["open", "Open"],
  ["opencode", "OpenCode"],
  ["sdk", "SDK"],
  ["sql", "SQL"],
  ["sqlite", "SQLite"],
  ["typescript", "TypeScript"],
  ["ui", "UI"],
])

export class ConceptualLabeler {
  static label(role: GeneratedLabelRole, anchor: string): ConceptualLabel {
    const value = this.anchor(anchor)
    return { role, anchor: value, label: this.display(role, value) }
  }

  static anchor(value: string): string {
    const trimmed = value.trim().replace(/\s+/g, " ").slice(0, ANCHOR_LIMIT)
    return trimmed === "" ? "unknown" : trimmed
  }

  static routeGroup(route: string): string {
    const segments = route.split("/").filter((segment) => segment !== "")
    if (segments.length === 0) return "/"
    if (segments[0] === "api" && segments[1] !== undefined) {
      return `/${segments.slice(0, 2).join("/")}`
    }
    return `/${segments[0]}`
  }

  static routeAnchor(method: string, route: string): string {
    return `${method.toUpperCase()}_${route}`
  }

  static dataTarget(source: string): string {
    const value = source.split("(")[0]?.trim() ?? source
    return this.anchor(value === "" ? "data" : value)
  }

  static externalPackage(specifier: string): string | null {
    if (specifier.startsWith("node:") || specifier.startsWith("bun:")) return specifier
    if (specifier.startsWith(".") || specifier.startsWith("/")) return null
    if (specifier.startsWith("@")) {
      const segments = specifier.split("/")
      return segments.length >= 2 ? `${segments[0]}/${segments[1]}` : specifier
    }
    return specifier.split("/")[0] ?? specifier
  }

  static familySummary(family: string): string {
    return this.familyLabel(family)
  }

  static dataChannel(value: string): string {
    return this.channel(value).toLowerCase()
  }

  private static display(role: GeneratedLabelRole, anchor: string): string {
    if (role === "SYSTEM") return this.words(anchor.replaceAll("/", " "))
    if (role === "FAMILY") return this.familyLabel(anchor)
    if (role === "CLI") return this.words(anchor)
    if (role === "API") return this.packageName(anchor)
    if (role === "APP") return `${this.packageName(anchor)} app`
    if (role === "HTTP") return this.endpoint(anchor)
    if (role === "JOBS") return this.words(anchor)
    if (role === "ENTRY") return this.words(anchor)
    if (role === "CAPABILITY") return this.words(anchor)
    if (role === "DATA") return this.channel(anchor)
    if (role === "EXTERNAL") return this.external(anchor)

    return "Unclassified behavior"
  }

  private static familyLabel(family: string): string {
    if (family === "CLI") return "Command line"
    if (family === "API") return "Published interfaces"
    if (family === "APP") return "Application entry points"
    if (family === "HTTP") return "HTTP interfaces"
    if (family === "JOBS") return "Background jobs"
    if (family === "ENTRY") return "Configured entry points"
    if (family === "CAPABILITY") return "Capabilities"

    return "Behavior"
  }

  private static packageName(value: string): string {
    const path = value.startsWith("@") ? value.slice(1) : value
    return this.words(path.replaceAll("/", " ").replaceAll(".", " "))
  }

  private static channel(value: string): string {
    if (value === "standard_stream") return "Standard streams"
    if (value === "database") return "Database"
    if (value === "filesystem") return "Filesystem"
    if (value === "network") return "Network"
    if (value === "environment") return "Environment"
    if (value === "queue") return "Queue"
    if (value === "event_stream") return "Event stream"
    if (value === "external") return "External channel"

    return this.words(value)
  }

  private static endpoint(value: string): string {
    const segments = value.split("/").filter((segment) => segment !== "" && segment !== "api")
    const last = segments.at(-1)?.replaceAll(/[:{}]/g, "") ?? ""
    if (last === "") return "Root endpoint"

    return `${this.words(last.replaceAll("-", " ").replaceAll("_", " "))} endpoint`
  }

  private static external(value: string): string {
    if (value.startsWith("node:") || value.startsWith("bun:")) {
      const [runtime, name = ""] = value.split(":")
      return this.words(`${runtime ?? ""} ${name.replaceAll("/", " ")}`)
    }

    return this.packageName(value)
  }

  private static words(value: string): string {
    const values = value
      .replaceAll("TypeScript", "typescript")
      .replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replaceAll(/[_-]+/g, " ")
      .split(" ")
      .filter((part) => part !== "")
      .map((part) => {
        const lower = part.toLowerCase()
        return ACRONYMS.get(lower) ?? lower
      })

    return values
      .map((part, index) => {
        if (ACRONYMS.has(part.toLowerCase())) return part
        return index === 0 ? `${part.charAt(0).toUpperCase()}${part.slice(1)}` : part
      })
      .join(" ")
  }
}
