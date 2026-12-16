import { resolve as resolvePath } from "node:path"
import ts from "typescript"
import {
  type IrBehaviorContract,
  type IrBehaviorEdge,
  type IrBehaviorNode,
  type IrBehaviorNodeKind,
  type IrCallable,
  type IrDataAccess,
  type IrElement,
  type IrEntryPoint,
  type IrExpression,
  type IrParameter,
} from "../../ir"
import type { ScannedFile } from "../../types"
import { DataAccessClassifier } from "./data-access"
import type { ElementIndex } from "./element-index"
import { TypeScriptExpressionNormalizer } from "./expression"
import type { TypeScriptProgram } from "./program"

const MAX_BEHAVIOR_NODES = 2000
const CALLABLE = new Set(["function", "method", "property", "class"])

export class TypeScriptBehaviorExtractor {
  private readonly byId: Map<string, IrElement>
  private readonly elementByLine = new Map<string, IrElement[]>()
  private readonly callableByPosition = new Map<string, IrCallable>()
  private readonly pathByAbsolute = new Map<string, string>()
  private readonly behaviors: IrBehaviorContract[] = []
  private readonly seen = new Set<string>()

  constructor(
    private readonly typeScript: TypeScriptProgram,
    private readonly files: ScannedFile[],
    elements: IrElement[],
    callables: IrCallable[],
    private readonly index: ElementIndex,
    private readonly entryPoints: IrEntryPoint[],
  ) {
    this.byId = new Map(elements.map((element) => [element.id, element]))
    for (const file of files) {
      this.pathByAbsolute.set(resolvePath(file.absolutePath).split("\\").join("/"), file.path)
    }
    for (const callable of callables) {
      this.callableByPosition.set(
        this.positionKey(
          callable.filePath,
          callable.startLine,
          callable.startColumn,
          callable.endLine,
        ),
        callable,
      )
    }
    for (const element of elements) {
      const key = `${element.filePath}\u0000${element.startLine}`
      const values = this.elementByLine.get(key) ?? []
      values.push(element)
      this.elementByLine.set(key, values)
    }
  }

  extract(): IrBehaviorContract[] {
    for (const file of this.files) {
      const sourceFile = this.typeScript.program.getSourceFile(file.absolutePath)
      if (sourceFile === undefined) continue
      this.visit(sourceFile, file)
    }

    return this.behaviors.sort((left, right) => left.id.localeCompare(right.id))
  }

  private visit(sourceFile: ts.SourceFile, file: ScannedFile): void {
    const visit = (node: ts.Node): void => {
      if (this.isCallable(node)) this.contract(node, sourceFile, file)
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)
  }

  private isCallable(node: ts.Node): node is ts.SignatureDeclaration {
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

  private contract(
    node: ts.SignatureDeclaration,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
  ): void {
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
    const candidates = this.elementByLine.get(`${file.path}\u0000${line}`) ?? []
    const element = this.chooseElement(candidates, node, sourceFile, file.path)
    const callable = this.callable(node, sourceFile, file)
    const callableElement = element !== null && CALLABLE.has(element.type) ? element : null
    if (callableElement === null && ts.isConstructorDeclaration(node)) {
      const owner = this.classOwner(node, sourceFile, file.path)
      if (owner === null || callable === null) return
      this.record(owner, callable, node, sourceFile, file, true)
      return
    }
    if (callableElement !== null) {
      if (callable === null) return
      this.record(
        callableElement,
        callable,
        node,
        sourceFile,
        file,
        ts.isConstructorDeclaration(node),
      )
      return
    }
    if (callable !== null) {
      this.record(null, callable, node, sourceFile, file, false)
    }
  }

  private chooseElement(
    candidates: IrElement[],
    node: ts.SignatureDeclaration,
    sourceFile: ts.SourceFile,
    filePath: string,
  ): IrElement | null {
    const id = this.index.find(filePath, node.getStart(sourceFile))
    if (id !== null) {
      const found = this.byId.get(id)
      if (found !== undefined && this.matches(found, node, sourceFile, filePath)) return found
    }

    return (
      candidates.find((candidate) => this.matches(candidate, node, sourceFile, filePath)) ?? null
    )
  }

  private matches(
    element: IrElement,
    node: ts.SignatureDeclaration,
    sourceFile: ts.SourceFile,
    filePath: string,
  ): boolean {
    if (element.filePath !== filePath) return false
    const start = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
    const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1

    return element.startLine === start && element.endLine === end
  }

  private classOwner(
    node: ts.ConstructorDeclaration,
    sourceFile: ts.SourceFile,
    filePath: string,
  ): IrElement | null {
    let current: ts.Node | undefined = node.parent
    while (current !== undefined) {
      if (ts.isClassDeclaration(current)) {
        const line = sourceFile.getLineAndCharacterOfPosition(current.getStart(sourceFile)).line + 1
        const candidates = this.elementByLine.get(`${filePath}\u0000${line}`) ?? []
        return (
          candidates.find(
            (element) =>
              element.type === "class" &&
              element.startLine === line &&
              element.filePath === filePath,
          ) ?? null
        )
      }
      current = current.parent
    }

    return null
  }

  private record(
    element: IrElement | null,
    callable: IrCallable,
    node: ts.SignatureDeclaration,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
    constructor: boolean,
  ): void {
    const symbolId = constructor
      ? (element?.id ?? callable.symbolId ?? callable.id)
      : (callable.symbolId ?? callable.id)
    const suffix = constructor ? "#constructor" : ""
    const id = `BEH-${symbolId}${suffix}`
    if (this.seen.has(id)) return
    this.seen.add(id)
    const graph = new BehaviorGraph(id, sourceFile, file.path, (expression) =>
      this.resolveCallee(expression),
    )
    const parameters = this.parameters(node, sourceFile, file.path)
    const signature = this.typeScript.checker.getSignatureFromDeclaration(node)
    const returnType =
      signature === undefined ? "" : this.typeScript.checker.typeToString(signature.getReturnType())
    const body = this.body(node)
    const incoming = [graph.node("entry", node, null)]
    let continuations: string[]
    if (body === null) {
      continuations = incoming
    } else if (ts.isBlock(body)) {
      continuations = graph.statements(body.statements, incoming)
    } else {
      continuations = graph.expression(body, incoming)
    }
    const exit = graph.node("exit", node, null)
    for (const source of continuations.length === 0 ? [exit] : continuations) {
      if (source !== exit) graph.edge(source, exit, null)
    }
    const unknowns: string[] = []
    if (graph.limitReached) unknowns.push("behavior node limit reached")
    const unresolved = (element?.calls ?? [])
      .filter((call) => call.state === "unresolved" || call.state === "ambiguous")
      .map((call) => `${call.name} (${call.state})`)
    unknowns.push(...unresolved)
    if (returnType !== "" && graph.returns.length === 0 && body !== null) {
      unknowns.push(`return type ${returnType} has no explicit return statement`)
    }
    this.behaviors.push({
      id,
      symbolId,
      ownerId: callable.ownerId,
      entryPointIds: this.entryPoints
        .filter((entry) => entry.nodeId === symbolId)
        .map((entry) => entry.id)
        .sort(),
      parameters,
      returns: graph.returns,
      throws: graph.throws,
      sideEffects: graph.sideEffects,
      dataAccess: element?.dataAccess ?? this.dataAccess(node, sourceFile),
      externalCalls: (element?.calls ?? [])
        .filter((call) => call.state === "external")
        .map((call) => call.name)
        .sort(),
      nodes: graph.nodes,
      edges: graph.edges,
      tests: callable.scope === "production" ? [] : [file.path],
      unknowns,
      confidence: element?.confidence ?? "observed",
      evidence: graph.evidence,
    })
  }

  private resolveCallee(expression: ts.Expression): string | null {
    const target = ts.isAwaitExpression(expression) ? expression.expression : expression
    if (!ts.isCallExpression(target) && !ts.isNewExpression(target)) return null
    let symbol = this.typeScript.checker.getSymbolAtLocation(target.expression)
    if (symbol === undefined && ts.isPropertyAccessExpression(target.expression)) {
      symbol = this.typeScript.checker.getSymbolAtLocation(target.expression.name)
    }
    if (symbol === undefined) return null
    if ((symbol.flags & ts.SymbolFlags.Alias) !== 0) {
      symbol = this.typeScript.checker.getAliasedSymbol(symbol)
    }
    for (const declaration of symbol.declarations ?? []) {
      const sourceFile = declaration.getSourceFile()
      const absolute = resolvePath(sourceFile.fileName).split("\\").join("/")
      const filePath = this.pathByAbsolute.get(absolute)
      if (filePath === undefined) continue
      const id = this.index.find(filePath, declaration.getStart(sourceFile))
      if (id !== null) return id
    }

    return null
  }

  private callable(
    node: ts.SignatureDeclaration,
    sourceFile: ts.SourceFile,
    file: ScannedFile,
  ): IrCallable | null {
    const start = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
    const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd())
    return (
      this.callableByPosition.get(
        this.positionKey(file.path, start.line + 1, start.character + 1, end.line + 1),
      ) ?? null
    )
  }

  private positionKey(
    filePath: string,
    startLine: number,
    startColumn: number,
    endLine: number,
  ): string {
    return `${filePath}\u0000${startLine}:${startColumn}\u0000${endLine}`
  }

  private dataAccess(node: ts.SignatureDeclaration, sourceFile: ts.SourceFile) {
    const accesses: IrDataAccess[] = []
    const visit = (child: ts.Node): void => {
      accesses.push(...DataAccessClassifier.classify(child, sourceFile))
      ts.forEachChild(child, visit)
    }
    visit(node)
    const seen = new Set<string>()
    return accesses
      .filter((access) => {
        const key = `${access.kind}\u0000${access.channel}\u0000${access.line}\u0000${access.source}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .sort(
        (left, right) =>
          left.line - right.line ||
          left.kind.localeCompare(right.kind) ||
          left.channel.localeCompare(right.channel),
      )
  }

  private body(node: ts.SignatureDeclaration): ts.ConciseBody | null {
    if ("body" in node && node.body !== undefined) return node.body as ts.ConciseBody
    return null
  }

  private parameters(
    node: ts.SignatureDeclaration,
    sourceFile: ts.SourceFile,
    filePath: string,
  ): IrParameter[] {
    return node.parameters.map((parameter) => {
      const type = this.parameterType(parameter)
      return {
        name: parameter.name.getText(sourceFile),
        type,
        optional: parameter.questionToken !== undefined || parameter.initializer !== undefined,
        rest: parameter.dotDotDotToken !== undefined,
        defaultValue:
          parameter.initializer === undefined
            ? null
            : (TypeScriptExpressionNormalizer.expression(
                parameter.initializer,
                sourceFile,
                filePath,
              )?.text ?? null),
      }
    })
  }

  private parameterType(parameter: ts.ParameterDeclaration): string {
    if (parameter.type !== undefined) return parameter.type.getText()
    return this.typeScript.checker.typeToString(
      this.typeScript.checker.getTypeAtLocation(parameter),
    )
  }
}

class BehaviorGraph {
  readonly nodes: IrBehaviorNode[] = []
  readonly edges: IrBehaviorEdge[] = []
  readonly returns: IrExpression[] = []
  readonly throws: IrExpression[] = []
  readonly sideEffects: IrExpression[] = []
  readonly evidence: IrBehaviorNode["anchor"][] = []
  limitReached = false

  constructor(
    private readonly contractId: string,
    private readonly sourceFile: ts.SourceFile,
    private readonly filePath: string,
    private readonly resolveCallee: (expression: ts.Expression) => string | null,
  ) {}

  node(
    kind: IrBehaviorNodeKind,
    source: ts.Node,
    expression: ts.Node | null,
    textValue?: string | null,
    calleeId?: string | null,
  ): string {
    if (this.nodes.length >= MAX_BEHAVIOR_NODES) {
      this.limitReached = true
      if (!this.nodes.some((item) => item.kind === "unknown")) {
        const anchor = TypeScriptExpressionNormalizer.anchor(source, this.sourceFile, this.filePath)
        this.nodes.push({
          id: `${this.contractId}#${this.nodes.length}`,
          kind: "unknown",
          text: null,
          anchor,
        })
      }
      return this.nodes.at(-1)?.id ?? `${this.contractId}#0`
    }
    const text =
      textValue === undefined
        ? expression === null
          ? null
          : this.expressionOf(expression)
        : textValue === null
          ? null
          : TypeScriptExpressionNormalizer.text(textValue, source, this.sourceFile, this.filePath)
    const anchor = TypeScriptExpressionNormalizer.anchor(source, this.sourceFile, this.filePath)
    const id = `${this.contractId}#${this.nodes.length}`
    this.nodes.push({
      id,
      kind,
      text,
      anchor,
      ...(calleeId === undefined ? {} : { calleeId }),
    })
    this.evidence.push(anchor)
    return id
  }

  edge(sourceId: string, targetId: string, label: string | null): void {
    if (sourceId === targetId) return
    if (this.edges.some((edge) => edge.sourceId === sourceId && edge.targetId === targetId)) {
      return
    }
    this.edges.push({ sourceId, targetId, label })
  }

  connect(incoming: string[], target: string, label: string | null = null): void {
    for (const source of incoming) this.edge(source, target, label)
  }

  statements(
    statements: ts.NodeArray<ts.Statement>,
    incoming: string[],
    label: string | null = null,
  ): string[] {
    let current = incoming
    let edgeLabel = label
    for (const statement of statements) {
      current = this.statement(statement, current, edgeLabel)
      edgeLabel = null
    }
    return current
  }

  statement(statement: ts.Statement, incoming: string[], label: string | null = null): string[] {
    if (ts.isBlock(statement)) return this.statements(statement.statements, incoming, label)
    if (ts.isVariableStatement(statement)) {
      let current = incoming
      for (const declaration of statement.declarationList.declarations) {
        const id = this.textNode("declaration", declaration, this.declarationText(declaration))
        this.connect(current, id, label)
        if (declaration.initializer !== undefined) this.effect(declaration.initializer)
        current = [id]
        label = null
      }
      return current
    }
    if (ts.isBreakStatement(statement) || ts.isContinueStatement(statement)) {
      const kind = ts.isBreakStatement(statement) ? "break" : "continue"
      const suffix =
        statement.label === undefined ? "" : ` ${statement.label.getText(this.sourceFile)}`
      const id = this.textNode(kind, statement, `${kind}${suffix}`)
      this.connect(incoming, id, label)
      return []
    }
    if (ts.isExpressionStatement(statement))
      return this.expression(statement.expression, incoming, label)
    if (ts.isReturnStatement(statement)) {
      const value =
        statement.expression === undefined ? null : this.expressionOf(statement.expression)
      if (value !== null) this.returns.push(value)
      const id = this.node("return", statement, statement.expression ?? null)
      this.connect(incoming, id, label)
      return []
    }
    if (ts.isThrowStatement(statement)) {
      const value =
        statement.expression === undefined ? null : this.expressionOf(statement.expression)
      if (value !== null) this.throws.push(value)
      const id = this.node("throw", statement, statement.expression ?? null)
      this.connect(incoming, id, label)
      return []
    }
    if (ts.isIfStatement(statement)) {
      const id = this.node("if", statement, statement.expression)
      this.connect(incoming, id, label)
      const thenValues = this.statement(statement.thenStatement, [id], "true")
      const elseValues =
        statement.elseStatement === undefined
          ? [id]
          : this.statement(statement.elseStatement, [id], "false")
      return [...new Set([...thenValues, ...elseValues])]
    }
    if (ts.isSwitchStatement(statement)) {
      const id = this.node("switch", statement, statement.expression)
      this.connect(incoming, id, label)
      const values: string[] = []
      let hasDefault = false
      let fallthrough: string[] = []
      for (const clause of statement.caseBlock.clauses) {
        const clauseLabel = ts.isDefaultClause(clause)
          ? "default"
          : `case ${this.expressionOf(clause.expression)?.text ?? "unknown"}`
        if (ts.isDefaultClause(clause)) hasDefault = true
        const clauseIncoming = [id, ...fallthrough]
        const clauseValues = this.statements(clause.statements, clauseIncoming, clauseLabel)
        values.push(...clauseValues)
        fallthrough = clause.statements.some((item) => this.terminates(item)) ? [] : clauseValues
      }
      if (!hasDefault) values.push(id)
      return [...new Set(values)]
    }
    if (
      ts.isForStatement(statement) ||
      ts.isForInStatement(statement) ||
      ts.isForOfStatement(statement) ||
      ts.isWhileStatement(statement) ||
      ts.isDoStatement(statement)
    ) {
      const id = this.textNode("loop", statement, this.loopHeader(statement))
      this.connect(incoming, id, label)
      const bodyValues = this.statement(statement.statement, [id], "body")
      for (const source of bodyValues) this.edge(source, id, "repeat")
      return [id]
    }
    if (ts.isTryStatement(statement)) {
      const id = this.textNode("try", statement, "try")
      this.connect(incoming, id, label)
      const tryValues = this.statement(statement.tryBlock, [id], "try")
      const catchValues =
        statement.catchClause === undefined ? [id] : this.catchValues(statement.catchClause, id)
      const finallyValues =
        statement.finallyBlock === undefined
          ? [...tryValues, ...catchValues]
          : this.statement(statement.finallyBlock, [...tryValues, ...catchValues], "finally")
      return [...new Set(finallyValues)]
    }
    const text = this.statementText(statement)
    const id = this.textNode("statement", statement, text === "" ? null : text)
    this.connect(incoming, id, label)
    return [id]
  }

  private catchValues(clause: ts.CatchClause, tryId: string): string[] {
    const binding =
      clause.variableDeclaration === undefined
        ? ""
        : ` (${this.fullText(clause.variableDeclaration)})`
    const catchId = this.textNode("catch", clause, `catch${binding}`)
    this.connect([tryId], catchId, "catch")
    return this.statement(clause.block, [catchId], "catch")
  }

  private textNode(kind: IrBehaviorNodeKind, source: ts.Node, value: string | null): string {
    return this.node(kind, source, null, value)
  }

  private fullText(node: ts.Node): string {
    return node.getText(this.sourceFile).replaceAll(/\s+/g, " ").trim()
  }

  private statementText(node: ts.Node): string {
    const text = this.fullText(node)
    const brace = text.indexOf("{")
    return brace === -1 ? text : text.slice(0, brace).trim()
  }

  private declarationText(declaration: ts.VariableDeclaration): string {
    const name = this.fullText(declaration.name)
    const type = declaration.type === undefined ? "" : `: ${this.fullText(declaration.type)}`
    const initializer =
      declaration.initializer === undefined ? "" : ` = ${this.fullText(declaration.initializer)}`
    return `${name}${type}${initializer}`
  }

  private loopHeader(
    statement:
      ts.ForStatement | ts.ForInStatement | ts.ForOfStatement | ts.WhileStatement | ts.DoStatement,
  ): string {
    if (ts.isForStatement(statement)) {
      const initialization =
        statement.initializer === undefined ? "" : this.fullText(statement.initializer)
      const condition = statement.condition === undefined ? "" : this.fullText(statement.condition)
      const incrementor =
        statement.incrementor === undefined ? "" : this.fullText(statement.incrementor)
      return `for (${initialization}; ${condition}; ${incrementor})`
    }
    if (ts.isForInStatement(statement) || ts.isForOfStatement(statement)) {
      const keyword = ts.isForInStatement(statement) ? "in" : "of"
      return `for (${this.fullText(statement.initializer)} ${keyword} ${this.fullText(statement.expression)})`
    }
    if (ts.isDoStatement(statement)) return `do while (${this.fullText(statement.expression)})`
    return `while (${this.fullText(statement.expression)})`
  }

  private terminates(statement: ts.Statement): boolean {
    if (ts.isBreakStatement(statement) || ts.isContinueStatement(statement)) return true
    if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) return true
    if (ts.isBlock(statement)) return statement.statements.some((item) => this.terminates(item))
    return false
  }

  expression(expression: ts.Expression, incoming: string[], label: string | null = null): string[] {
    const id = this.node(
      this.expressionKind(expression),
      expression,
      expression,
      undefined,
      this.resolveCallee(expression),
    )
    this.connect(incoming, id, label)
    this.effect(expression)
    return [id]
  }

  private effect(expression: ts.Expression): void {
    if (
      ts.isBinaryExpression(expression) &&
      this.isAssignmentOperator(expression.operatorToken.kind)
    ) {
      const value = this.expressionOf(expression)
      if (value !== null) this.sideEffects.push(value)
      return
    }
    if (
      (ts.isPrefixUnaryExpression(expression) || ts.isPostfixUnaryExpression(expression)) &&
      (expression.operator === ts.SyntaxKind.PlusPlusToken ||
        expression.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      const value = this.expressionOf(expression)
      if (value !== null) this.sideEffects.push(value)
    }
  }

  private expressionOf(node: ts.Node): IrExpression | null {
    return TypeScriptExpressionNormalizer.expression(node, this.sourceFile, this.filePath)
  }

  private expressionKind(expression: ts.Expression): IrBehaviorNodeKind {
    if (ts.isAwaitExpression(expression)) return "await"
    if (ts.isCallExpression(expression) || ts.isNewExpression(expression)) return "call"
    const accesses = DataAccessClassifier.classify(expression, this.sourceFile)
    if (accesses.some((access) => access.kind === "write")) return "write"
    if (accesses.some((access) => access.kind === "read")) return "read"
    if (
      ts.isBinaryExpression(expression) &&
      this.isAssignmentOperator(expression.operatorToken.kind)
    ) {
      return "write"
    }
    return "block"
  }

  private isAssignmentOperator(kind: ts.SyntaxKind): boolean {
    return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment
  }
}
