import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { IR_FINDING_CATEGORIES } from "../src/analysis"
import {
  REVIEWER_TASK_CATEGORIES,
  REVIEWER_TASK_RUBRIC,
  REVIEWER_TASK_TOPIC_IDS,
  ReviewerTaskRubric,
} from "../src/interview"

describe("reviewer task rubric catalog", () => {
  test("covers every checklist topic mapped to an existing reviewer task category", () => {
    const understandingTopicIds = REVIEWER_TASK_RUBRIC.filter(
      (topic) => topic.category === "understanding",
    ).map((topic) => topic.id)
    expect(understandingTopicIds).toEqual([
      "understanding-architecture",
      "understanding-behavior",
      "understanding-state",
      "understanding-branches-flows",
      "understanding-errors",
      "understanding-types-config",
      "understanding-data",
    ])
    for (const category of REVIEWER_TASK_CATEGORIES) {
      expect(REVIEWER_TASK_RUBRIC.some((topic) => topic.category === category)).toBe(true)
    }
    expect(new Set(REVIEWER_TASK_TOPIC_IDS)).toEqual(
      new Set(REVIEWER_TASK_RUBRIC.map((topic) => topic.id)),
    )
    expect(REVIEWER_TASK_TOPIC_IDS).toHaveLength(REVIEWER_TASK_RUBRIC.length)
  })

  test("maps review-judgment and lineage topics to the 0056 finding categories", () => {
    const categoriesByTopic = new Map(
      REVIEWER_TASK_RUBRIC.map((topic) => [topic.id, topic.finding_categories]),
    )
    expect(categoriesByTopic.get("review-duplicated-behavior")).toEqual(["duplicate_behavior"])
    expect(categoriesByTopic.get("review-scattered-behavior")).toEqual(["scattered_behavior"])
    expect(categoriesByTopic.get("review-bad-boundaries")).toEqual([
      "boundary_violation",
      "boundary_bypass",
      "unclear_ownership",
      "unknown_boundary",
    ])
    expect(categoriesByTopic.get("review-inefficient-logic")).toEqual(["logic_inefficiency"])
    expect(categoriesByTopic.get("review-inconsistent-handling")).toEqual(["consistency_drift"])
    expect(categoriesByTopic.get("lineage-source-processing-sink")).toEqual(["unexpected_lineage"])
    expect(categoriesByTopic.get("runtime-capture-interpretation")).toEqual([
      "runtime_dead_behavior",
      "runtime_unexpected_path",
      "runtime_resolved_unknown",
    ])
    const coveredFindingCategories = [
      ...new Set(REVIEWER_TASK_RUBRIC.flatMap((topic) => topic.finding_categories)),
    ].sort()
    expect(coveredFindingCategories).toEqual([...IR_FINDING_CATEGORIES].sort())
  })

  test("states source-free production and assessment criteria for every topic", () => {
    const sourceReferences = ["src/", "tests/", ".ts", ".tsx", ".js", ".jsx", ".py"]
    for (const topic of REVIEWER_TASK_RUBRIC) {
      expect(topic.prompt.length).toBeGreaterThan(0)
      expect(topic.prompt.length).toBeLessThanOrEqual(500)
      for (const sourceReference of sourceReferences) {
        expect(topic.prompt).not.toContain(sourceReference)
      }
      expect(topic.key_information.trim()).not.toBe("")
      expect(topic.surface_location.trim()).not.toBe("")
      expect(topic.evidence).toContain("evidence_sections")
      expect(topic.fair).toContain("never hidden")
      expect(topic.completed).toContain("cited packet sections")
      expect(topic.not_completed).toContain("suggestion is required")
      expect(topic.not_answerable_from_output).toContain("fair=false")
    }
    const lineageTopic = ReviewerTaskRubric.topicFor("lineage-source-processing-sink")
    expect(lineageTopic?.prompt).toContain("source boundary")
    expect(lineageTopic?.prompt).toContain("processing and state")
    expect(lineageTopic?.prompt).toContain("sink boundary")
    expect(lineageTopic?.prompt).toContain("unresolved or truncated")
    const runtimeTopic = ReviewerTaskRubric.topicFor("runtime-capture-interpretation")
    expect(runtimeTopic?.prompt).toContain("declared scenario")
    expect(runtimeTopic?.prompt).toContain("observed, inferred, and unknown")
    expect(runtimeTopic?.prompt).toContain("never claim complete runtime behavior")
  })

  test("requires runtime coverage only when the scope declares a capture scenario", () => {
    const plainScope = "arithmetic module and its displayed behavior"
    expect(ReviewerTaskRubric.declaresCaptureScenario(plainScope)).toBe(false)
    expect(ReviewerTaskRubric.requiredTopics(plainScope).map((topic) => topic.id)).not.toContain(
      "runtime-capture-interpretation",
    )
    expect(ReviewerTaskRubric.requiredTopics(plainScope)).toHaveLength(16)
    const captureScope = "whole repository including its runtime capture scenario"
    expect(ReviewerTaskRubric.declaresCaptureScenario(captureScope)).toBe(true)
    expect(ReviewerTaskRubric.requiredTopics(captureScope).map((topic) => topic.id)).toContain(
      "runtime-capture-interpretation",
    )
    expect(ReviewerTaskRubric.requiredTopics(captureScope)).toHaveLength(17)
    const recordedTopicIds = ReviewerTaskRubric.requiredTopics(plainScope).map((topic) => topic.id)
    expect(ReviewerTaskRubric.missingTopics(recordedTopicIds, plainScope)).toEqual([])
    const missingTopicIds = recordedTopicIds.filter((topicId) => topicId !== "understanding-errors")
    expect(
      ReviewerTaskRubric.missingTopics(missingTopicIds, plainScope).map((topic) => topic.id),
    ).toEqual(["understanding-errors"])
  })
})

type ExpectedDefectSummary = { id: string; rule_id: string; category: string }

type ReviewerInventoryTask = {
  defect_id: string
  rule_id: string
  category: string
  rubric_topic_id: string
  related_rubric_topic_ids: string[]
  packet_surface_location: string
  evidence_sections: string[]
  key_information: { fact: string; surface_location: string }
  required_unknowns: string[]
  requires_source: boolean
  finding_family: string
}

type ReviewerInventory = {
  version: number
  fixture: string
  scope: string
  source_dependent_fair_answers: number
  finding_family: string
  directional_invariants: Record<string, boolean>
  lineage_invariants: {
    statuses: string[]
    truncated_requires_cutoff_limit_unknown: boolean
    complete_never_claimed_with_unresolved_steps: boolean
  }
  tasks: ReviewerInventoryTask[]
  crossings: Array<{
    owner_symbol_id: string
    role: string
    direction: string
    channel: string
    target_identity: string | null
    target_status: string
    defect_ids: string[]
  }>
  lineage_paths: Array<{
    entry_point_id: string
    status: string | null
    requires_explicit_unknowns: boolean
    defect_ids: string[]
  }>
  unresolved_paths: Array<{
    entry_point_id: string
    status: string
    handling: string
    defect_ids: string[]
  }>
  clean_controls: Array<{
    fixture: string
    expected_deterministic_findings: number
    expected_runtime_findings: number
  }>
  hidden_information_case_ids: string[]
  runtime_capture: {
    scenario_id: string
    replay: string
    claims_no_internal_observation: boolean
    observations: Array<Record<string, unknown>>
  } | null
  dynamic_io: Array<{
    id: string
    symbol_id: string
    entry_point_id: string
    mechanism: string
    handling: string
    defect_ids: string[]
  }>
}

type HiddenInformationCase = {
  id: string
  kind: string
  rubric_topic_id: string
  fact: string
  structured_output_location: string
  structured_output_file: string
  absent_from_packet_text?: string
  present_in_structured_output_text?: string
  present_in_packet_text?: string
  missing_surface?: string
  surface_location: string
  section_id: string
  expected_information_gap: {
    kind: string
    description: string
    surface_location: string
  } | null
  expected_outcome: string
  fair: boolean
  requires_source: boolean
}

type HiddenInformationInventory = {
  version: number
  packet_directory: string
  cases: HiddenInformationCase[]
}

async function loadExpectedDefects(
  fixture: string,
  fileName: string,
): Promise<ExpectedDefectSummary[]> {
  const inventoryText = await readFile(
    join(import.meta.dir, "fixtures", "repositories", fixture, fileName),
    "utf8",
  )
  const inventory = JSON.parse(inventoryText) as { defects: ExpectedDefectSummary[] }
  return inventory.defects
}

async function loadReviewerInventory(fixture: string): Promise<ReviewerInventory> {
  const inventoryText = await readFile(
    join(import.meta.dir, "fixtures", "repositories", fixture, "expected-reviewer-inventory.json"),
    "utf8",
  )
  return JSON.parse(inventoryText) as ReviewerInventory
}

async function loadHiddenInformationInventory(): Promise<HiddenInformationInventory> {
  const inventoryText = await readFile(
    join(
      import.meta.dir,
      "fixtures",
      "interview",
      "hidden-information",
      "expected-hidden-information.json",
    ),
    "utf8",
  )
  return JSON.parse(inventoryText) as HiddenInformationInventory
}

const SEEDED_REVIEWER_FIXTURES = [
  { fixture: "review-signals", expectedFile: "expected-review-defects.json", defectCount: 22 },
  { fixture: "review-capture", expectedFile: "expected-capture-defects.json", defectCount: 5 },
] as const

describe("seeded reviewer fixture inventories", () => {
  test("maps every seeded defect to a rubric topic, packet surface, and evidence sections", async () => {
    for (const seededFixture of SEEDED_REVIEWER_FIXTURES) {
      const expectedDefects = await loadExpectedDefects(
        seededFixture.fixture,
        seededFixture.expectedFile,
      )
      const firstLoad = await loadReviewerInventory(seededFixture.fixture)
      const secondLoad = await loadReviewerInventory(seededFixture.fixture)
      expect(secondLoad).toEqual(firstLoad)
      expect(firstLoad.version).toBe(1)
      expect(firstLoad.fixture).toBe(seededFixture.fixture)
      expect(firstLoad.source_dependent_fair_answers).toBe(0)
      expect(firstLoad.finding_family).toBe("deterministic")
      expect(firstLoad.tasks).toHaveLength(seededFixture.defectCount)
      expect(firstLoad.tasks.map((task) => task.defect_id)).toEqual(
        expectedDefects.map((defect) => defect.id),
      )
      const expectedById = new Map(expectedDefects.map((defect) => [defect.id, defect]))
      for (const task of firstLoad.tasks) {
        const defect = expectedById.get(task.defect_id)
        if (defect === undefined)
          throw new Error(`reviewer task has no seeded defect ${task.defect_id}`)
        expect(task.rule_id).toBe(defect.rule_id)
        expect(task.category).toBe(defect.category)
        const topic = ReviewerTaskRubric.topicFor(task.rubric_topic_id)
        if (topic === undefined)
          throw new Error(`reviewer task topic is unknown ${task.rubric_topic_id}`)
        expect(topic.finding_categories).toContain(task.category)
        expect(task.packet_surface_location).toBe(topic.surface_location)
        expect(task.evidence_sections.length).toBeGreaterThan(0)
        expect(new Set(task.evidence_sections).size).toBe(task.evidence_sections.length)
        expect(task.key_information.fact.trim()).not.toBe("")
        expect(task.key_information.surface_location).toBe(`packet:${task.evidence_sections[0]}`)
        for (const relatedTopicId of task.related_rubric_topic_ids) {
          expect(ReviewerTaskRubric.topicFor(relatedTopicId)).toBeDefined()
        }
        for (const requiredUnknown of task.required_unknowns) {
          expect(requiredUnknown.trim()).not.toBe("")
        }
        expect(task.requires_source).toBe(false)
        expect(task.finding_family).toBe("deterministic")
        expect(task.key_information.fact).not.toMatch(/\bapproved\b|\bcertified\b|\bverdict\b/i)
      }
    }
    const captureInventory = await loadReviewerInventory("review-capture")
    expect(ReviewerTaskRubric.declaresCaptureScenario(captureInventory.scope)).toBe(true)
    expect(captureInventory.runtime_capture?.scenario_id).toBe("SCN-review-capture")
    expect(captureInventory.runtime_capture?.replay).toContain("without a live process")
    expect(captureInventory.runtime_capture?.claims_no_internal_observation).toBe(true)
    const staticInventory = await loadReviewerInventory("review-signals")
    expect(ReviewerTaskRubric.declaresCaptureScenario(staticInventory.scope)).toBe(false)
    expect(staticInventory.runtime_capture).toBeNull()
  })

  test("inventories crossings and lineage statuses without channel-as-target or role-as-component", async () => {
    for (const seededFixture of SEEDED_REVIEWER_FIXTURES) {
      const inventory = await loadReviewerInventory(seededFixture.fixture)
      expect(
        inventory.directional_invariants["source_sink_are_crossing_roles_never_components"],
      ).toBe(true)
      expect(
        inventory.directional_invariants["channel_never_substitutes_for_resolved_target"],
      ).toBe(true)
      expect(
        inventory.directional_invariants["unresolved_and_ambiguous_crossings_remain_visible"],
      ).toBe(true)
      expect(inventory.lineage_invariants.statuses).toEqual(["complete", "unresolved", "truncated"])
      expect(inventory.lineage_invariants.truncated_requires_cutoff_limit_unknown).toBe(true)
      expect(inventory.lineage_invariants.complete_never_claimed_with_unresolved_steps).toBe(true)
      expect(inventory.crossings.length).toBeGreaterThan(0)
      for (const crossing of inventory.crossings) {
        expect(crossing.owner_symbol_id.trim()).not.toBe("")
        expect(["source", "sink"]).toContain(crossing.role)
        expect(crossing.direction).toBe(crossing.role === "source" ? "in" : "out")
        expect(crossing.channel.trim()).not.toBe("")
        expect(crossing.defect_ids.length).toBeGreaterThan(0)
        if (crossing.target_status === "resolved") {
          expect(crossing.target_identity).not.toBeNull()
          expect((crossing.target_identity ?? "").trim()).not.toBe("")
        } else {
          expect(["unresolved", "ambiguous"]).toContain(crossing.target_status)
          expect(crossing.target_identity).toBeNull()
        }
      }
      for (const lineagePath of inventory.lineage_paths) {
        expect(lineagePath.status).not.toBeNull()
        expect(["complete", "unresolved", "truncated"]).toContain(lineagePath.status ?? "")
        expect(lineagePath.requires_explicit_unknowns).toBe(lineagePath.status !== "complete")
      }
      for (const unresolvedPath of inventory.unresolved_paths) {
        expect(unresolvedPath.status).toBe("unresolved")
        expect(unresolvedPath.handling).toContain("explicit unknown")
        expect(unresolvedPath.defect_ids.length).toBeGreaterThan(0)
      }
      expect(inventory.unresolved_paths.length).toBeGreaterThan(0)
      for (const control of inventory.clean_controls) {
        expect(control.expected_deterministic_findings).toBe(0)
        expect(control.expected_runtime_findings).toBe(0)
      }
      expect(inventory.hidden_information_case_ids).toEqual([
        "hidden-finding-unknown",
        "hidden-runtime-callable-observation",
      ])
    }
    const staticInventory = await loadReviewerInventory("review-signals")
    expect(staticInventory.dynamic_io).toHaveLength(1)
    expect(staticInventory.dynamic_io[0]?.id).toBe("dynamic-fetch-dispatch-ingest")
    expect(staticInventory.dynamic_io[0]?.symbol_id).toBe("SYM-src/io.ts#ingest")
    expect(staticInventory.dynamic_io[0]?.handling).toContain("explicit unknown")
    expect(staticInventory.dynamic_io[0]?.handling).toContain("never dropped")
    const unresolvedTasks = staticInventory.tasks.filter(
      (task) => task.rule_id === "REV-002" || task.rule_id === "REV-003",
    )
    expect(unresolvedTasks).toHaveLength(2)
    for (const task of unresolvedTasks) {
      expect(task.required_unknowns.length).toBeGreaterThan(0)
      expect(task.related_rubric_topic_ids).toContain("lineage-source-processing-sink")
    }
    const captureInventory = await loadReviewerInventory("review-capture")
    expect(captureInventory.dynamic_io).toEqual([])
    expect(
      captureInventory.runtime_capture?.observations.map((observation) => observation["linkage"]),
    ).toEqual(["matched", "unmatched"])
  })

  test("defines hidden-information cases with displayed controls and zero source-dependent answers", async () => {
    const inventory = await loadHiddenInformationInventory()
    const reloaded = await loadHiddenInformationInventory()
    expect(reloaded).toEqual(inventory)
    expect(inventory.version).toBe(1)
    expect(inventory.packet_directory).toBe("packet")
    const hiddenCases = inventory.cases.filter((testCase) => testCase.kind === "hidden")
    const displayedCases = inventory.cases.filter((testCase) => testCase.kind === "displayed")
    expect(hiddenCases.map((testCase) => testCase.id)).toEqual([
      "hidden-finding-unknown",
      "hidden-runtime-callable-observation",
    ])
    expect(displayedCases.length).toBeGreaterThan(0)
    for (const testCase of inventory.cases) {
      expect(ReviewerTaskRubric.topicFor(testCase.rubric_topic_id)).toBeDefined()
      expect(testCase.fact.trim()).not.toBe("")
      expect(testCase.structured_output_location).toContain(testCase.structured_output_file)
      expect(testCase.surface_location).toContain(testCase.section_id)
      expect(testCase.fair).toBe(true)
      expect(testCase.requires_source).toBe(false)
      expect(testCase.fact).not.toMatch(/\bapproved\b|\bcertified\b|\bverdict\b/i)
    }
    for (const hiddenCase of hiddenCases) {
      expect(hiddenCase.expected_outcome).toBe("not_completed")
      expect(hiddenCase.absent_from_packet_text).toBeDefined()
      expect(hiddenCase.present_in_structured_output_text).toBe(hiddenCase.absent_from_packet_text)
      expect(hiddenCase.missing_surface).toBe(hiddenCase.surface_location)
      expect(hiddenCase.expected_information_gap?.kind).toBe("hidden")
      expect(hiddenCase.expected_information_gap?.surface_location).toBe(
        hiddenCase.surface_location,
      )
      expect((hiddenCase.expected_information_gap?.description ?? "").trim()).not.toBe("")
    }
    for (const displayedCase of displayedCases) {
      expect(displayedCase.expected_outcome).toBe("completed")
      expect(displayedCase.present_in_packet_text).toBeDefined()
      expect((displayedCase.present_in_packet_text ?? "").trim()).not.toBe("")
      expect(displayedCase.expected_information_gap).toBeNull()
    }
    const hiddenKinds = new Set(hiddenCases.map((testCase) => testCase.surface_location))
    for (const displayedCase of displayedCases) {
      expect(hiddenKinds.has(displayedCase.surface_location)).toBe(true)
    }
  })
})
