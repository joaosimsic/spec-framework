import { basename, join } from "node:path"
import ts from "typescript"
import { attempt, attemptAsync, fail, ok, type Result } from "../../../core/result"
import { IrIdentity, type IrElement, type IrEntryPoint, type IrEntryPointKind } from "../../ir"
import type { LanguageEntryPointOptions } from "../../language-adapter"
import type { ScannedFile } from "../../types"
import type { ElementIndex } from "./element-index"
import type { TypeScriptProgram } from "./program"

import type { EntryPointOverride } from "../../../config"

export type EntryPointOptions = LanguageEntryPointOptions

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
const EVENT_HANDLER_METHODS = new Set(["on", "subscribe", "consume"])
const EVENT_HANDLER_RECEIVER =
  /(?:event.?bus|events?|emitter|bus|queue|channel|topic|publisher|subscriber)$/i

export class TypeScriptEntryPointExtractor {
  private readonly byId: Map<string, IrElement>
  private readonly pathByAbsolute = new Map<string, string>()

  constructor(
    private readonly root: string,
    private readonly typeScript: TypeScriptProgram,
    private readonly files: ScannedFile[],
    elements: IrElement[],
    private readonly index: ElementIndex,
    private readonly options: EntryPointOptions = { include: [], exclude: [] },
  ) {
    this.byId = new Map(elements.map((element) => [element.id, element]))
    for (const file of files) this.pathByAbsolute.set(this.normalize(file.absolutePath), file.path)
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
      this.manualRoutes(sourceFile, file, entries)
      this.eventHandlers(sourceFile, file, entries)
      this.toolEntries(sourceFile, file, manifests, entries)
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
    const entries = new Map<string, IrEntryPoint>()
    for (const manifest of manifests) {
      if (includeBin) {
        for (const bin of manifest.bin) {
          for (const entry of this.packageEntry(bin.path, bin.name)) entries.set(entry.id, entry)
        }
      }
      for (const surface of manifest.surfaces) {
        const module = this.byId.get(IrIdentity.file(surface.path))
        if (module === undefined) continue
        const anchor =
          surface.key === "." ? manifest.name : `${manifest.name}${surface.key.slice(1)}`
        for (const exported of this.surfaceExports(surface.path)) {
          const id = IrIdentity.entry(
            "library_api",
            `${manifest.name}:${surface.key}:${exported.name}`,
          )
          if (entries.has(id)) continue
          entries.set(id, {
            id,
            nodeId: exported.element?.id ?? module.id,
            kind: "library_api",
            label: exported.name,
            provenance: "package.json#exports",
            confidence: "observed",
            metadata: {
              path: exported.element?.filePath ?? module.filePath,
              module: module.filePath,
              target: exported.element?.id ?? module.id,
              name: exported.name,
              anchor,
              package: manifest.name,
              export: surface.key,
            },
          })
        }
      }
    }

    return ok([...entries.values()].sort((left, right) => left.id.localeCompare(right.id)))
  }

  private surfaceExports(path: string): Array<{ name: string; element: IrElement | undefined }> {
    const scanned = this.files.find((file) => file.path === path)
    if (scanned === undefined) return []
    const sourceFile = this.typeScript.program.getSourceFile(scanned.absolutePath)
    if (sourceFile === undefined) return []
    const symbol = this.typeScript.checker.getSymbolAtLocation(sourceFile)
    if (symbol === undefined) return []
    const values: Array<{ name: string; element: IrElement | undefined }> = []
    const seen = new Set<string>()
    for (const exported of this.typeScript.checker.getExportsOfModule(symbol)) {
      const name = exported.getName()
      if (name === "" || seen.has(name)) continue
      seen.add(name)
      let target = exported
      if ((target.flags & ts.SymbolFlags.Alias) !== 0) {
        target = this.typeScript.checker.getAliasedSymbol(target)
      }
      if ((target.flags & ts.SymbolFlags.Value) === 0) continue
      const declarations = target.declarations ?? exported.declarations ?? []
      if (!this.callableValue(target, declarations[0] ?? sourceFile)) continue
      const element = declarations.reduce<IrElement | undefined>((found, declaration) => {
        if (found !== undefined) return found
        const filePath = this.pathByAbsolute.get(
          this.normalize(declaration.getSourceFile().fileName),
        )
        if (filePath === undefined) return undefined
        const id = this.index.find(filePath, declaration.getStart())
        if (id === null) return undefined

        return this.byId.get(id)
      }, undefined)
      values.push({ name, element })
    }

    return values
  }

  private callableValue(symbol: ts.Symbol, location: ts.Node): boolean {
    if ((symbol.flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Class)) !== 0) return true
    const type = this.typeScript.checker.getTypeOfSymbolAtLocation(symbol, location)
    if (type.getCallSignatures().length > 0) return true
    if (type.getConstructSignatures().length > 0) return true

    return false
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

  private manualRoutes(
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    entries: Map<string, IrEntryPoint>,
  ): void {
    const prefix = this.routePrefix(file.path)
    if (prefix === null) return
    const visit = (node: ts.Node): void => {
      if (ts.isIfStatement(node)) this.manualRoute(node, sourceFile, file, prefix, entries)
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)
  }

  private toolEntries(
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    manifests: PackageManifest[],
    entries: Map<string, IrEntryPoint>,
  ): void {
    if (!file.path.startsWith("plugin/opencode/src/")) return
    const manifest = manifests.find((item) => {
      return item.directory !== "" && file.path.startsWith(`${item.directory}/`)
    })
    if (manifest === undefined) return
    const visit = (node: ts.Node): void => {
      if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name)) {
        if (node.name.text.startsWith("spec_") && this.toolCall(node.initializer)) {
          this.addToolEntry(node, sourceFile, file, manifest, entries)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)
  }

  private toolCall(node: ts.Node): boolean {
    if (!ts.isCallExpression(node)) return false
    const expression = node.expression
    if (ts.isIdentifier(expression)) return expression.text === "tool"
    if (!ts.isPropertyAccessExpression(expression)) return false

    return expression.name.text === "tool"
  }

  private addToolEntry(
    node: ts.PropertyAssignment,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    manifest: PackageManifest,
    entries: Map<string, IrEntryPoint>,
  ): void {
    const name = ts.isIdentifier(node.name) ? node.name.text : ""
    if (name === "") return
    const nodeId = this.index.find(file.path, node.getStart()) ?? IrIdentity.file(file.path)
    const id = IrIdentity.entry("library_api", `${manifest.name}:tool:${name}`)
    entries.set(id, {
      id,
      nodeId,
      kind: "library_api",
      label: name,
      provenance: `typescript:${file.path}:${this.line(sourceFile, node)}`,
      confidence: "observed",
      metadata: {
        path: file.path,
        module: file.path,
        name,
        anchor: manifest.name,
        package: manifest.name,
        export: "tools",
      },
    })
  }

  private routePrefix(path: string): string[] | null {
    const normalized = path.replaceAll("\\", "/")
    if (normalized.endsWith("/workbench/api/design-router.ts")) return ["api", "v1", "design"]
    if (normalized.endsWith("/workbench/api/v1-router.ts")) return ["api", "v1"]
    if (normalized.endsWith("/workbench/router.ts")) return ["api"]

    return null
  }

  private manualRoute(
    node: ts.IfStatement,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    prefix: string[],
    entries: Map<string, IrEntryPoint>,
  ): void {
    const literals = new Map<number, Set<string>>()
    const methods = new Set<string>()
    const visit = (expression: ts.Node): void => {
      if (ts.isBinaryExpression(expression)) {
        const segment = this.pathSegment(expression, sourceFile)
        if (segment !== null) {
          const values = literals.get(segment.index) ?? new Set<string>()
          values.add(segment.value)
          literals.set(segment.index, values)
        }
        const detected = this.methodValue(expression, sourceFile)
        if (detected !== null) methods.add(detected)
      }
      ts.forEachChild(expression, visit)
    }
    visit(node.expression)
    if (literals.size === 0) return
    const reference = this.index.find(file.path, node.getStart()) ?? IrIdentity.file(file.path)
    const element = this.byId.get(reference)
    if (element !== undefined && element.name !== "handle") return
    const routeAlternatives = this.routeAlternatives(literals)
    const methodAlternatives = methods.size === 0 ? ["ANY"] : [...methods].sort()
    for (const method of methodAlternatives) {
      for (const routeLiterals of routeAlternatives) {
        const route = this.manualRoutePath(prefix, routeLiterals)
        if (prefix.length === 1 && route === "/api/v1") continue
        const id = IrIdentity.entry("http", `${file.path}#${method}:${route}`)
        entries.set(id, {
          id,
          nodeId: reference,
          kind: "http_route",
          label: `${method} ${route}`,
          provenance: `typescript:${file.path}:${this.line(sourceFile, node)}`,
          confidence: "observed",
          metadata: { method, route },
        })
      }
    }
  }

  private routeAlternatives(literals: Map<number, Set<string>>): Array<Map<number, string>> {
    let combinations: Array<Map<number, string>> = [new Map()]
    for (const [index, values] of [...literals.entries()].sort(([left], [right]) => left - right)) {
      const next: Array<Map<number, string>> = []
      for (const combination of combinations) {
        for (const value of [...values].sort()) {
          const extended = new Map(combination)
          extended.set(index, value)
          next.push(extended)
        }
      }
      combinations = next
    }
    return combinations
  }

  private pathSegment(
    expression: ts.BinaryExpression,
    sourceFile: ts.SourceFile,
  ): { index: number; value: string } | null {
    if (expression.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return null
    const left = expression.left.getText(sourceFile).trim()
    const match = /^(?:path|segments)\[(\d+)\]$/.exec(left)
    if (match === null || !ts.isStringLiteral(expression.right)) return null
    const index = Number.parseInt(match[1] ?? "", 10)
    if (!Number.isInteger(index)) return null

    return { index, value: expression.right.text }
  }

  private methodValue(expression: ts.BinaryExpression, sourceFile: ts.SourceFile): string | null {
    if (expression.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return null
    const left = expression.left.getText(sourceFile).trim()
    if (!left.endsWith("method")) return null
    if (!ts.isStringLiteral(expression.right)) return null
    const value = expression.right.text.trim().toUpperCase()
    if (value === "") return null

    return value
  }

  private manualRoutePath(prefix: string[], literals: Map<number, string>): string {
    const segments = [...prefix]
    const offset = prefix.length === 2 ? 0 : 1
    for (const [index, value] of [...literals.entries()].sort(([left], [right]) => left - right)) {
      if (index === 0 && offset === 1) continue
      const length = prefix.length + index - offset
      while (segments.length < length) segments.push(":id")
      segments.push(value)
    }

    return `/${segments.join("/")}`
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

  private eventHandlers(
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    entries: Map<string, IrEntryPoint>,
  ): void {
    if (DEV_PATH.test(file.path)) return
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) this.eventHandler(node, sourceFile, file, entries)
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)
  }

  private eventHandler(
    node: ts.CallExpression,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    entries: Map<string, IrEntryPoint>,
  ): void {
    if (!ts.isPropertyAccessExpression(node.expression)) return
    const methodName = node.expression.name.text
    if (!EVENT_HANDLER_METHODS.has(methodName)) return
    const receiver = node.expression.expression.getText(sourceFile).trim()
    if (methodName === "on" && !EVENT_HANDLER_RECEIVER.test(receiver)) return
    const topicArgument = node.arguments[0]
    const handlerArgument = node.arguments[1]
    if (topicArgument === undefined || handlerArgument === undefined) return
    if (!ts.isStringLiteral(topicArgument) && !ts.isNoSubstitutionTemplateLiteral(topicArgument)) {
      return
    }
    const topic = topicArgument.text.trim()
    if (topic === "") return
    const handler = this.eventHandlerSymbol(handlerArgument, file)
    if (handler === null) return
    const id = IrIdentity.entry("event_handler", `${file.path}#${topic}:${handler.name}`)
    entries.set(id, {
      id,
      nodeId: handler.id,
      kind: "event_handler",
      label: topic,
      provenance: `typescript:${file.path}:${this.line(sourceFile, node)}`,
      confidence: "observed",
      metadata: { path: file.path, topic, name: topic, handler: handler.name },
    })
  }

  private eventHandlerSymbol(handlerArgument: ts.Expression, file: ScannedFile): IrElement | null {
    const handlerName = this.handlerName(handlerArgument)
    if (handlerName === null) return null
    const sameFile = this.byId.get(IrIdentity.symbol(file.path, handlerName))
    if (sameFile !== undefined && this.isHandlerElement(sameFile)) return sameFile
    const candidates = [...this.byId.values()]
      .filter((element) => element.name === handlerName && this.isHandlerElement(element))
      .sort((left, right) => left.id.localeCompare(right.id))
    if (candidates.length !== 1) return null

    return candidates[0] ?? null
  }

  private handlerName(handlerArgument: ts.Expression): string | null {
    if (ts.isIdentifier(handlerArgument)) return handlerArgument.text
    if (ts.isPropertyAccessExpression(handlerArgument)) return handlerArgument.name.text

    return null
  }

  private isHandlerElement(element: IrElement): boolean {
    return element.type === "function" || element.type === "method"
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
    if (this.alreadyDetected(entries, file.path, kind, include.name)) return
    this.add(entries, module, kind, include.path, "configured", {
      path: file.path,
      ...(include.name === undefined ? {} : { name: include.name }),
    })
  }

  private alreadyDetected(
    entries: Map<string, IrEntryPoint>,
    path: string,
    kind: IrEntryPointKind,
    configuredName: string | undefined,
  ): boolean {
    const name = configuredName?.trim() ?? ""
    for (const entry of entries.values()) {
      if (entry.kind !== kind) continue
      const element = this.byId.get(entry.nodeId)
      const entryPath = entry.metadata["path"] ?? element?.filePath ?? ""
      if (entryPath !== path && element?.filePath !== path) continue
      if (name === "") return true
      if (
        entry.label === name ||
        entry.metadata["topic"] === name ||
        entry.metadata["name"] === name ||
        element?.name === name
      ) {
        return true
      }
    }

    return false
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

  private normalize(path: string): string {
    return path.split("\\").join("/")
  }
}
