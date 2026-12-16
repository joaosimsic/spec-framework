import { printValue } from "./forward"

export function leak(): void {
  const value = process.env.INGEST_TARGET ?? "default"
  printValue(value)
}
