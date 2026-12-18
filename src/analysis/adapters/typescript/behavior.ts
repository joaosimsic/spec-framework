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

  private isBoundary(node: ts.Node): boolean {
    return this.isCallable(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node)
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
      if (callable === null) return
      const owner = this.classOwner(node, sourceFile, file.path)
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
      if (ts.isClassDeclaration(current) || ts.isClassExpression(current)) {
        const ownerId = this.index.find(filePath, current.getStart(sourceFile))
        const owner = ownerId === null ? undefined : this.byId.get(ownerId)
        if (owner !== undefined && owner.type === "class") return owner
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
    const symbolId = callable.symbolId ?? callable.id
    const suffix = constructor ? "#constructor" : ""
    const id = `BEH-${symbolId}${suffix}`
    if (this.seen.has(id)) return
    this.seen.add(id)
    const graph = new BehaviorGraph(id, sourceFile, file.path, (expression) =>
      this.callTarget(expression),
    )
    const parameters = this.parameters(node, sourceFile, file.path)
    const signature = this.typeScript.checker.getSignatureFromDeclaration(node)
    const returnType =
      signature === undefined ? "" : this.typeScript.checker.typeToString(signature.getReturnType())
    const body = this.body(node)
    let continuations = [graph.node("entry", node, null)]
    for (const parameter of node.parameters) {
      for (const defaultExpression of graph.defaultExpressions(parameter)) {
        continuations = graph.nested(defaultExpression, continuations).ids
      }
    }
    if (body !== null && ts.isBlock(body)) {
      continuations = graph.statements(body.statements, continuations)
    }
    if (body !== null && !ts.isBlock(body)) {
      const conciseReturn = TypeScriptExpressionNormalizer.expression(body, sourceFile, file.path)
      if (conciseReturn !== null) graph.returns.push(conciseReturn)
      continuations = graph.expression(body, continuations)
    }
    const exit = graph.node("exit", node, null)
    for (const source of continuations.length === 0 ? [exit] : continuations) {
      if (source !== exit) graph.edge(source, exit, null)
    }
    const unknowns: string[] = [...graph.unknowns]
    if (graph.limitReached) unknowns.push("behavior node limit reached")
    if (body === null) unknowns.push("callable body is missing")
    for (const unresolvedCall of graph.unresolvedCalls) {
      unknowns.push(`unresolved call: ${unresolvedCall}`)
    }
    const unresolved = (element?.calls ?? [])
      .filter((call) => call.state === "unresolved" || call.state === "ambiguous")
      .map((call) => `${call.name} (${call.state})`)
    unknowns.push(...unresolved)
    if (returnType !== "" && graph.returns.length === 0 && body !== null) {
      unknowns.push(`return type ${returnType} has no explicit return statement`)
    }
    const externalCalls = [
      ...new Set([
        ...(element?.calls ?? [])
          .filter((call) => call.state === "external")
          .map((call) => call.name),
        ...graph.externalCalls,
      ]),
    ].sort()
    this.behaviors.push({
      id,
      symbolId,
      ownerId: callable.ownerId ?? element?.parentId ?? null,
      entryPointIds: this.entryPoints
        .filter((entry) => entry.nodeId === symbolId)
        .map((entry) => entry.id)
        .sort(),
      parameters,
      returns: graph.returns,
      throws: graph.throws,
      sideEffects: graph.sideEffects,
      dataAccess: this.dataAccess(node, sourceFile),
      externalCalls,
      nodes: graph.nodes,
      edges: graph.edges,
      tests: callable.scope === "production" ? [] : [file.path],
      unknowns: [...new Set(unknowns)],
      confidence: element?.confidence ?? "observed",
      evidence: graph.evidence,
    })
  }

  private callTarget(expression: ts.Expression): { calleeId: string | null; external: boolean } {
    const target = ts.isAwaitExpression(expression) ? expression.expression : expression
    if (!ts.isCallExpression(target) && !ts.isNewExpression(target)) {
      return { calleeId: null, external: false }
    }
    let symbol = this.typeScript.checker.getSymbolAtLocation(target.expression)
    if (symbol === undefined && ts.isPropertyAccessExpression(target.expression)) {
      symbol = this.typeScript.checker.getSymbolAtLocation(target.expression.name)
    }
    if (symbol === undefined) return { calleeId: null, external: false }
    if ((symbol.flags & ts.SymbolFlags.Alias) !== 0) {
      symbol = this.typeScript.checker.getAliasedSymbol(symbol)
    }
    for (const declaration of symbol.declarations ?? []) {
      const sourceFile = declaration.getSourceFile()
      const absolute = resolvePath(sourceFile.fileName).split("\\").join("/")
      const filePath = this.pathByAbsolute.get(absolute)
      if (filePath === undefined) continue
      const id = this.index.find(filePath, declaration.getStart(sourceFile))
      if (id !== null) return { calleeId: id, external: false }
    }

    return { calleeId: null, external: true }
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
      ts.forEachChild(child, (grandchild) => {
        if (this.isBoundary(grandchild)) return
        visit(grandchild)
      })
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

interface CallTarget {
  calleeId: string | null
  external: boolean
}

interface NestedScan {
  ids: string[]
  emitted: boolean
}

class BehaviorGraph {
  readonly nodes: IrBehaviorNode[] = []
  readonly edges: IrBehaviorEdge[] = []
  readonly returns: IrExpression[] = []
  readonly throws: IrExpression[] = []
  readonly sideEffects: IrExpression[] = []
  readonly evidence: IrBehaviorNode["anchor"][] = []
  readonly unknowns: string[] = []
  readonly unresolvedCalls: string[] = []
  readonly externalCalls: string[] = []
  private readonly sideEffectKeys = new Set<string>()
  limitReached = false

  constructor(
    private readonly contractId: string,
    private readonly sourceFile: ts.SourceFile,
    private readonly filePath: string,
    private readonly resolveTarget: (expression: ts.Expression) => CallTarget,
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

  defaultExpressions(parameter: ts.ParameterDeclaration): ts.Expression[] {
    const expressions: ts.Expression[] = []
    if (parameter.initializer !== undefined) expressions.push(parameter.initializer)
    expressions.push(...this.bindingDefaults(parameter.name))
    return expressions
  }

  bindingDefaults(name: ts.BindingName): ts.Expression[] {
    const expressions: ts.Expression[] = []
    const visit = (bindingName: ts.BindingName): void => {
      if (!ts.isObjectBindingPattern(bindingName) && !ts.isArrayBindingPattern(bindingName)) {
        return
      }
      for (const bindingElement of bindingName.elements) {
        if (!ts.isBindingElement(bindingElement)) continue
        if (bindingElement.initializer !== undefined) {
          expressions.push(bindingElement.initializer)
        }
        visit(bindingElement.name)
      }
    }
    visit(name)
    return expressions
  }

  nested(expression: ts.Node, incoming: string[], label: string | null = null): NestedScan {
    const effectful: ts.Expression[] = []
    this.collectEffectful(expression, effectful)
    let current = incoming
    let emitted = false
    for (const item of effectful) {
      const id = this.effectNode(item)
      this.connect(current, id, emitted ? null : label)
      emitted = true
      current = [id]
    }
    return { ids: current, emitted }
  }

  private collectEffectful(node: ts.Node, effectful: ts.Expression[]): void {
    if (this.isBoundary(node)) return
    ts.forEachChild(node, (child) => this.collectEffectful(child, effectful))
    if (this.isEffectful(node)) effectful.push(node)
  }

  private isEffectful(node: ts.Node): node is ts.Expression {
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) return true
    if (ts.isAwaitExpression(node)) return true
    if (ts.isBinaryExpression(node)) return this.isAssignmentOperator(node.operatorToken.kind)
    if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
      return (
        node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken
      )
    }
    return false
  }

  private isBoundary(node: ts.Node): boolean {
    return (
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isConstructorDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) ||
      ts.isClassDeclaration(node) ||
      ts.isClassExpression(node)
    )
  }

  private effectNode(expression: ts.Expression): string {
    if (ts.isCallExpression(expression) || ts.isNewExpression(expression)) {
      return this.callNode(expression)
    }
    if (ts.isAwaitExpression(expression)) return this.node("await", expression, expression)
    this.recordSideEffect(expression)
    return this.node("write", expression, expression)
  }

  private callNode(expression: ts.CallExpression | ts.NewExpression): string {
    const target = this.resolveTarget(expression)
    const calleeText = expression.expression.getText(this.sourceFile).trim()
    if (target.external && calleeText !== "") this.externalCalls.push(calleeText)
    if (!target.external && target.calleeId === null) {
      const text = this.expressionOf(expression)
      if (text !== null) this.unresolvedCalls.push(text.text)
    }
    return this.node("call", expression, expression, undefined, target.calleeId)
  }

  private recordSideEffect(expression: ts.Expression): void {
    const value = this.expressionOf(expression)
    if (value === null) return
    const key = `${value.fingerprint}\u0000${value.anchor.startLine}:${value.anchor.startColumn}`
    if (this.sideEffectKeys.has(key)) return
    this.sideEffectKeys.add(key)
    this.sideEffects.push(value)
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
      let declarationLabel = label
      for (const declaration of statement.declarationList.declarations) {
        const expressions: ts.Expression[] = []
        if (declaration.initializer !== undefined) expressions.push(declaration.initializer)
        expressions.push(...this.bindingDefaults(declaration.name))
        for (const item of expressions) {
          const scanned = this.nested(item, current, declarationLabel)
          current = scanned.ids
          if (scanned.emitted) declarationLabel = null
        }
        const id = this.textNode("declaration", declaration, this.declarationText(declaration))
        this.connect(current, id, declarationLabel)
        current = [id]
        declarationLabel = null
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
      let current = incoming
      let returnLabel = label
      if (statement.expression !== undefined) {
        const scanned = this.nested(statement.expression, current, returnLabel)
        current = scanned.ids
        if (scanned.emitted) returnLabel = null
      }
      const id = this.node("return", statement, statement.expression ?? null)
      this.connect(current, id, returnLabel)
      return []
    }
    if (ts.isThrowStatement(statement)) {
      const value =
        statement.expression === undefined ? null : this.expressionOf(statement.expression)
      if (value !== null) this.throws.push(value)
      let current = incoming
      let throwLabel = label
      if (statement.expression !== undefined) {
        const scanned = this.nested(statement.expression, current, throwLabel)
        current = scanned.ids
        if (scanned.emitted) throwLabel = null
      }
      const id = this.node("throw", statement, statement.expression ?? null)
      this.connect(current, id, throwLabel)
      return []
    }
    if (ts.isIfStatement(statement)) {
      const scanned = this.nested(statement.expression, incoming, label)
      const id = this.node("if", statement, statement.expression)
      this.connect(scanned.ids, id, scanned.emitted ? null : label)
      const thenValues = this.statement(statement.thenStatement, [id], "true")
      const elseValues =
        statement.elseStatement === undefined
          ? [id]
          : this.statement(statement.elseStatement, [id], "false")
      return [...new Set([...thenValues, ...elseValues])]
    }
    if (ts.isSwitchStatement(statement)) {
      const scanned = this.nested(statement.expression, incoming, label)
      const id = this.node("switch", statement, statement.expression)
      this.connect(scanned.ids, id, scanned.emitted ? null : label)
      const values: string[] = []
      let hasDefault = false
      let fallthrough: string[] = []
      let pendingCaseLabels: string[] = []
      let pendingClauseNode: ts.Node | null = null
      for (const clause of statement.caseBlock.clauses) {
        const clauseLabel = ts.isDefaultClause(clause)
          ? "default"
          : `case ${this.expressionOf(clause.expression)?.text ?? "unknown"}`
        if (ts.isDefaultClause(clause)) hasDefault = true
        const clauseIncoming = [id, ...fallthrough]
        const combinedLabel = [...pendingCaseLabels, clauseLabel].join(", ")
        let clauseStart = clauseIncoming
        let effectiveLabel: string | null = combinedLabel
        let labelEmitted = false
        if (!ts.isDefaultClause(clause)) {
          const clauseScan = this.nested(clause.expression, clauseIncoming, combinedLabel)
          clauseStart = clauseScan.ids
          if (clauseScan.emitted) {
            effectiveLabel = null
            labelEmitted = true
          }
        }
        if (clause.statements.length === 0) {
          if (labelEmitted) pendingCaseLabels = []
          if (!labelEmitted) pendingCaseLabels.push(clauseLabel)
          pendingClauseNode = clause
          fallthrough = clauseStart
          continue
        }
        pendingCaseLabels = []
        pendingClauseNode = null
        const clauseValues = this.statements(clause.statements, clauseStart, effectiveLabel)
        values.push(...clauseValues)
        fallthrough = clause.statements.some((item) => this.terminates(item)) ? [] : clauseValues
      }
      if (pendingCaseLabels.length > 0 && pendingClauseNode !== null) {
        const combinedLabel = pendingCaseLabels.join(", ")
        const caseNodeId = this.textNode(
          "statement",
          pendingClauseNode,
          `${combinedLabel}: no statements`,
        )
        this.connect([id], caseNodeId, combinedLabel)
        values.push(caseNodeId)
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
      let current = incoming
      let loopLabel = label
      for (const item of this.loopExpressions(statement)) {
        const scanned = this.nested(item, current, loopLabel)
        current = scanned.ids
        if (scanned.emitted) loopLabel = null
      }
      const id = this.textNode("loop", statement, this.loopHeader(statement))
      this.connect(current, id, loopLabel)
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
    if (ts.isLabeledStatement(statement)) {
      return this.statement(statement.statement, incoming, label)
    }
    if (ts.isWithStatement(statement)) {
      const scanned = this.nested(statement.expression, incoming, label)
      return this.statement(statement.statement, scanned.ids, scanned.emitted ? null : label)
    }
    const text = this.statementText(statement)
    if (this.fullText(statement).length > text.length) {
      this.unknowns.push(`truncated statement: ${ts.SyntaxKind[statement.kind]}`)
    }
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

  private loopExpressions(
    statement:
      ts.ForStatement | ts.ForInStatement | ts.ForOfStatement | ts.WhileStatement | ts.DoStatement,
  ): ts.Node[] {
    const expressions: ts.Node[] = []
    if (ts.isForStatement(statement)) {
      if (statement.initializer !== undefined) expressions.push(statement.initializer)
      if (statement.condition !== undefined) expressions.push(statement.condition)
      if (statement.incrementor !== undefined) expressions.push(statement.incrementor)
      return expressions
    }
    if (ts.isForInStatement(statement) || ts.isForOfStatement(statement)) {
      expressions.push(statement.initializer, statement.expression)
      return expressions
    }
    expressions.push(statement.expression)
    return expressions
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
    const scanned = this.nested(expression, incoming, label)
    if (scanned.emitted) return scanned.ids
    const id = this.node(this.expressionKind(expression), expression, expression)
    this.connect(incoming, id, label)
    return [id]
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
