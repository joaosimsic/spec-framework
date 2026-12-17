import { readFile, writeFile } from "node:fs/promises"

let counter = 0

function parseStrict(input: string): string {
  if (input.length === 0) {
    throw new Error("empty")
  }
  return input.trim()
}

function parseLenient(input: string): string {
  if (input.length === 0) {
    return ""
  }
  return input.trim()
}

function applyDelta(amount: number): number {
  if (amount === 0) return counter
  counter += amount
  return counter
}

function previewDelta(amount: number): number {
  if (amount === 0) return counter
  return counter + amount
}

function coerceText(value: string | undefined): string {
  if (value === undefined) return "missing"
  return "present"
}

function coerceNumber(value: number | undefined): string {
  if (value === undefined) return "missing"
  return "present"
}

function cacheModeDefault(option: string): string {
  const mode = process.env.CACHE_MODE ?? "memory"
  if (option === mode) return "selected"
  return "fallback"
}

function cacheModeDirect(option: string): string {
  const mode = process.env.CACHE_MODE
  if (option === mode) return "selected"
  return "fallback"
}

async function readReport(path: string): Promise<string> {
  const cached = await readFile("report-input.txt", "utf8")
  return `${path}:${cached}`
}

async function writeReport(path: string): Promise<void> {
  await writeFile("report.txt", path)
}

export const inconsistencyFixtureReferences = [
  parseStrict,
  parseLenient,
  applyDelta,
  previewDelta,
  coerceText,
  coerceNumber,
  cacheModeDefault,
  cacheModeDirect,
  readReport,
  writeReport,
]
