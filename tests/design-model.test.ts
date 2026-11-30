import { beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DesignService, TargetDesignValidator, type TargetDesign } from "../src/design"

async function createRoot(): Promise<string> {
  return mkdtemp(join(tmpdir(), "design-model-"))
}

function sampleDesign(): TargetDesign {
  return {
    version: 1,
    name: "sample",
    elements: [
      {
        id: "element:cli",
        name: "CLI",
        kind: "component",
        parent_id: null,
        responsibility: "Runs commands from the terminal.",
        notes: "",
        anchors: ["cli"],
      },
      {
        id: "element:config",
        name: "Config store",
        kind: "data_store",
        parent_id: null,
        responsibility: "Keeps user settings.",
        notes: "",
        anchors: ["config"],
      },
    ],
    relations: [
      {
        id: "relation:cli-reads-config",
        source_id: "element:cli",
        target_id: "element:config",
        kind: "reads",
        note: "",
      },
    ],
  }
}

async function writeDesign(root: string): Promise<void> {
  await mkdir(join(root, "design"), { recursive: true })
  await Bun.write(
    join(root, "design", "architecture.json"),
    `${JSON.stringify(sampleDesign(), null, 2)}\n`,
  )
}

async function storedDesign(root: string): Promise<TargetDesign> {
  return JSON.parse(
    await readFile(join(root, "design", "architecture.json"), "utf8"),
  ) as TargetDesign
}

const apiElement = {
  id: "element:api",
  name: "API",
  kind: "component" as const,
  parent_id: null,
  responsibility: "Serves HTTP requests.",
  notes: "",
  anchors: [],
}

describe("target design validator", () => {
  test("accepts a valid design", () => {
    const [validated, error] = new TargetDesignValidator().check(sampleDesign())
    expect(error).toBeNull()
    expect(validated?.elements).toHaveLength(2)
  })

  test("rejects a relation with a missing endpoint", () => {
    const design = sampleDesign()
    const [relation] = design.relations
    if (relation === undefined) return
    relation.target_id = "element:missing"
    const [, error] = new TargetDesignValidator().check(design)
    expect(error).toBe("missing relation target element:missing")
  })

  test("rejects duplicate element ids", () => {
    const design = sampleDesign()
    const [first] = design.elements
    if (first === undefined) return
    design.elements.push({ ...first })
    const [, error] = new TargetDesignValidator().check(design)
    expect(error).toBe("duplicate element id")
  })
})

describe("design proposal flow", () => {
  let root: string

  beforeEach(async () => {
    root = await createRoot()
    await writeDesign(root)
  })

  test("propose records a pending proposal without touching the design", async () => {
    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const [proposal, error] = await service.propose(
      { kind: "add_element", element: apiElement },
      "The discussion agreed the API is its own component.",
      "Add the API component",
    )
    expect(error).toBeNull()
    expect(proposal?.id).toBe("PROP-1")
    expect(proposal?.status).toBe("pending")
    expect(proposal?.title).toBe("Add the API component")
    const design = await storedDesign(root)
    expect(design.elements).toHaveLength(2)
  })

  test("previews a proposal without touching the design", async () => {
    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const [proposal, proposeError] = await service.propose(
      { kind: "add_element", element: apiElement },
      "The discussion agreed the API is its own component.",
    )
    expect(proposeError).toBeNull()
    if (proposal === null) return
    const [preview, previewError] = await service.preview(proposal.id)
    expect(previewError).toBeNull()
    expect(preview?.path).toBe("design/architecture.json")
    expect(preview?.before.elements).toHaveLength(2)
    expect(preview?.after.elements).toHaveLength(3)
    const design = await storedDesign(root)
    expect(design.elements).toHaveLength(2)
  })

  test("accepting applies the operation and validates the result", async () => {
    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const [proposal, proposeError] = await service.propose(
      { kind: "add_element", element: apiElement },
      "The discussion agreed the API is its own component.",
    )
    expect(proposeError).toBeNull()
    if (proposal === null) return
    const [decided, decideError] = await service.decide(proposal.id, true)
    expect(decideError).toBeNull()
    expect(decided?.status).toBe("accepted")
    const design = await storedDesign(root)
    expect(design.elements.map((element) => element.id)).toContain("element:api")
  })

  test("rejecting keeps the design unchanged", async () => {
    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const [proposal, proposeError] = await service.propose(
      { kind: "remove_element", element_id: "element:cli" },
      "The CLI should disappear.",
    )
    expect(proposeError).toBeNull()
    if (proposal === null) return
    const [decided, decideError] = await service.decide(proposal.id, false)
    expect(decideError).toBeNull()
    expect(decided?.status).toBe("rejected")
    const design = await storedDesign(root)
    expect(design.elements).toHaveLength(2)
  })

  test("removing an element also removes its relations", async () => {
    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const [proposal, proposeError] = await service.propose(
      { kind: "remove_element", element_id: "element:cli" },
      "The CLI should disappear.",
    )
    expect(proposeError).toBeNull()
    if (proposal === null) return
    const [, decideError] = await service.decide(proposal.id, true)
    expect(decideError).toBeNull()
    const design = await storedDesign(root)
    expect(design.elements).toHaveLength(1)
    expect(design.relations).toHaveLength(0)
  })

  test("a proposal that no longer fits stays pending", async () => {
    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const [first, firstError] = await service.propose(
      { kind: "remove_element", element_id: "element:cli" },
      "First change.",
    )
    expect(firstError).toBeNull()
    if (first === null) return
    const [second, secondError] = await service.propose(
      { kind: "remove_element", element_id: "element:cli" },
      "Second change conflicts with the first.",
    )
    expect(secondError).toBeNull()
    if (second === null) return
    const [, firstDecideError] = await service.decide(first.id, true)
    expect(firstDecideError).toBeNull()
    const [, secondDecideError] = await service.decide(second.id, true)
    expect(secondDecideError).toContain("no longer fits")
    const [proposals] = await service.proposals()
    const stillPending = proposals?.find((item) => item.id === second.id)
    expect(stillPending?.status).toBe("pending")
  })

  test("propose rejects an operation against a missing element", async () => {
    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const [, error] = await service.propose(
      {
        kind: "update_element",
        element_id: "element:ghost",
        element: {
          id: "element:ghost",
          name: "Ghost",
          kind: "component",
          parent_id: null,
          responsibility: "Does not exist.",
          notes: "",
          anchors: [],
        },
      },
      "Update something missing.",
    )
    expect(error).toBe("element element:ghost missing")
  })
})

describe("design store", () => {
  test("returns an empty design when no file exists", async () => {
    const root = await createRoot()
    const [design, error] = await new DesignService(root).target()
    expect(error).toBeNull()
    expect(design?.elements).toEqual([])
    await rm(root, { recursive: true, force: true })
  })
})
