import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { attempt, attemptAsync, ok, type Result } from "../core/result"
import type { LegacyEvidence, LegacyEvidenceKind } from "./types"

const REGISTRY_FILE_NAMES = ["index.json", "index.legacy.json"]

export class LegacyEvidenceScanner {
  private readonly interviewsRoot: string
  private readonly equivalenceRoot: string

  constructor(baseDirectory: string) {
    this.interviewsRoot = join(baseDirectory, ".spec", "interviews")
    this.equivalenceRoot = join(baseDirectory, ".spec", "equivalence")
  }

  isLegacyReportValue(value: unknown): boolean {
    if (!this.isRecord(value) || this.versionOf(value) === 2) return false
    if (this.versionOf(value) === 1) return true
    if (this.versionOf(value) !== null) return false
    return this.hasAnyKey(value, ["questions", "grades", "equivalence"])
  }

  isLegacyStateValue(value: unknown): boolean {
    if (!this.isRecord(value) || this.versionOf(value) === 2) return false
    if (this.versionOf(value) === 1) return true
    if (this.versionOf(value) !== null) return false
    if (value.phase === "questions" || value.phase === "answers") return true
    return this.hasAnyKey(value, ["matrix"])
  }

  isLegacyRegistryValue(value: unknown): boolean {
    if (!this.isRecord(value) || this.versionOf(value) === 2) return false
    if (this.versionOf(value) === 1) return true
    if (this.versionOf(value) !== null || !Array.isArray(value.reports)) return false
    return value.reports.some(
      (entry) =>
        this.isRecord(entry) &&
        this.hasAnyKey(entry, ["verdict", "matrix_hash", "output_awareness", "question_awareness"]),
    )
  }

  async scan(): Promise<Result<LegacyEvidence[], string>> {
    const registry = await this.registryEvidence()
    const interviews = await this.interviewEvidence()
    const equivalence = await this.equivalenceEvidence()
    const evidence = [...registry, ...interviews, ...equivalence]
    evidence.sort((left, right) => left.path.localeCompare(right.path))
    return ok(evidence)
  }

  private async registryEvidence(): Promise<LegacyEvidence[]> {
    const evidence: LegacyEvidence[] = []
    for (const fileName of REGISTRY_FILE_NAMES) {
      const parsed = await this.readJsonValue(join(this.interviewsRoot, fileName))
      if (!this.isLegacyRegistryValue(parsed)) continue
      evidence.push(
        this.evidence(
          "interview-registry",
          null,
          join(".spec", "interviews", fileName),
          this.versionOf(parsed),
          "legacy interviews registry from the comprehension goal; excluded from the output-quality gate",
        ),
      )
    }
    return evidence
  }

  private async interviewEvidence(): Promise<LegacyEvidence[]> {
    const evidence: LegacyEvidence[] = []
    const directoryNames = await this.directoryNames(this.interviewsRoot)
    for (const directoryName of directoryNames) {
      const directory = join(this.interviewsRoot, directoryName)
      const report = await this.readJsonValue(join(directory, "report.json"))
      if (this.isLegacyReportValue(report)) {
        evidence.push(
          this.evidence(
            "interview-report",
            directoryName,
            join(".spec", "interviews", directoryName, "report.json"),
            this.versionOf(report),
            "legacy pre-v2 interview report from the comprehension goal; excluded from the output-quality gate",
          ),
        )
      } else if (
        !(await this.fileExists(join(directory, "report.json"))) &&
        (await this.fileExists(join(directory, "matrix.json")))
      ) {
        evidence.push(
          this.evidence(
            "interview-report",
            directoryName,
            join(".spec", "interviews", directoryName, "matrix.json"),
            null,
            "legacy comprehension matrix snapshot from the old goal; excluded from the output-quality gate",
          ),
        )
      }
      const state = await this.readJsonValue(join(directory, "state.json"))
      if (!this.isLegacyStateValue(state)) continue
      evidence.push(
        this.evidence(
          "interview-state",
          directoryName,
          join(".spec", "interviews", directoryName, "state.json"),
          this.versionOf(state),
          "legacy pre-v2 interview state from the comprehension goal; excluded from the output-quality gate",
        ),
      )
    }
    return evidence
  }

  private async equivalenceEvidence(): Promise<LegacyEvidence[]> {
    const evidence: LegacyEvidence[] = []
    const directoryNames = await this.directoryNames(this.equivalenceRoot)
    for (const directoryName of directoryNames) {
      const reportPath = join(this.equivalenceRoot, directoryName, "report.json")
      if (!(await this.fileExists(reportPath))) continue
      const parsed = await this.readJsonValue(reportPath)
      evidence.push(
        this.evidence(
          "equivalence-report",
          directoryName,
          join(".spec", "equivalence", directoryName, "report.json"),
          this.versionOf(parsed),
          "legacy equivalence report from the comprehension goal; excluded from the output-quality gate",
        ),
      )
    }
    return evidence
  }

  private evidence(
    kind: LegacyEvidenceKind,
    identifier: string | null,
    path: string,
    version: number | null,
    message: string,
  ): LegacyEvidence {
    return { kind, identifier, path, version, classification: "legacy-old-goal-evidence", message }
  }

  private async directoryNames(root: string): Promise<string[]> {
    const [entries, entriesError] = await attemptAsync(() => readdir(root, { withFileTypes: true }))
    if (entriesError !== null || entries === null) return []
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((left, right) => left.localeCompare(right))
  }

  private async readJsonValue(path: string): Promise<unknown> {
    const [text, textError] = await attemptAsync(() => Bun.file(path).text())
    if (textError !== null || text === null) return undefined
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) return undefined
    return parsed
  }

  private async fileExists(path: string): Promise<boolean> {
    const [exists, existsError] = await attemptAsync(() => Bun.file(path).exists())
    return existsError === null && exists === true
  }

  private versionOf(value: unknown): number | null {
    if (!this.isRecord(value) || typeof value.version !== "number") return null
    return value.version
  }

  private hasAnyKey(record: Record<string, unknown>, keys: string[]): boolean {
    return keys.some((key) => key in record)
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
