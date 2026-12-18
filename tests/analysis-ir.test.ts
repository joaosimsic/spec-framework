import { describe, expect, test } from "bun:test"
import {
  IR_VERSION,
  IrIdentity,
  type IrBehaviorContract,
  type IrSnapshot,
} from "../src/analysis/ir"
import { IrValidator } from "../src/analysis/ir-validator"

function behaviorContract(calleeId: string | null): IrBehaviorContract {
  const anchor = {
    filePath: "src/a.ts",
    startLine: 1,
    startColumn: 1,
    endLine: 1,
    endColumn: 10,
  }
  return {
    id: "BEH-SYM-src/a.ts#a",
    symbolId: "SYM-src/a.ts#a",
    ownerId: null,
    entryPointIds: [],
    parameters: [],
    returns: [],
    throws: [],
    sideEffects: [],
    dataAccess: [],
    externalCalls: [],
    nodes: [
      { id: "BEH-SYM-src/a.ts#a#0", kind: "entry", text: null, anchor },
      { id: "BEH-SYM-src/a.ts#a#1", kind: "call", text: null, anchor, calleeId },
      { id: "BEH-SYM-src/a.ts#a#2", kind: "exit", text: null, anchor },
    ],
    edges: [
      { sourceId: "BEH-SYM-src/a.ts#a#0", targetId: "BEH-SYM-src/a.ts#a#1", label: null },
      { sourceId: "BEH-SYM-src/a.ts#a#1", targetId: "BEH-SYM-src/a.ts#a#2", label: null },
    ],
    tests: [],
    unknowns: [],
    confidence: "observed",
    evidence: [anchor],
  }
}

function callableSnapshot(behaviors: IrBehaviorContract[]): IrSnapshot {
  return {
    version: IR_VERSION,
    elements: [
      {
        id: "FILE-src/a.ts",
        type: "module",
        language: "typescript",
        name: "src/a.ts",
        qualifiedName: "src/a.ts",
        filePath: "src/a.ts",
        startLine: 1,
        endLine: 10,
        parentId: null,
        signature: "src/a.ts",
        visibility: "internal",
        exported: false,
        references: [],
        calls: [],
        imports: [],
        inheritance: [],
        dataAccess: [],
        confidence: "observed",
        provenance: "test",
      },
      {
        id: "SYM-src/a.ts#a",
        type: "function",
        language: "typescript",
        name: "a",
        qualifiedName: "a",
        filePath: "src/a.ts",
        startLine: 2,
        endLine: 4,
        parentId: "FILE-src/a.ts",
        signature: "function a()",
        visibility: "public",
        exported: true,
        references: [],
        calls: [],
        imports: [],
        inheritance: [],
        dataAccess: [],
        confidence: "observed",
        provenance: "test",
      },
    ],
    relationships: [],
    entryPoints: [],
    findings: [],
    callables: [
      {
        id: "SYM-src/a.ts#a",
        symbolId: "SYM-src/a.ts#a",
        ownerId: null,
        name: "a",
        qualifiedName: "a",
        kind: "function",
        scope: "production",
        filePath: "src/a.ts",
        startLine: 2,
        startColumn: 1,
        endLine: 4,
        endColumn: 1,
      },
    ],
    behaviors,
    boundaries: { endpoints: [], crossings: [] },
    lineage: { nodes: [], paths: [] },
  }
}

describe("analysis IR", () => {
  test("keeps identity independent of line numbers", () => {
    expect(IrIdentity.symbol("src/orders.ts", "Orders.submit")).toBe(
      "SYM-src/orders.ts#Orders.submit",
    )
    expect(IrIdentity.file("src/orders.ts")).toBe("FILE-src/orders.ts")
    expect(IrIdentity.entry("cli", "bin/spec.ts")).toBe("ENTRY-cli-bin/spec.ts")
  })

  test("rejects relationships and parents that do not exist", () => {
    const snapshot: IrSnapshot = {
      version: IR_VERSION,
      elements: [
        {
          id: "SYM-a",
          type: "function",
          language: "typescript",
          name: "a",
          qualifiedName: "a",
          filePath: "src/a.ts",
          startLine: 1,
          endLine: 1,
          parentId: "FILE-missing",
          signature: "function a()",
          visibility: "public",
          exported: true,
          references: [],
          calls: [],
          imports: [],
          inheritance: [],
          dataAccess: [],
          confidence: "observed",
          provenance: "test",
        },
      ],
      relationships: [],
      entryPoints: [],
      findings: [],
      callables: [],
      behaviors: [],
      boundaries: { endpoints: [], crossings: [] },
      lineage: { nodes: [], paths: [] },
    }
    const [validated, validationError] = IrValidator.validate(snapshot)
    expect(validated).toBeNull()
    expect(validationError).toContain("parent")
  })

  test("rejects a callable without a behavior contract", () => {
    const [validated, validationError] = IrValidator.validate(callableSnapshot([]))
    expect(validated).toBeNull()
    expect(validationError).toContain("behavior parity")
  })

  test("rejects a behavior call node with a dangling callee", () => {
    const [validated, validationError] = IrValidator.validate(
      callableSnapshot([behaviorContract("SYM-missing")]),
    )
    expect(validated).toBeNull()
    expect(validationError).toContain("callee does not exist")
  })

  test("accepts a callable with one contract and a resolved callee", () => {
    const [validated, validationError] = IrValidator.validate(
      callableSnapshot([behaviorContract("SYM-src/a.ts#a")]),
    )
    expect(validationError).toBeNull()
    expect(validated).not.toBeNull()
  })
})
