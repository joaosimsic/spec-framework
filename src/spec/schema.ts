import Ajv from "ajv"
import { fail, ok, type Result } from "../core/result"
import { GENERATED_SPEC_VERSION, type GeneratedSpec } from "./types"

const CONFIDENCE = ["observed", "inferred", "ambiguous", "unknown"]
const STATUS = ["observed", "inferred", "ambiguous", "unknown"]
const LABEL_ROLE = [
  "SYSTEM",
  "FAMILY",
  "HTTP",
  "CLI",
  "API",
  "APP",
  "JOBS",
  "ENTRY",
  "CAPABILITY",
  "DATA",
  "EXTERNAL",
  "UNCLASSIFIED",
]
const CONCEPTUAL_KIND = [
  "system",
  "subsystem",
  "component",
  "interface",
  "data_store",
  "external_system",
]

const evidence = {
  type: "array",
  items: {
    type: "object",
    required: ["id", "kind", "reference", "file", "line", "hash"],
    properties: {
      id: { type: "string", minLength: 1 },
      kind: { type: "string", minLength: 1 },
      reference: { type: "string" },
      file: { type: "string" },
      line: { type: "integer", minimum: 0 },
      hash: { type: "string" },
    },
    additionalProperties: false,
  },
}

const conceptualElement = {
  type: "object",
  required: [
    "id",
    "type",
    "label",
    "label_role",
    "label_anchor",
    "label_evidence",
    "parent_id",
    "summary",
    "confidence",
    "status",
    "provenance",
    "evidence",
    "entry_points",
    "public_surface",
    "data_access",
    "tests",
    "unknowns",
  ],
  properties: {
    id: { type: "string", minLength: 1 },
    type: { enum: CONCEPTUAL_KIND },
    label: { type: "string", minLength: 1 },
    label_role: { enum: LABEL_ROLE },
    label_anchor: { type: "string", minLength: 1 },
    label_evidence: { type: "array", items: { type: "string" } },
    parent_id: { type: ["string", "null"] },
    summary: { type: "string" },
    confidence: { enum: CONFIDENCE },
    status: { enum: STATUS },
    provenance: { type: "string" },
    evidence: { type: "array", items: { type: "string" } },
    entry_points: { type: "array", items: { type: "string" } },
    public_surface: { type: "array", items: { type: "string" } },
    data_access: {
      type: "array",
      items: {
        type: "object",
        required: ["kind", "channel", "target", "evidence"],
        properties: {
          kind: { enum: ["read", "write"] },
          channel: { type: "string", minLength: 1 },
          target: { type: "string", minLength: 1 },
          evidence: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    },
    tests: { type: "array", items: { type: "string" } },
    unknowns: { type: "array", items: { type: "string" } },
  },
  additionalProperties: false,
}

const relationship = {
  type: "object",
  required: [
    "id",
    "source_id",
    "target_id",
    "type",
    "resolution",
    "confidence",
    "provenance",
    "evidence",
  ],
  properties: {
    id: { type: "string", minLength: 1 },
    source_id: { type: "string", minLength: 1 },
    target_id: { type: "string", minLength: 1 },
    type: { type: "string", minLength: 1 },
    resolution: { type: "string" },
    confidence: { enum: CONFIDENCE },
    provenance: { type: "string" },
    evidence: {
      type: "array",
      items: {
        type: "object",
        required: ["kind", "reference", "file", "line"],
        properties: {
          kind: { type: "string", minLength: 1 },
          reference: { type: "string" },
          file: { type: "string", minLength: 1 },
          line: { type: "integer", minimum: 1 },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
}

const coverage = {
  type: "object",
  required: [
    "mapped",
    "partial",
    "unmapped",
    "unassigned",
    "stale",
    "ambiguous",
    "entry_points_without_sinks",
    "behavior_without_implementation",
    "external_systems",
  ],
  properties: {
    mapped: { type: "array", items: { type: "string" } },
    partial: { type: "array", items: { type: "string" } },
    unmapped: { type: "array", items: { type: "string" } },
    unassigned: { type: "array", items: { type: "string" } },
    stale: { type: "array", items: { type: "string" } },
    ambiguous: { type: "array", items: { type: "string" } },
    entry_points_without_sinks: { type: "array", items: { type: "string" } },
    behavior_without_implementation: { type: "array", items: { type: "string" } },
    external_systems: { type: "array", items: { type: "string" } },
  },
  additionalProperties: false,
}

const mapping = {
  type: "object",
  required: ["id", "conceptual_id", "implementation_id", "confidence", "evidence", "provenance"],
  properties: {
    id: { type: "string", minLength: 1 },
    conceptual_id: { type: "string", minLength: 1 },
    implementation_id: { type: "string", minLength: 1 },
    confidence: { enum: CONFIDENCE },
    evidence: { type: "array", items: { type: "string" } },
    provenance: { type: "string" },
  },
  additionalProperties: false,
}

const hypothesis = {
  type: "object",
  required: [
    "id",
    "conceptual_id",
    "text",
    "evidence",
    "confidence",
    "provider",
    "model",
    "prompt_version",
    "input_hashes",
    "status",
  ],
  properties: {
    id: { type: "string", minLength: 1 },
    conceptual_id: { type: "string", minLength: 1 },
    text: { type: "string", minLength: 1 },
    evidence: {
      type: "array",
      items: {
        type: "object",
        required: ["element_id", "file_path", "line"],
        properties: {
          element_id: { type: "string", minLength: 1 },
          file_path: { type: "string", minLength: 1 },
          line: { type: "integer", minimum: 1 },
        },
        additionalProperties: false,
      },
    },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    provider: { type: "string", minLength: 1 },
    model: { type: "string", minLength: 1 },
    prompt_version: { type: "string", minLength: 1 },
    input_hashes: { type: "array", items: { type: "string" } },
    status: { const: "valid" },
  },
  additionalProperties: false,
}

const sourceAnchor = {
  type: "object",
  required: ["file", "start_line", "start_column", "end_line", "end_column"],
  properties: {
    file: { type: "string", minLength: 1 },
    start_line: { type: "integer", minimum: 1 },
    start_column: { type: "integer", minimum: 1 },
    end_line: { type: "integer", minimum: 1 },
    end_column: { type: "integer", minimum: 1 },
  },
  additionalProperties: false,
}

const behaviorExpression = {
  type: "object",
  required: ["text", "anchor", "fingerprint", "redacted"],
  properties: {
    text: { type: "string" },
    anchor: sourceAnchor,
    fingerprint: { type: "string", minLength: 1 },
    redacted: { type: "boolean" },
  },
  additionalProperties: false,
}

const behaviorParameter = {
  type: "object",
  required: ["name", "type", "optional", "rest", "default_value"],
  properties: {
    name: { type: "string" },
    type: { type: "string" },
    optional: { type: "boolean" },
    rest: { type: "boolean" },
    default_value: { type: ["string", "null"] },
  },
  additionalProperties: false,
}

const behaviorNode = {
  type: "object",
  required: ["id", "kind", "text", "anchor"],
  properties: {
    id: { type: "string", minLength: 1 },
    kind: { type: "string", minLength: 1 },
    text: { anyOf: [behaviorExpression, { type: "null" }] },
    anchor: sourceAnchor,
    callee_id: { type: ["string", "null"] },
  },
  additionalProperties: false,
}

const behaviorEdge = {
  type: "object",
  required: ["source_id", "target_id", "label"],
  properties: {
    source_id: { type: "string", minLength: 1 },
    target_id: { type: "string", minLength: 1 },
    label: { type: ["string", "null"] },
  },
  additionalProperties: false,
}

const behaviorContract = {
  type: "object",
  required: [
    "id",
    "symbol_id",
    "owner",
    "entry_points",
    "parameters",
    "returns",
    "throws",
    "side_effects",
    "data_access",
    "external_calls",
    "nodes",
    "edges",
    "tests",
    "unknowns",
    "confidence",
    "evidence",
  ],
  properties: {
    id: { type: "string", minLength: 1 },
    symbol_id: { type: "string", minLength: 1 },
    owner: { type: ["string", "null"] },
    entry_points: { type: "array", items: { type: "string" } },
    parameters: { type: "array", items: behaviorParameter },
    returns: { type: "array", items: behaviorExpression },
    throws: { type: "array", items: behaviorExpression },
    side_effects: { type: "array", items: behaviorExpression },
    data_access: {
      type: "array",
      items: {
        type: "object",
        required: ["kind", "channel", "target", "evidence"],
        properties: {
          kind: { enum: ["read", "write"] },
          channel: { type: "string", minLength: 1 },
          target: { type: "string", minLength: 1 },
          evidence: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    },
    external_calls: { type: "array", items: { type: "string" } },
    nodes: { type: "array", items: behaviorNode },
    edges: { type: "array", items: behaviorEdge },
    tests: { type: "array", items: { type: "string" } },
    unknowns: { type: "array", items: { type: "string" } },
    confidence: { enum: CONFIDENCE },
    evidence: { type: "array", items: { type: "string" } },
  },
  additionalProperties: false,
}

const SCHEMA = {
  type: "object",
  required: [
    "version",
    "snapshot",
    "project",
    "architecture",
    "implementation",
    "mappings",
    "hypotheses",
    "requirements",
    "behaviors",
    "contracts",
    "verification",
    "flows",
    "findings",
    "evidence",
    "unknowns",
  ],
  properties: {
    version: { const: GENERATED_SPEC_VERSION },
    snapshot: {
      type: "object",
      required: [
        "id",
        "project_id",
        "commit",
        "dirty",
        "analyzer",
        "analyzer_version",
        "schema_version",
      ],
      properties: {
        id: { type: "string", minLength: 1 },
        project_id: { type: "string", minLength: 1 },
        commit: { type: "string" },
        dirty: { type: "boolean" },
        analyzer: { type: "string" },
        analyzer_version: { type: "string" },
        schema_version: { type: "integer", minimum: 1 },
      },
      additionalProperties: false,
    },
    project: {
      type: "object",
      required: ["id", "name", "root", "language"],
      properties: {
        id: { type: "string", minLength: 1 },
        name: { type: "string", minLength: 1 },
        root: { type: "string" },
        language: { type: "string" },
      },
      additionalProperties: false,
    },
    architecture: {
      type: "object",
      required: [
        "system",
        "subsystems",
        "components",
        "interfaces",
        "data_stores",
        "external_systems",
        "relationships",
        "coverage",
      ],
      properties: {
        system: conceptualElement,
        subsystems: { type: "array", items: conceptualElement },
        components: { type: "array", items: conceptualElement },
        interfaces: { type: "array", items: conceptualElement },
        data_stores: { type: "array", items: conceptualElement },
        external_systems: { type: "array", items: conceptualElement },
        relationships: { type: "array", items: relationship },
        coverage,
      },
      additionalProperties: false,
    },
    implementation: {
      type: "object",
      required: ["files", "symbols"],
      properties: {
        files: {
          type: "array",
          items: {
            type: "object",
            required: ["id", "path", "language"],
            properties: {
              id: { type: "string", minLength: 1 },
              path: { type: "string", minLength: 1 },
              language: { type: "string" },
            },
            additionalProperties: false,
          },
        },
        symbols: {
          type: "array",
          items: {
            type: "object",
            required: [
              "id",
              "file_id",
              "type",
              "name",
              "qualified_name",
              "signature",
              "start_line",
              "end_line",
              "visibility",
              "exported",
            ],
            properties: {
              id: { type: "string", minLength: 1 },
              file_id: { type: "string", minLength: 1 },
              type: { type: "string", minLength: 1 },
              name: { type: "string" },
              qualified_name: { type: "string" },
              signature: { type: "string" },
              start_line: { type: "integer", minimum: 1 },
              end_line: { type: "integer", minimum: 1 },
              visibility: { type: "string" },
              exported: { type: "boolean" },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
    mappings: { type: "array", items: mapping },
    hypotheses: { type: "array", items: hypothesis },
    requirements: {
      type: "array",
      items: {
        type: "object",
        required: [
          "id",
          "kind",
          "title",
          "statement",
          "component",
          "entry_point",
          "evidence",
          "confidence",
          "status",
          "unknowns",
        ],
        properties: {
          id: { type: "string", minLength: 1 },
          kind: { enum: ["observed_behavior", "inferred_behavior"] },
          title: { type: "string", minLength: 1 },
          statement: { type: "string" },
          component: { type: ["string", "null"] },
          entry_point: { type: ["string", "null"] },
          evidence: { type: "array", items: { type: "string" } },
          confidence: { enum: CONFIDENCE },
          status: { enum: STATUS },
          unknowns: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    },
    behaviors: {
      type: "array",
      items: behaviorContract,
    },
    contracts: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "kind", "title", "owner", "surface", "evidence", "confidence", "status"],
        properties: {
          id: { type: "string", minLength: 1 },
          kind: { type: "string", minLength: 1 },
          title: { type: "string", minLength: 1 },
          owner: { type: ["string", "null"] },
          surface: { type: "array", items: { type: "string" } },
          evidence: { type: "array", items: { type: "string" } },
          confidence: { enum: CONFIDENCE },
          status: { enum: STATUS },
        },
        additionalProperties: false,
      },
    },
    verification: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "method", "title", "target", "result", "evidence", "confidence", "status"],
        properties: {
          id: { type: "string", minLength: 1 },
          method: { enum: ["compiler", "test", "analysis", "inspection", "external"] },
          title: { type: "string", minLength: 1 },
          target: { type: "string" },
          result: { enum: ["passed", "failed", "unknown"] },
          evidence: { type: "array", items: { type: "string" } },
          confidence: { enum: CONFIDENCE },
          status: { enum: STATUS },
        },
        additionalProperties: false,
      },
    },
    flows: { type: "array" },
    findings: {
      type: "array",
      items: {
        type: "object",
        required: [
          "id",
          "ruleId",
          "family",
          "title",
          "severity",
          "status",
          "affectedElements",
          "evidence",
          "explanation",
          "recommendation",
          "confidence",
        ],
        properties: {
          id: { type: "string", minLength: 1 },
          ruleId: { type: "string", minLength: 1 },
          family: { enum: ["deterministic", "ai_assisted"] },
          title: { type: "string", minLength: 1 },
          severity: { enum: ["error", "warning"] },
          status: { enum: ["open", "confirmed", "rejected", "needs_investigation", "dismissed"] },
          affectedElements: { type: "array", items: { type: "string" } },
          evidence: {
            type: "array",
            items: {
              type: "object",
              required: ["kind", "reference", "file", "line"],
              properties: {
                kind: { type: "string", minLength: 1 },
                reference: { type: "string" },
                file: { type: "string" },
                line: { type: "integer", minimum: 0 },
              },
              additionalProperties: false,
            },
          },
          explanation: { type: "string" },
          recommendation: { type: "string" },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          provider: { type: "string" },
          model: { type: "string" },
          promptVersion: { type: "string" },
          inputHashes: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    },
    evidence,
    unknowns: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "reason", "source", "confidence"],
        properties: {
          id: { type: "string", minLength: 1 },
          reason: { type: "string", minLength: 1 },
          source: { type: "string" },
          confidence: { enum: CONFIDENCE },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
} as const

export class GeneratedSpecValidator {
  private readonly validate = new Ajv({ allErrors: true, strict: false }).compile(SCHEMA)

  check(spec: GeneratedSpec): Result<GeneratedSpec, string> {
    if (!this.validate(spec)) {
      const error = this.validate.errors?.[0]

      return fail(
        error === undefined
          ? "generated spec is invalid"
          : `${error.instancePath} ${error.message}`,
      )
    }
    const grammarError = this.checkLabels(spec)
    if (grammarError !== null) return fail(grammarError)

    return ok(spec)
  }

  checkReferences(spec: GeneratedSpec): Result<GeneratedSpec, string> {
    const conceptual = this.conceptual(spec)
    const ids = new Set(conceptual.map((element) => element.id))
    const implementation = new Set([
      ...spec.implementation.files.map((file) => file.id),
      ...spec.implementation.symbols.map((symbol) => symbol.id),
    ])
    for (const element of conceptual) {
      if (element.parent_id !== null && !ids.has(element.parent_id)) {
        return fail(`missing parent ${element.parent_id}`)
      }
    }
    for (const relationship of spec.architecture.relationships) {
      if (!ids.has(relationship.source_id))
        return fail(`missing relationship source ${relationship.source_id}`)
      if (!ids.has(relationship.target_id))
        return fail(`missing relationship target ${relationship.target_id}`)
    }
    for (const mapping of spec.mappings) {
      if (!ids.has(mapping.conceptual_id))
        return fail(`missing mapping conceptual ${mapping.conceptual_id}`)
      if (!implementation.has(mapping.implementation_id)) {
        return fail(`missing mapping implementation ${mapping.implementation_id}`)
      }
    }
    for (const hypothesis of spec.hypotheses) {
      if (!ids.has(hypothesis.conceptual_id)) {
        return fail(`missing hypothesis conceptual ${hypothesis.conceptual_id}`)
      }
    }
    for (const symbol of spec.implementation.symbols) {
      if (!implementation.has(symbol.file_id)) return fail(`missing symbol file ${symbol.file_id}`)
    }
    for (const record of spec.requirements) {
      if (record.component !== null && !ids.has(record.component)) {
        return fail(`missing behavior component ${record.component}`)
      }
    }
    for (const finding of spec.findings) {
      for (const id of finding.affectedElements) {
        if (!ids.has(id) && !implementation.has(id)) {
          return fail(`missing finding affected element ${id}`)
        }
      }
    }

    return ok(spec)
  }

  conceptual(spec: GeneratedSpec): GeneratedSpec["architecture"]["components"] {
    return [
      spec.architecture.system,
      ...spec.architecture.subsystems,
      ...spec.architecture.components,
      ...spec.architecture.interfaces,
      ...spec.architecture.data_stores,
      ...spec.architecture.external_systems,
    ]
  }

  private checkLabels(spec: GeneratedSpec): string | null {
    for (const element of this.conceptual(spec)) {
      if (element.label.trim() === "") {
        return `label is empty ${element.id}`
      }
      if (element.label_evidence.length === 0) {
        return `label has no evidence ${element.id}`
      }
    }

    return null
  }
}
