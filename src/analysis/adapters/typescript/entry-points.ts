import { basename, join } from "node:path"
import ts from "typescript"
import { attempt, attemptAsync, fail, ok, type Result } from "../../../core/result"
import { IrIdentity, type IrElement, type IrEntryPoint, type IrEntryPointKind } from "../../ir"
import type { ScannedFile } from "../../types"
import type { ElementIndex } from "./element-index"
import type { TypeScriptProgram } from "./program"

import type { EntryPointOverride } from "../../../config"

export interface EntryPointOptions {
  include: EntryPointOverride[]
  exclude: Array<{ path: string }>
}

interface PackageManifest {
  directory: string
  name: string
  bin: Array<{ name: string; path: string }>
  surfaces: Array<{ key: string; path: string }>
}

interface CommandExtraction {
  entries: IrEntryPoint[]
  files: Set<string>
}

const DEV_PATH = /^(?:tests?|scripts|fixtures|examples?)\//
const HELP_COMMANDS = new Set(["help", "--help", "-h"])

export class TypeScriptEntryPointExtractor {
  private readonly byId: Map<string, IrElement>

  constructor(
    private readonly root: string,
    private readonly typeScript: TypeScriptProgram,
    private readonly files: ScannedFile[],
    elements: IrElement[],
    private readonly index: ElementIndex,
    private readonly options: EntryPointOptions = { include: [], exclude: [] },
  ) {
    this.byId = new Map(elements.map((element) => [element.id, element]))
  }

  async extract(): Promise<Result<IrEntryPoint[], string>> {
    const entries = new Map<string, IrEntryPoint>()
    const [manifests, manifestError] = await this.manifests()
    if (manifestError !== null || manifests === null) return fail(manifestError ?? "manifests")
    const commands = this.commandEntries(manifests)
    const [packageEntries, packageError] = await this.packageEntries(
      manifests,
      commands.entries.length === 0,
    )
    if (packageError !== null) return fail(packageError)
    for (const entry of packageEntries) entries.set(entry.id, entry)
    for (const entry of commands.entries) entries.set(entry.id, entry)
    const binFiles = new Set(manifests.flatMap((manifest) => manifest.bin.map((bin) => bin.path)))
    const hasPackageBehavior =
      commands.entries.length > 0 ||
      packageEntries.some(
        (entry) =>
          entry.kind === "library_api" || entry.kind === "cli" || entry.kind === "application_main",
      )
    if (!hasPackageBehavior) {
      for (const element of this.byId.values()) {
        if (DEV_PATH.test(element.filePath)) continue
        if (!element.exported) continue
        if (element.type !== "function" && element.type !== "class") continue
        this.add(entries, element, "library_api", element.name, "typescript", {
          anchor: element.name,
        })
      }
    }

    for (const element of this.byId.values()) {
      if (DEV_PATH.test(element.filePath)) continue
      if (commands.files.has(element.filePath)) continue
      if (element.type === "function" && element.name === "main") {
        this.add(
          entries,
          element,
          "application_main",
          `Main function in ${element.filePath}`,
          "typescript",
        )
      }
    }

    for (const file of this.files) {
      if (file.path.startsWith("tests/")) continue
      const sourceFile = this.typeScript.program.getSourceFile(file.absolutePath)
      if (sourceFile === undefined) continue
      this.routes(sourceFile, file, entries)
      this.webEntry(sourceFile, file, entries)
      if (entries.has(IrIdentity.entry("application_main", file.path))) continue
      if (await this.hasShebang(file.absolutePath)) {
        if (binFiles.has(file.path)) continue
        const module = this.byId.get(IrIdentity.file(file.path))
        if (module !== undefined) {
          this.add(entries, module, "application_main", file.path, "typescript:shebang")
        }
      }
    }

    for (const include of this.options.include) this.configured(entries, include)
    const excluded = new Set(this.options.exclude.map((entry) => entry.path))

    return ok(
      [...entries.values()]
        .filter((entry) => {
          const element = this.byId.get(entry.nodeId)
          return element === undefined || !excluded.has(element.filePath)
        })
        .sort((left, right) => left.id.localeCompare(right.id)),
    )
  }

  private async manifests(): Promise<Result<PackageManifest[], string>> {
    const result: PackageManifest[] = []
    const [rootText, rootError] = await this.read(join(this.root, "package.json"))
    if (rootError !== null) return fail(rootError)
    if (rootText === null) return fail("cannot read package.json")
    if (rootText === "") return ok(result)
    const [rootParsed, rootParseError] = this.parse(rootText)
    if (rootParseError !== null || rootParsed === null) {
      return fail(rootParseError ?? "invalid package.json")
    }
    const rootManifest = this.manifest("", rootParsed)
    if (rootManifest === null) return fail("invalid package.json")
    result.push(rootManifest)
    const workspaces = Array.isArray(rootParsed["workspaces"])
      ? rootParsed["workspaces"].filter((value): value is string => typeof value === "string")
      : []
    for (const workspace of workspaces) {
      if (workspace.includes("*")) continue
      const [text, readError] = await this.read(join(this.root, workspace, "package.json"))
      if (readError !== null) return fail(readError)
      if (text === null || text === "") continue
      const [parsed, parseError] = this.parse(text)
      if (parseError !== null || parsed === null) continue
      const manifest = this.manifest(workspace, parsed)
      if (manifest === null) continue
      result.push(manifest)
    }

    return ok(result)
  }

  private manifest(directory: string, value: Record<string, unknown>): PackageManifest | null {
    const name = typeof value["name"] === "string" ? value["name"] : ""
    if (name === "") return null
    const bin: Array<{ name: string; path: string }> = []
    const binValue = value["bin"]
    if (typeof binValue === "string") {
      bin.push({ name: basename(binValue), path: this.packagePath(directory, binValue) })
    } else if (typeof binValue === "object" && binValue !== null && !Array.isArray(binValue)) {
      for (const [key, target] of Object.entries(binValue)) {
        if (typeof target === "string") {
          bin.push({ name: key, path: this.packagePath(directory, target) })
        }
      }
    }
    const surfaces: Array<{ key: string; path: string }> = []
    const exportsValue = value["exports"]
    if (exportsValue !== undefined) {
      for (const target of this.exportTargets(exportsValue, ".")) {
        surfaces.push({
          key: target.key,
          path: this.packagePath(directory, target.path),
        })
      }
    } else {
      for (const key of ["main", "module", "types"] as const) {
        const target = value[key]
        if (typeof target !== "string") continue
        surfaces.push({ key: ".", path: this.packagePath(directory, target) })
      }
    }

    return {
      directory,
      name,
      bin: this.unique(bin),
      surfaces: this.unique(surfaces),
    }
  }

  private exportTargets(value: unknown, key: string): Array<{ key: string; path: string }> {
    if (typeof value === "string") return value.startsWith(".") ? [{ key, path: value }] : []
    if (Array.isArray(value)) {
      return value.flatMap((item) => this.exportTargets(item, key))
    }
    if (typeof value !== "object" || value === null) return []
    return Object.entries(value).flatMap(([childKey, child]) =>
      this.exportTargets(child, childKey.startsWith(".") ? childKey : key),
    )
  }

  private packagePath(directory: string, value: string): string {
    const normalized = value.replace(/^\.\//, "")
    return directory === "" ? normalized : join(directory, normalized).replaceAll("\\", "/")
  }

  private unique<T extends { key?: string; name?: string; path: string }>(values: T[]): T[] {
    const seen = new Set<string>()
    return values.filter((value) => {
      const key = `${value.key ?? value.name ?? ""}:${value.path}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }

  private async packageEntries(
    manifests: PackageManifest[],
    includeBin: boolean,
  ): Promise<Result<IrEntryPoint[], string>> {
    const entries: IrEntryPoint[] = []
    for (const manifest of manifests) {
      if (includeBin) {
        for (const bin of manifest.bin) {
          entries.push(...this.packageEntry(bin.path, bin.name))
        }
      }
      for (const surface of manifest.surfaces) {
        const module = this.byId.get(IrIdentity.file(surface.path))
        if (module === undefined) continue
        const anchor =
          surface.key === "." ? manifest.name : `${manifest.name}${surface.key.slice(1)}`
        entries.push({
          id: IrIdentity.entry("library_api", `${manifest.name}:${surface.key}`),
          nodeId: module.id,
          kind: "library_api",
          label: anchor,
          provenance: "package.json#exports",
          confidence: "observed",
          metadata: {
            path: module.filePath,
            name: anchor,
            anchor,
            package: manifest.name,
            export: surface.key,
          },
        })
        for (const element of this.byId.values()) {
          if (element.parentId !== module.id) continue
          if (!element.exported) continue
          if (element.type !== "function" && element.type !== "class") continue
          entries.push({
            id: IrIdentity.entry("library_api", `${manifest.name}:${surface.key}:${element.name}`),
            nodeId: element.id,
            kind: "library_api",
            label: element.name,
            provenance: "package.json#exports",
            confidence: "observed",
            metadata: {
              path: element.filePath,
              name: element.name,
              anchor,
              package: manifest.name,
              export: surface.key,
            },
          })
        }
      }
    }

    return ok(entries)
  }

  private commandEntries(manifests: PackageManifest[]): CommandExtraction {
    const entries = new Map<string, IrEntryPoint>()
    const files = new Set<string>()
    const binFiles = new Set<string>()
    for (const manifest of manifests) {
      for (const bin of manifest.bin) binFiles.add(bin.path)
    }
    for (const binPath of binFiles) {
      const module = this.byId.get(IrIdentity.file(binPath))
      if (module === undefined) continue
      const candidates = new Set([binPath])
      for (const imported of module.imports) {
        if (imported.external) continue
        const target = this.byId.get(imported.target)
        if (target !== undefined) candidates.add(target.filePath)
      }
      for (const path of candidates) {
        const scanned = this.files.find((file) => file.path === path)
        if (scanned === undefined) continue
        const sourceFile = this.typeScript.program.getSourceFile(scanned.absolutePath)
        if (sourceFile === undefined) continue
        const found = this.commands(sourceFile, scanned, binPath)
        for (const entry of found) {
          entries.set(entry.id, entry)
          files.add(path)
        }
      }
    }

    return { entries: [...entries.values()], files }
  }

  private commands(sourceFile: ts.SourceFile, file: ScannedFile, binPath: string): IrEntryPoint[] {
    const entries: IrEntryPoint[] = []
    const visit = (node: ts.Node): void => {
      if (ts.isSwitchStatement(node)) {
        const expression = node.expression.getText(sourceFile).toLowerCase()
        if (expression.includes("command") || expression.includes("argv")) {
          for (const clause of node.caseBlock.clauses) {
            if (!ts.isCaseClause(clause)) continue
            if (!ts.isStringLiteral(clause.expression)) continue
            const command = clause.expression.text
            if (HELP_COMMANDS.has(command)) continue
            const called = this.called(clause)
            if (called === null) continue
            const target = this.byId.get(IrIdentity.symbol(file.path, called))
            if (target === undefined) continue
            const id = IrIdentity.entry("cli", `${file.path}#${command}`)
            entries.push({
              id,
              nodeId: target.id,
              kind: "cli",
              label: command,
              provenance: `typescript:${file.path}:${this.line(sourceFile, clause)}`,
              confidence: "observed",
              metadata: { path: file.path, name: command, bin: binPath },
            })
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)

    return entries
  }

  private called(clause: ts.CaseClause): string | null {
    let value: string | null = null
    const visit = (node: ts.Node): void => {
      if (value !== null) return
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        value = node.expression.text
        return
      }
      ts.forEachChild(node, visit)
    }
    for (const statement of clause.statements) visit(statement)

    return value
  }

  private webEntry(
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    entries: Map<string, IrEntryPoint>,
  ): void {
    if (!/(^|\/)main\.(tsx|ts)$/.test(file.path)) return
    const react = sourceFile.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        ["react-dom/client", "react-dom", "react"].includes(statement.moduleSpecifier.text),
    )
    if (!react) return
    const module = this.byId.get(IrIdentity.file(file.path))
    if (module === undefined) return
    this.add(entries, module, "application_main", "Web UI", "typescript:web-entry", {
      path: file.path,
      name: "Web UI",
      web: "true",
    })
  }

  private routes(
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    entries: Map<string, IrEntryPoint>,
  ): void {
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        this.route(node, sourceFile, file, entries)
      }
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)
  }

  private route(
    node: ts.CallExpression,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    entries: Map<string, IrEntryPoint>,
  ): void {
    if (!ts.isPropertyAccessExpression(node.expression)) return
    const method = node.expression.name.text.toLowerCase()
    if (!["get", "post", "put", "patch", "delete", "use"].includes(method)) return
    const argument = node.arguments[0]
    if (argument === undefined || !ts.isStringLiteral(argument)) return
    if (!argument.text.startsWith("/")) return
    const id = this.index.find(file.path, node.getStart()) ?? IrIdentity.file(file.path)
    const element = this.byId.get(id)
    if (element === undefined) return
    const key = `${file.path}#${method}:${argument.text}`
    const entry: IrEntryPoint = {
      id: IrIdentity.entry("http", key),
      nodeId: id,
      kind: "http_route",
      label: `${method.toUpperCase()} ${argument.text}`,
      provenance: `typescript:${file.path}:${this.line(sourceFile, node)}`,
      confidence: "observed",
      metadata: { method: method.toUpperCase(), route: argument.text },
    }
    entries.set(entry.id, entry)
  }

  private add(
    entries: Map<string, IrEntryPoint>,
    element: IrElement,
    kind: IrEntryPointKind,
    label: string,
    provenance: string,
    metadata: Record<string, string> = {},
  ): void {
    const key = kind === "library_api" ? element.id : element.filePath
    const entry: IrEntryPoint = {
      id: IrIdentity.entry(kind, key),
      nodeId: element.id,
      kind,
      label,
      provenance: `${provenance}:${element.filePath}`,
      confidence: "observed",
      metadata: { path: element.filePath, ...metadata },
    }
    entries.set(entry.id, entry)
  }

  private configured(entries: Map<string, IrEntryPoint>, include: EntryPointOverride): void {
    const file = this.files.find((candidate) => candidate.path === include.path)
    if (file === undefined) return
    const module = this.byId.get(IrIdentity.file(file.path))
    if (module === undefined) return
    const kind = this.kind(include.kind)
    this.add(entries, module, kind, include.path, "configured", {
      path: file.path,
      ...(include.name === undefined ? {} : { name: include.name }),
    })
  }

  private kind(value: string): IrEntryPointKind {
    if (value === "http_route" || value === "library_api" || value === "application_main") {
      return value
    }
    if (value === "event_handler") return "event_handler"

    return "cli"
  }

  private packageEntry(path: string, name: string): IrEntryPoint[] {
    const normalized = path.replace(/^\.\//, "")
    const module = this.byId.get(IrIdentity.file(normalized))
    if (module === undefined) return []
    const anchor = name ?? normalized.split("/").at(-1) ?? "entry"
    return [
      {
        id: IrIdentity.entry("application_main", normalized),
        nodeId: module.id,
        kind: "application_main",
        label: anchor,
        provenance: "package.json#bin",
        confidence: "observed",
        metadata: { path: normalized, name: anchor },
      },
    ]
  }

  private async hasShebang(path: string): Promise<boolean> {
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return false

    return text.startsWith("#!")
  }

  private async read(path: string): Promise<[string | null, string | null]> {
    const [text, readError] = await attemptAsync(async () => {
      const file = Bun.file(path)
      return (await file.exists()) ? file.text() : ""
    })
    if (readError !== null || text === null) return [null, readError ?? "cannot read package.json"]

    return [text, null]
  }

  private parse(value: string): [Record<string, unknown> | null, string | null] {
    if (value === "") return [null, null]
    const [parsed, parseError] = attempt(() => JSON.parse(value) as unknown)
    if (parseError !== null || parsed === null) return [null, parseError ?? "invalid package.json"]
    if (typeof parsed !== "object" || Array.isArray(parsed)) return [null, "invalid package.json"]

    return [parsed as Record<string, unknown>, null]
  }

  private line(sourceFile: ts.SourceFile, node: ts.Node): number {
    return sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1
  }
}
