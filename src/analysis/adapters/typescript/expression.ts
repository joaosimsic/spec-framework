import { createHash } from "node:crypto"
import ts from "typescript"
import { SecretRedactor } from "../../../ai/redaction"
import type { IrExpression, IrSourceAnchor } from "../../ir"

const printer = ts.createPrinter({ removeComments: true })

export class TypeScriptExpressionNormalizer {
  static expression(
    node: ts.Node,
    sourceFile: ts.SourceFile,
    filePath: string,
  ): IrExpression | null {
    const text = printer
      .printNode(ts.EmitHint.Unspecified, node, sourceFile)
      .replaceAll(/\s+/g, " ")
      .trim()
    if (text === "") return null
    const redacted = SecretRedactor.redactExpression(text)
    const anchor = this.anchor(node, sourceFile, filePath)

    return {
      text: redacted,
      anchor,
      fingerprint: createHash("sha256").update(redacted, "utf8").digest("hex"),
      redacted: redacted !== text,
    }
  }

  static text(
    value: string,
    node: ts.Node,
    sourceFile: ts.SourceFile,
    filePath: string,
  ): IrExpression | null {
    const normalized = value.replaceAll(/\s+/g, " ").trim()
    if (normalized === "") return null
    const redacted = SecretRedactor.redactExpression(normalized)

    return {
      text: redacted,
      anchor: this.anchor(node, sourceFile, filePath),
      fingerprint: createHash("sha256").update(redacted, "utf8").digest("hex"),
      redacted: redacted !== normalized,
    }
  }

  static anchor(node: ts.Node, sourceFile: ts.SourceFile, filePath: string): IrSourceAnchor {
    const start = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
    const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd())

    return {
      filePath,
      startLine: start.line + 1,
      startColumn: start.character + 1,
      endLine: end.line + 1,
      endColumn: end.character + 1,
    }
  }
}
