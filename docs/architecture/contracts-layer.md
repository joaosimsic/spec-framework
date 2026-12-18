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
carry a readable, deterministically sorted surface: `$id`, `title`, and
`$schema` values when present, plus the top-level type, required fields, and
per-property entries (dotted paths for nested objects) with types, required
markers, `enum`/`const`/`default` values, and array item types. Unparseable,
empty, non-object, or unavailable `*.schema.json` files become `unknown`
records with an explicit unknown instead of being skipped. `type_definition`
records carry normalized readable definitions for interfaces, type aliases,
enums, and class shapes (head plus property, method, and accessor signatures,
never bodies); `value_definition` records carry exported values, including
object- and array-literal initializer shapes that are not truncated at the
first `{`. An empty definition signature becomes an `unknown` record instead
of being dropped. Contract `unknowns` feed the generated spec unknowns.
Secret-like literals are redacted — including quoted keys, secret-named
array items, and nested schema defaults; raw function bodies are excluded.

## Rules

- Generated contracts are observations used for source-free review, not
  normative declarations.
- Missing or unresolved surfaces become unknowns.
- Type/value definitions and JSON Schema surfaces carry readable shapes
  (member names, types, enum values, class members, value shapes, schema
  properties/required/types) with secret-like literals redacted and never
  embed raw function bodies.
- A contract does not claim backward or forward compatibility unless a
  configured check provides evidence.
- Contract checks are optional external evidence.
- No hand-authored contract sidecar is required.

## Optional exports

Generated contract records can be exported as JSON or Markdown. Exported files
are output only.
