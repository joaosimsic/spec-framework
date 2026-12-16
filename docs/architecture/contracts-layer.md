# Observed contracts

Generated contracts describe public surfaces visible in the repository. They do
not approve compatibility or normative API policy. Type/value definitions and
contract surfaces exist so a reviewer can judge shapes, exports, and
configuration from generated output without opening source; see decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md).

## Sources

- package `exports` and `bin` entries;
- exported TypeScript symbols and signatures;
- observed CLI entry points;
- HTTP routes grouped by route family;
- `*.schema.json` files if present;
- configured contract checks.

## Record shape

```json
{
  "id": "CON-...",
  "kind": "library_api",
  "title": "@spec-framework/cli",
  "owner": "package.json",
  "surface": ["runCheck", "runMap"],
  "evidence": [{ "kind": "source", "file": "src/cli.ts", "line": 1 }],
  "confidence": "observed"
}
```

## Current generated kinds

- `cli`;
- `http_routes`;
- `json_schema`;
- `library_api`;
- `package_exports`;
- `type_definition`;
- `value_definition`.

Route records use surface entries such as `GET /orders`. CLI records keep
package bin entries and observed command names distinct. JSON Schema records
include `$id`, `title`, and `$schema` values when present. `type_definition`
records carry normalized readable definitions for interfaces, type aliases,
enums, and class shapes; `value_definition` records carry exported constants.
Secret-like literals are redacted; raw function bodies are excluded.

## Rules

- Generated contracts are observations used for source-free review, not
  normative declarations.
- Missing or unresolved surfaces become unknowns.
- Type/value definitions carry readable shapes with secrets redacted and never
  embed raw function bodies.
- A contract does not claim backward or forward compatibility unless a
  configured check provides evidence.
- Contract checks are optional external evidence.
- No hand-authored contract sidecar is required.

## Optional exports

Generated contract records can be exported as JSON or Markdown. Exported files
are output only.
