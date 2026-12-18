const PREFIXES = /^(?:SYSTEM|SUBSYSTEM|FAMILY|COMPONENT|APP|API|DATA|EXTERNAL) /

export class HumanLabel {
  static of(value: string): string {
    return value.replace(PREFIXES, "").trim() || value
  }

  static fromId(value: string, fallbackLabel: string): string {
    const segments = value
      .split("#")
      .map((segment) => segment.trim())
      .filter((segment) => segment !== "")
    const reversedSegments = [...segments].reverse()
    for (const segment of reversedSegments) {
      const withoutPrefix = segment.replace(/^[A-Z][A-Z]*-/, "")
      const lastSegment = (withoutPrefix.split("/").pop() ?? "").split(":").pop() ?? ""
      const candidate = lastSegment
        .replace(/^[A-Z][A-Z]*-/, "")
        .replace(/\.[A-Za-z0-9]+$/, "")
        .trim()
      if (candidate !== "" && /[A-Za-z]/.test(candidate)) {
        return candidate.replaceAll("_", " ")
      }
    }

    return fallbackLabel
  }

  static unknown(value: string): string {
    if (value.startsWith("unresolved-call: ")) {
      return `Unresolved call: ${value.slice("unresolved-call: ".length)}`
    }
    if (value.startsWith("unresolved-target: ")) {
      return `Unresolved target: ${value.slice("unresolved-target: ".length)}`
    }
    if (value.startsWith("unresolved-branch: ")) {
      return `Unresolved branch: ${value.slice("unresolved-branch: ".length)}`
    }
    if (value.startsWith("cutoff-limit: ")) {
      return value.slice("cutoff-limit: ".length)
    }
    if (value.startsWith("traversal limit reached: ")) {
      return HumanLabel.limit(value.slice("traversal limit reached: ".length))
    }
    if (value.startsWith("unknown: ")) {
      return `Unknown: ${value.slice("unknown: ".length)}`
    }

    return value
  }

  static limit(value: string): string {
    switch (value) {
      case "max_depth":
        return "Depth limit reached"
      case "max_steps":
        return "Step limit reached"
      case "max_paths":
        return "Path limit reached"
      default:
        return value.replaceAll("_", " ")
    }
  }
}
