export const REFINEMENT_ALLOWED_PREFIXES = [
  "src/analysis/",
  "src/architecture/",
  "src/flows/",
  "src/spec/",
  "src/diagnostics/",
  "src/implementation/",
  "src/generation/",
  "src/workbench/",
  "src/design/",
  "src/gap/",
  "src/query/",
  "src/config/",
  "tests/",
] as const

export function isRefinementPath(path: string): boolean {
  const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "")
  if (normalized === "" || normalized.startsWith("/")) return false
  if (normalized.split("/").includes("..")) return false

  return REFINEMENT_ALLOWED_PREFIXES.some((prefix) => normalized.startsWith(prefix))
}
