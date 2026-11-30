import { attempt, fail, ok, type Result } from "../core/result"

export class PayloadParser {
  static parse(value: unknown): Result<unknown, string> {
    if (typeof value !== "string") return ok(value)
    const trimmed = value.trim()
    if (trimmed === "") return fail("payload is empty")
    const direct = attempt(() => JSON.parse(trimmed) as unknown)
    if (direct[1] === null) return ok(direct[0])
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenced?.[1] !== undefined) {
      const parsed = attempt(() => JSON.parse(fenced[1] ?? "") as unknown)
      if (parsed[1] === null) return ok(parsed[0])
    }
    const start = trimmed.indexOf("{")
    const end = trimmed.lastIndexOf("}")
    if (start === -1 || end <= start) return fail("payload does not contain a JSON object")
    const parsed = attempt(() => JSON.parse(trimmed.slice(start, end + 1)) as unknown)
    return parsed[1] === null ? ok(parsed[0]) : fail(`payload JSON is invalid: ${parsed[1]}`)
  }
}
