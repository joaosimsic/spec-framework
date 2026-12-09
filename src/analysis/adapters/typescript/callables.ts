import ts from "typescript"
import type { IrCallable, IrCallableKind, IrCallableScope, IrElement } from "../../ir"
import type { ScannedFile } from "../../types"
import type { TypeScriptProgram } from "./program"

const TEST_PATH = /(^|\/)(?:tests?|__tests__)(\/|$)|\.(?:test|spec)\.[^/]+$/
const FIXTURE_PATH = /(^|\/)fixtures?(\/|$)/
const CALLABLE = new Set(["function", "method", "property", "class"])

export class TypeScriptCallableCensus {
  static collect(
    typeScript: TypeScriptProgram,
    files: ScannedFile[],
    elements: IrElement[],
  ): IrCallable[] {
    const elementsByKey = new Map<string, IrElement[]>()
    for (const element of elements) {
      const key = `${element.filePath}\u0000${element.startLine}\u0000${element.endLine}`
      const values = elementsByKey.get(key) ?? []
      values.push(element)
      elementsByKey.set(key, values)
    }
    const callables: IrCallable[] = []

    for (const file of files) {
      const sourceFile = typeScript.program.getSourceFile(file.absolutePath)
      if (sourceFile === undefined) continue
      const visit = (node: ts.Node): void => {
        if (this.isCallable(node))
          callables.push(this.callable(node, sourceFile, file, elementsByKey))
        ts.forEachChild(node, visit)
      }
      visit(sourceFile)
    }

    return callables.sort(
      (left, right) =>
        left.filePath.localeCompare(right.filePath) ||
        left.startLine - right.startLine ||
        left.startColumn - right.startColumn ||
        left.id.localeCompare(right.id),
    )
  }

  private static callable(
    node: ts.SignatureDeclaration,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    elementsByKey: Map<string, IrElement[]>,
  ): IrCallable {
    const start = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
    const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd())
    const startLine = start.line + 1
    const endLine = end.line + 1
    const candidates = elementsByKey.get(`${file.path}\u0000${startLine}\u0000${endLine}`) ?? []
    const element = candidates.find((candidate) => CALLABLE.has(candidate.type)) ?? null
    const constructor = ts.isConstructorDeclaration(node)
    const constructorOwner = constructor
      ? this.classOwner(node, sourceFile, file, elementsByKey)
      : null
    const kind = this.kind(node)
    const symbolId = element?.id ?? constructorOwner?.id ?? null
    const id =
      symbolId === null
        ? `CALL-${file.path}#${startLine}:${start.character + 1}`
        : constructor
          ? `${symbolId}#constructor`
          : symbolId

    return {
      id,
      symbolId,
      ownerId: constructorOwner?.id ?? element?.parentId ?? null,
      name: this.name(node, sourceFile) ?? element?.name ?? null,
      qualifiedName: element?.qualifiedName ?? null,
      kind,
      scope: this.scope(file.path),
      filePath: file.path,
      startLine,
      startColumn: start.character + 1,
      endLine,
      endColumn: end.character + 1,
    }
  }

  private static isCallable(node: ts.Node): node is ts.SignatureDeclaration {
    return (
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isConstructorDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node)
    )
  }

  private static classOwner(
    node: ts.ConstructorDeclaration,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    elementsByKey: Map<string, IrElement[]>,
  ): IrElement | null {
    let current: ts.Node | undefined = node.parent
    while (current !== undefined) {
      if (ts.isClassDeclaration(current)) {
        const start = sourceFile.getLineAndCharacterOfPosition(current.getStart(sourceFile))
        const end = sourceFile.getLineAndCharacterOfPosition(current.getEnd())
        const candidates =
          elementsByKey.get(`${file.path}\u0000${start.line + 1}\u0000${end.line + 1}`) ?? []
        return candidates.find((candidate) => candidate.type === "class") ?? null
      }
      current = current.parent
    }

    return null
  }

  private static kind(node: ts.SignatureDeclaration): IrCallableKind {
    if (ts.isFunctionDeclaration(node)) return "function"
    if (ts.isMethodDeclaration(node)) return "method"
    if (ts.isConstructorDeclaration(node)) return "constructor"
    if (ts.isGetAccessorDeclaration(node)) return "getter"
    if (ts.isSetAccessorDeclaration(node)) return "setter"
    if (ts.isFunctionExpression(node)) return "function_expression"
    return "arrow"
  }

  private static name(node: ts.SignatureDeclaration, sourceFile: ts.SourceFile): string | null {
    if (!("name" in node) || node.name === undefined) return null
    const name = node.name.getText(sourceFile).trim()
    return name === "" ? null : name
  }

  private static scope(path: string): IrCallableScope {
    if (FIXTURE_PATH.test(path)) return "fixture"
    if (TEST_PATH.test(path)) return "test"
    return "production"
  }
}
