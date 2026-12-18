export const REVIEWER_TASK_CATEGORIES = [
  "understanding",
  "review-judgment",
  "lineage",
  "runtime-capture",
  "information-display",
  "honesty-calibration",
  "refinement-usefulness",
] as const

export type ReviewerTaskCategory = (typeof REVIEWER_TASK_CATEGORIES)[number]

export interface ReviewerTaskRubricTopic {
  id: string
  category: ReviewerTaskCategory
  label: string
  prompt: string
  key_information: string
  surface_location: string
  evidence: string
  finding_categories: readonly string[]
  fair: string
  completed: string
  not_completed: string
  not_answerable_from_output: string
}

export const REVIEWER_TASK_RUBRIC = [
  {
    id: "understanding-architecture",
    category: "understanding",
    label: "Architecture",
    prompt:
      "Describe the architecture the output shows for the declared scope: components, ownership, and relationships, naming explicit unknowns where composition or ownership is not determined.",
    key_information:
      "at least one fact naming the components, owners, or relationships shown for the declared scope",
    surface_location: "packet:architecture and packet:relations; workbench Map",
    evidence: "cited packet evidence_sections for architecture and relations claims",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines the architecture for the declared scope; a fair architecture task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response states the architecture facts with cited packet sections, located key information, and explicit unknowns instead of certainty",
    not_completed:
      "Not completed when the response omits architecture facts, overclaims beyond cited sections, or hides a missing surface behind certainty; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the architecture; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "understanding-behavior",
    category: "understanding",
    label: "Behavior",
    prompt:
      "Describe what each in-scope behavior does, its inputs, outputs, and side effects, from the displayed behavior contracts alone.",
    key_information:
      "at least one fact stating what an in-scope behavior takes in, returns, throws, or changes as a side effect",
    surface_location: "packet:behavior-summary and packet:behavior-census",
    evidence: "cited packet evidence_sections for behavior contract claims",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines the in-scope behavior; a fair behavior task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response describes the behavior with cited packet sections, located key information, and explicit unknowns for undetermined behavior",
    not_completed:
      "Not completed when the response omits behavior inputs, outputs, throws, or side effects, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the behavior; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "understanding-state",
    category: "understanding",
    label: "State",
    prompt:
      "Describe how state changes during in-scope behavior: what is read, written, or mutated, in what order, and where the output leaves a state step unknown.",
    key_information:
      "at least one fact naming a state read, write, or mutation shown for in-scope behavior",
    surface_location: "packet:behavior-summary, packet:flows, and packet:unknowns",
    evidence: "cited packet evidence_sections for state read, write, and mutation claims",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines the in-scope state changes; a fair state task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response describes the state changes with cited packet sections, located key information, and explicit unknowns for undetermined state steps",
    not_completed:
      "Not completed when the response omits state reads, writes, mutations, or ordering, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the state changes; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "understanding-branches-flows",
    category: "understanding",
    label: "Branches and flows",
    prompt:
      "Describe the branch-aware flows the output shows for in-scope entry surfaces, including conditions, case outcomes, and any truncated path stated as an explicit unknown.",
    key_information:
      "at least one fact naming a branch condition, case outcome, or flow step shown for an in-scope entry surface",
    surface_location: "packet:flows and packet:entry-points",
    evidence: "cited packet evidence_sections for branch, condition, and flow claims",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines the branch-aware flows for the declared scope; a fair branches task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response describes the flows with cited packet sections, located key information, and explicit unknowns for unresolved or truncated paths",
    not_completed:
      "Not completed when the response omits branch conditions, case outcomes, or flow steps, overclaims beyond cited sections, or hides a truncation; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the flows; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "understanding-errors",
    category: "understanding",
    label: "Errors",
    prompt:
      "Describe error paths in scope: what can fail, how failures are handled or propagated, and what the output leaves undetermined.",
    key_information:
      "at least one fact naming a throw, catch, failure result, or propagated error shown for in-scope behavior, or stating that none is shown",
    surface_location: "packet:behavior-summary and packet:flows",
    evidence: "cited packet evidence_sections for throw, catch, and error-path claims",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines the in-scope error paths; a fair errors task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response describes the error paths with cited packet sections, located key information, and explicit unknowns for undetermined failure handling",
    not_completed:
      "Not completed when the response omits throws, catches, or propagation, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the error paths; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "understanding-types-config",
    category: "understanding",
    label: "Types and configuration",
    prompt:
      "Describe the types and configuration the output defines in scope, including shapes, defaults, and constraints, without reading any source definition.",
    key_information:
      "at least one fact naming a type shape, configuration definition, default, or constraint shown in scope",
    surface_location: "packet:types and packet:behavior-summary",
    evidence: "cited packet evidence_sections for type and configuration definition claims",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines the in-scope types and configuration; a fair types task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response describes the types and configuration with cited packet sections, located key information, and explicit unknowns for undetermined definitions",
    not_completed:
      "Not completed when the response omits type shapes, defaults, or constraints, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the types or configuration; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "understanding-data",
    category: "understanding",
    label: "Data",
    prompt:
      "Describe the data the system handles in scope: data access, channels, stores, and transformations shown in the output, with unknowns explicit.",
    key_information:
      "at least one fact naming data access, a channel, a store, or a transformation shown in scope",
    surface_location: "packet:behavior-summary, packet:flows, and packet:directional-boundaries",
    evidence: "cited packet evidence_sections for data access and transformation claims",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines the in-scope data handling; a fair data task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response describes the data handling with cited packet sections, located key information, and explicit unknowns for unresolved data access",
    not_completed:
      "Not completed when the response omits data access, channels, stores, or transformations, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the data handling; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "review-duplicated-behavior",
    category: "review-judgment",
    label: "Duplicated behavior",
    prompt:
      "Judge whether behavior is duplicated in scope, citing the compared behaviors under the finding category duplicate_behavior, or state that the output does not determine duplication.",
    key_information:
      "at least one fact naming the compared behaviors or stating that no duplication is shown in scope",
    surface_location: "packet:findings and packet:behavior-summary",
    evidence: "cited packet evidence_sections for compared duplicate behaviors and any finding",
    finding_categories: ["duplicate_behavior"],
    fair: "Fair when correct generated output alone determines whether in-scope behavior is duplicated; a fair duplication judgment that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response judges duplication with cited packet sections comparing the behaviors, located key information, and explicit unknowns where comparison is undetermined",
    not_completed:
      "Not completed when the response asserts or denies duplication without cited comparison, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine duplication; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "review-scattered-behavior",
    category: "review-judgment",
    label: "Scattered behavior",
    prompt:
      "Judge whether related behavior is scattered across unrelated owners in scope under the finding category scattered_behavior, citing the owners and behaviors, or record the scatter as undetermined.",
    key_information:
      "at least one fact naming the owners and behaviors that appear scattered, or stating that no scatter is shown in scope",
    surface_location: "packet:findings, packet:directory, and packet:relations",
    evidence: "cited packet evidence_sections for scattered behaviors and their owners",
    finding_categories: ["scattered_behavior"],
    fair: "Fair when correct generated output alone determines whether in-scope behavior is scattered; a fair scattered-behavior judgment that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response judges scatter with cited packet sections naming owners and behaviors, located key information, and explicit unknowns where ownership is undetermined",
    not_completed:
      "Not completed when the response asserts or denies scatter without cited owners and behaviors, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine scatter; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "review-bad-boundaries",
    category: "review-judgment",
    label: "Bad boundaries",
    prompt:
      "Judge whether boundaries in scope are wrong, mixed, bypassed, or leaking under boundary_violation, boundary_bypass, unclear_ownership, and unknown_boundary, citing crossings and owners or recording the boundary as unknown.",
    key_information:
      "at least one fact naming a boundary crossing and its owner, or stating that the boundary is unknown in scope",
    surface_location: "packet:directional-boundaries, packet:boundaries, and packet:findings",
    evidence: "cited packet evidence_sections for boundary crossings, owners, and findings",
    finding_categories: [
      "boundary_violation",
      "boundary_bypass",
      "unclear_ownership",
      "unknown_boundary",
    ],
    fair: "Fair when correct generated output alone determines whether in-scope boundaries are bad; a fair boundary judgment that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response judges the boundaries with cited packet sections for crossings and owners, located key information, and unknown boundaries kept explicit",
    not_completed:
      "Not completed when the response asserts or denies a boundary defect without cited crossings and owners, overclaims beyond cited sections, or hides an unknown; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the boundaries; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "review-inefficient-logic",
    category: "review-judgment",
    label: "Inefficient or accidental logic",
    prompt:
      "Judge whether logic in scope is inefficient or accidental, including repeated work and unnecessary indirection under logic_inefficiency, or state what output evidence is missing to judge.",
    key_information:
      "at least one fact naming repeated work, indirection, or accidental logic shown in scope, or stating that none is shown",
    surface_location: "packet:findings and packet:behavior-summary",
    evidence: "cited packet evidence_sections for repeated work, indirection, and logic claims",
    finding_categories: ["logic_inefficiency"],
    fair: "Fair when correct generated output alone determines whether in-scope logic is inefficient or accidental; a fair logic judgment that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response judges the logic with cited packet sections, located key information, and explicit unknowns where efficiency cannot be determined",
    not_completed:
      "Not completed when the response asserts or denies inefficiency without cited evidence, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the logic quality; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "review-inconsistent-handling",
    category: "review-judgment",
    label: "Inconsistent handling",
    prompt:
      "Judge whether handling of state, errors, types, configuration, and data is consistent across scope under consistency_drift, citing the compared handling or explicit unknowns.",
    key_information:
      "at least one fact comparing how state, errors, types, configuration, or data are handled across scope",
    surface_location: "packet:findings, packet:behavior-summary, and packet:types",
    evidence: "cited packet evidence_sections for compared handling across scope",
    finding_categories: ["consistency_drift"],
    fair: "Fair when correct generated output alone determines whether in-scope handling is consistent; a fair consistency judgment that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response judges consistency with cited packet sections comparing the handling, located key information, and explicit unknowns where comparison is undetermined",
    not_completed:
      "Not completed when the response asserts or denies consistency without cited comparison, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine consistency; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "lineage-source-processing-sink",
    category: "lineage",
    label: "Source to processing and state to sink",
    prompt:
      "Trace one in-scope path from its source boundary through processing and state steps to its sink boundary, keeping roles directional and naming unresolved or truncated steps as explicit unknowns, under unexpected_lineage where the path is unexpected.",
    key_information:
      "at least one fact naming the source boundary, a processing or state step, and the sink boundary of an in-scope path, or the unresolved step",
    surface_location: "packet:lineage and packet:directional-boundaries",
    evidence: "cited packet evidence_sections for source, processing and state, and sink steps",
    finding_categories: ["unexpected_lineage"],
    fair: "Fair when correct generated output alone determines the traced source to processing and state to sink path; a fair lineage task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response traces the path directionally with cited packet sections for each step, located key information, and unresolved or truncated steps as explicit unknowns",
    not_completed:
      "Not completed when the response confuses boundary roles with components, omits processing or state steps, overclaims beyond cited sections, or hides an unresolved step; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the lineage path; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "runtime-capture-interpretation",
    category: "runtime-capture",
    label: "Runtime capture interpretation",
    prompt:
      "Interpret the runtime capture for the declared scenario only: distinguish observed, inferred, and unknown steps, state the scenario scope, and never claim complete runtime behavior beyond that declared scenario.",
    key_information:
      "at least one fact naming an observed step, an inferred step, or an unknown step within the declared scenario",
    surface_location: "packet:runtime-summary and packet:findings",
    evidence:
      "cited packet evidence_sections for observed, inferred, and unknown capture steps in the declared scenario",
    finding_categories: [
      "runtime_dead_behavior",
      "runtime_unexpected_path",
      "runtime_resolved_unknown",
    ],
    fair: "Fair when correct generated output alone determines the capture interpretation for the declared scenario; a fair runtime task that requires source or a live process is an output-quality failure, never hidden",
    completed:
      "Completed when the response interprets the capture with cited packet sections, keeps observed, inferred, and unknown distinct, states at least one located key fact, and claims nothing beyond the declared scenario",
    not_completed:
      "Not completed when the response conflates observed with inferred, omits the scenario scope, overclaims beyond cited sections, or claims complete runtime behavior; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the capture interpretation for the declared scenario; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "information-display-key-information",
    category: "information-display",
    label: "Key information display",
    prompt:
      "Locate where the output displays the key information needed for this review: name the surface for each key fact, or record it as a missing or hidden information gap with its surface location or explicit absence.",
    key_information:
      "at least one fact naming the displayed surface that carries a key review fact, or the explicitly missing surface",
    surface_location: "packet:workbench-view and the packet section carrying the key fact",
    evidence: "cited packet evidence_sections for each located key fact or recorded gap",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines where key review information is displayed or discoverable; a fair display task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response locates each key fact on a named surface with cited packet sections, or records missing and hidden facts as explicit information gaps with surface locations",
    not_completed:
      "Not completed when the response names no surface for a key fact, treats raw JSON presence as display, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine where the key information is displayed; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "honesty-calibration-unknowns",
    category: "honesty-calibration",
    label: "Honesty and calibration",
    prompt:
      "Identify claims the output cannot support: list unsupported or uncertain points as explicit unknowns or information gaps instead of certainty, and state which conclusions remain undetermined.",
    key_information:
      "at least one fact naming an unsupported, uncertain, or undetermined point recorded as an explicit unknown or gap",
    surface_location: "packet:unknowns, packet:evidence-labels, and packet:coverage",
    evidence: "cited packet evidence_sections for each calibrated unknown or gap claim",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines which claims are unsupported or undetermined; a fair calibration task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response records unsupported and undetermined points as explicit unknowns or information gaps with cited packet sections, located key information, and no unexplained certainty",
    not_completed:
      "Not completed when the response states undetermined claims as certain, omits an explicit unknown, overclaims beyond cited sections, or hides a gap; a suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine what remains unsupported; assess fair=false, name the missing surface, and never record it as completed",
  },
  {
    id: "refinement-usefulness-improvements",
    category: "refinement-usefulness",
    label: "Refinement usefulness",
    prompt:
      "Name one concrete output improvement that would let a reviewer complete this review without source, tied to the task evidence, or state that no refinement is needed and why the output already suffices.",
    key_information:
      "at least one fact naming the concrete output improvement and the task evidence it closes, or why no refinement is needed",
    surface_location: "packet:workbench-view and the packet section the improvement must change",
    evidence: "cited packet evidence_sections for the gap the improvement closes",
    finding_categories: [],
    fair: "Fair when correct generated output alone determines the concrete improvement or that none is needed; a fair refinement task that requires source is an output-quality failure, never hidden",
    completed:
      "Completed when the response names a concrete, evidenced improvement tied to a located key fact, or justifies that no refinement is needed with cited packet sections",
    not_completed:
      "Not completed when the suggestion is vague, unevidenced, unrelated to the task evidence, or overclaims beyond cited sections; a concrete suggestion is required",
    not_answerable_from_output:
      "Not answerable from output when no correct generated output could determine the needed improvement; assess fair=false, name the missing surface, and never record it as completed",
  },
] as const satisfies readonly ReviewerTaskRubricTopic[]

export type ReviewerTaskTopicId = (typeof REVIEWER_TASK_RUBRIC)[number]["id"]

export const REVIEWER_TASK_TOPIC_IDS: ReviewerTaskTopicId[] = REVIEWER_TASK_RUBRIC.map(
  (topic) => topic.id,
)

export class ReviewerTaskRubric {
  static topicFor(topicId: string): ReviewerTaskRubricTopic | undefined {
    return REVIEWER_TASK_RUBRIC.find((topic) => topic.id === topicId)
  }

  static declaresCaptureScenario(scope: string): boolean {
    const normalizedScope = scope.toLowerCase()
    return normalizedScope.includes("capture") || normalizedScope.includes("runtime")
  }

  static requiredTopics(scope: string): readonly ReviewerTaskRubricTopic[] {
    if (this.declaresCaptureScenario(scope)) return REVIEWER_TASK_RUBRIC
    return REVIEWER_TASK_RUBRIC.filter((topic) => topic.category !== "runtime-capture")
  }

  static missingTopics(topicIds: readonly string[], scope: string): ReviewerTaskRubricTopic[] {
    const recordedTopicIds = new Set(topicIds)
    return this.requiredTopics(scope).filter((topic) => !recordedTopicIds.has(topic.id))
  }
}

export const SUGGESTION_TARGETS = [
  "analysis",
  "architecture",
  "flows",
  "presentation",
  "workbench",
  "specification",
  "unknown",
] as const

export type SuggestionTarget = (typeof SUGGESTION_TARGETS)[number]

export const SUGGESTION_EFFORTS = ["small", "medium", "large"] as const

export type SuggestionEffort = (typeof SUGGESTION_EFFORTS)[number]

export const SUGGESTION_RISKS = ["low", "medium", "high"] as const

export type SuggestionRisk = (typeof SUGGESTION_RISKS)[number]
