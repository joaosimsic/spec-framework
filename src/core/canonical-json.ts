export class CanonicalJson {
  static compact(value: unknown): string {
    return JSON.stringify(this.normalize(value))
  }

  static indent(value: unknown, space = 2): string {
    return JSON.stringify(this.normalize(value), null, space)
  }

  static document(value: unknown): string {
    return `${this.indent(value)}\n`
  }

  private static normalize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => this.normalize(item))
    if (typeof value !== "object" || value === null) return value
    const record = value as Record<string, unknown>
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, this.normalize(record[key])]),
    )
  }
}
