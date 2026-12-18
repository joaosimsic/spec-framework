import { beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  DesignService,
  TargetDesignValidator,
  type DesignOperation,
  type TargetDesign,
} from "../src/design"
import { SpecPluginService } from "../src/plugin"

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

function invalidDesignContents(): Array<{ caseName: string; contents: string }> {
  const mutations: Array<{
    caseName: string
    mutate: (design: TargetDesign) => void
  }> = [
    {
      caseName: "wrong version",
      mutate: (design) => {
        design.version = 99
      },
    },
    {
      caseName: "closed-object violation at the top level",
      mutate: (design) => {
        ;(design as unknown as Record<string, unknown>)["surprise"] = true
      },
    },
    {
      caseName: "closed-object violation on an element",
      mutate: (design) => {
        const [element] = design.elements
        if (element === undefined) return
        ;(element as unknown as Record<string, unknown>)["surprise"] = true
      },
    },
    {
      caseName: "empty element name",
      mutate: (design) => {
        const [element] = design.elements
        if (element === undefined) return
        element.name = ""
      },
    },
    {
      caseName: "empty element responsibility",
      mutate: (design) => {
        const [element] = design.elements
        if (element === undefined) return
        element.responsibility = ""
      },
    },
    {
      caseName: "invalid element kind",
      mutate: (design) => {
        const [element] = design.elements
        if (element === undefined) return
        ;(element as { kind: string }).kind = "galaxy"
      },
    },
    {
      caseName: "invalid relation kind",
      mutate: (design) => {
        const [relation] = design.relations
        if (relation === undefined) return
        ;(relation as { kind: string }).kind = "teleports"
      },
    },
    {
      caseName: "duplicate element id",
      mutate: (design) => {
        const [element] = design.elements
        if (element === undefined) return
        design.elements.push({ ...element })
      },
    },
    {
      caseName: "duplicate relation id",
      mutate: (design) => {
        const [relation] = design.relations
        if (relation === undefined) return
        design.relations.push({ ...relation })
      },
    },
    {
      caseName: "missing element parent",
      mutate: (design) => {
        const [element] = design.elements
        if (element === undefined) return
        element.parent_id = "element:missing-parent"
      },
    },
    {
      caseName: "missing relation endpoint",
      mutate: (design) => {
        const [relation] = design.relations
        if (relation === undefined) return
        relation.target_id = "element:missing"
      },
    },
    {
      caseName: "self-loop relation",
      mutate: (design) => {
        const [relation] = design.relations
        if (relation === undefined) return
        relation.target_id = relation.source_id
      },
    },
  ]

  return mutations.map((mutation) => {
    const design = sampleDesign()
    mutation.mutate(design)
    return { caseName: mutation.caseName, contents: `${JSON.stringify(design, null, 2)}\n` }
  })
}

async function writeTextFile(root: string, relativePath: string, contents: string): Promise<void> {
  await mkdir(join(root, "design"), { recursive: true })
  await writeFile(join(root, relativePath), contents)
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

const greenfieldWebApplication = {
  id: "element:web-application",
  name: "Web application",
  kind: "component" as const,
  parent_id: null,
  responsibility: "Serves orders to customers.",
  notes: "",
  anchors: [],
}

const greenfieldOrderDatabase = {
  id: "element:order-database",
  name: "Order database",
  kind: "data_store" as const,
  parent_id: null,
  responsibility: "Stores orders and customers.",
  notes: "",
  anchors: [],
}

const greenfieldPaymentProvider = {
  id: "element:payment-provider",
  name: "Payment provider",
  kind: "external_system" as const,
  parent_id: null,
  responsibility: "Processes payments.",
  notes: "",
  anchors: [],
}

const greenfieldWebReadsOrders = {
  id: "relation:web-application-reads-orders",
  source_id: "element:web-application",
  target_id: "element:order-database",
  kind: "reads" as const,
  note: "",
}

const greenfieldWebPaysProvider = {
  id: "relation:web-application-pays-provider",
  source_id: "element:web-application",
  target_id: "element:payment-provider",
  kind: "sends" as const,
  note: "",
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

  test("rejects an invalid relation kind", () => {
    const design = sampleDesign()
    const [relation] = design.relations
    if (relation === undefined) return
    ;(relation as { kind: string }).kind = "teleports"
    const [, error] = new TargetDesignValidator().check(design)
    expect(error).not.toBeNull()
  })

  test("rejects an invalid element kind", () => {
    const design = sampleDesign()
    const [element] = design.elements
    if (element === undefined) return
    ;(element as { kind: string }).kind = "galaxy"
    const [, error] = new TargetDesignValidator().check(design)
    expect(error).not.toBeNull()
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

  test("propose rejects schema-invalid operations and records nothing", async () => {
    const invalidOperations: Array<{ caseName: string; operation: unknown }> = [
      {
        caseName: "empty element name",
        operation: { kind: "add_element", element: { ...apiElement, name: "" } },
      },
      {
        caseName: "empty element responsibility",
        operation: { kind: "add_element", element: { ...apiElement, responsibility: "" } },
      },
      {
        caseName: "invalid element kind",
        operation: { kind: "add_element", element: { ...apiElement, kind: "galaxy" } },
      },
      {
        caseName: "invalid relation kind",
        operation: {
          kind: "add_relation",
          relation: {
            id: "relation:api-uses-cli",
            source_id: "element:cli",
            target_id: "element:config",
            kind: "teleports",
            note: "",
          },
        },
      },
      {
        caseName: "missing element record fields",
        operation: { kind: "add_element", element: { id: "element:api", name: "API" } },
      },
      {
        caseName: "extra element property",
        operation: {
          kind: "add_element",
          element: { ...apiElement, surprise: true },
        },
      },
      {
        caseName: "self-loop relation",
        operation: {
          kind: "add_relation",
          relation: {
            id: "relation:cli-loops",
            source_id: "element:cli",
            target_id: "element:cli",
            kind: "uses",
            note: "",
          },
        },
      },
      {
        caseName: "unknown operation kind",
        operation: { kind: "explode", element_id: "element:cli" },
      },
    ]

    for (const invalidOperation of invalidOperations) {
      const caseRoot = await createRoot()
      await writeDesign(caseRoot)
      const designBefore = await readFile(join(caseRoot, "design", "architecture.json"), "utf8")
      const service = new DesignService(caseRoot, { now: () => "2026-11-30T00:00:00Z" })
      const [, proposeError] = await service.propose(
        invalidOperation.operation as DesignOperation,
        "This change must not be recorded.",
      )
      expect(proposeError).not.toBeNull()
      expect(await Bun.file(join(caseRoot, "design", "proposals.json")).exists()).toBe(false)
      expect(await readFile(join(caseRoot, "design", "architecture.json"), "utf8")).toBe(
        designBefore,
      )
      await rm(caseRoot, { recursive: true, force: true })
    }
  })

  test("malformed proposals fail closed on read, preview, and decide", async () => {
    const malformedFiles: Array<{ caseName: string; contents: string }> = [
      {
        caseName: "wrong version",
        contents: `${JSON.stringify({ version: 99, proposals: [] }, null, 2)}\n`,
      },
      {
        caseName: "unknown operation kind",
        contents: `${JSON.stringify(
          {
            version: 1,
            proposals: [
              {
                id: "PROP-1",
                operation: { kind: "explode", element_id: "element:cli" },
                rationale: "Boom.",
                status: "pending",
                created_at: "2026-11-30T00:00:00Z",
                decided_at: null,
              },
            ],
          },
          null,
          2,
        )}\n`,
      },
      {
        caseName: "invalid relation kind inside a proposal",
        contents: `${JSON.stringify(
          {
            version: 1,
            proposals: [
              {
                id: "PROP-1",
                operation: {
                  kind: "add_relation",
                  relation: {
                    id: "relation:cli-uses-config",
                    source_id: "element:cli",
                    target_id: "element:config",
                    kind: "teleports",
                    note: "",
                  },
                },
                rationale: "Teleport.",
                status: "pending",
                created_at: "2026-11-30T00:00:00Z",
                decided_at: null,
              },
            ],
          },
          null,
          2,
        )}\n`,
      },
      {
        caseName: "missing proposal fields",
        contents: `${JSON.stringify(
          { version: 1, proposals: [{ id: "PROP-1", status: "pending" }] },
          null,
          2,
        )}\n`,
      },
    ]

    for (const malformedFile of malformedFiles) {
      const caseRoot = await createRoot()
      await writeDesign(caseRoot)
      await writeTextFile(caseRoot, join("design", "proposals.json"), malformedFile.contents)
      const designBefore = await readFile(join(caseRoot, "design", "architecture.json"), "utf8")
      const service = new DesignService(caseRoot)
      const [, readError] = await service.proposals()
      expect(readError).not.toBeNull()
      const [, previewError] = await service.preview("PROP-1")
      expect(previewError).not.toBeNull()
      const [, acceptError] = await service.decide("PROP-1", true)
      expect(acceptError).not.toBeNull()
      const [, rejectError] = await service.decide("PROP-1", false)
      expect(rejectError).not.toBeNull()
      expect(await readFile(join(caseRoot, "design", "proposals.json"), "utf8")).toBe(
        malformedFile.contents,
      )
      expect(await readFile(join(caseRoot, "design", "architecture.json"), "utf8")).toBe(
        designBefore,
      )
      await rm(caseRoot, { recursive: true, force: true })
    }
  })

  test("preview rejects an invalid design file without modifying either file", async () => {
    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const [proposal, proposeError] = await service.propose(
      { kind: "add_element", element: apiElement },
      "The discussion agreed the API is its own component.",
    )
    expect(proposeError).toBeNull()
    if (proposal === null) return
    const invalidContents = invalidDesignContents().find(
      (entry) => entry.caseName === "invalid relation kind",
    )
    if (invalidContents === undefined) return
    await writeTextFile(root, join("design", "architecture.json"), invalidContents.contents)
    const proposalsBefore = await readFile(join(root, "design", "proposals.json"), "utf8")
    const [, previewError] = await service.preview(proposal.id)
    expect(previewError).not.toBeNull()
    expect(await readFile(join(root, "design", "architecture.json"), "utf8")).toBe(
      invalidContents.contents,
    )
    expect(await readFile(join(root, "design", "proposals.json"), "utf8")).toBe(proposalsBefore)
  })

  test("gap rejects an invalid design file without modifying it", async () => {
    const invalidContents = invalidDesignContents().find(
      (entry) => entry.caseName === "empty element responsibility",
    )
    if (invalidContents === undefined) return
    await writeTextFile(root, join("design", "architecture.json"), invalidContents.contents)
    const plugin = new SpecPluginService(root)
    const [, gapError] = await plugin.designGap()
    expect(gapError).not.toBeNull()
    expect(await readFile(join(root, "design", "architecture.json"), "utf8")).toBe(
      invalidContents.contents,
    )
  })
})

describe("greenfield design without repository evidence", () => {
  test("validator accepts evidence-free kinds and target falls back when design is missing", async () => {
    const root = await createRoot()
    expect(await readdir(root)).toEqual([])

    const [emptyDesign, emptyError] = await new DesignService(root).target()
    expect(emptyError).toBeNull()
    expect(emptyDesign).not.toBeNull()
    expect(emptyDesign?.elements).toEqual([])
    expect(emptyDesign?.relations).toEqual([])

    const greenfieldDesign: TargetDesign = {
      version: 1,
      name: "greenfield",
      elements: [greenfieldWebApplication, greenfieldOrderDatabase, greenfieldPaymentProvider],
      relations: [greenfieldWebReadsOrders, greenfieldWebPaysProvider],
    }
    const [validated, validationError] = new TargetDesignValidator().check(greenfieldDesign)
    expect(validationError).toBeNull()
    expect(validated).toEqual(greenfieldDesign)

    await rm(root, { recursive: true, force: true })
  })

  test("proposes and accepts evidence-free elements and relations from an empty root", async () => {
    const root = await createRoot()
    expect(await readdir(root)).toEqual([])
    expect(await Bun.file(join(root, "design", "architecture.json")).exists()).toBe(false)
    expect(await Bun.file(join(root, "spec", "generated", "spec.gen.json")).exists()).toBe(false)

    const service = new DesignService(root, { now: () => "2026-11-30T00:00:00Z" })
    const plugin = new SpecPluginService(root)

    const [emptyDesign, emptyError] = await service.target()
    expect(emptyError).toBeNull()
    expect(emptyDesign?.elements).toEqual([])
    expect(emptyDesign?.relations).toEqual([])

    const [webProposalView, webProposalError] = await plugin.designPropose(
      { kind: "add_element", element: greenfieldWebApplication },
      "The greenfield design starts with a web application.",
      "Add the web application",
    )
    expect(webProposalError).toBeNull()
    expect(webProposalView?.proposal.id).toBe("PROP-1")
    expect(webProposalView?.proposal.status).toBe("pending")
    expect(await Bun.file(join(root, "design", "architecture.json")).exists()).toBe(false)
    expect(await Bun.file(join(root, "design", "proposals.json")).exists()).toBe(true)

    const [acceptedWeb, acceptedWebError] = await service.decide("PROP-1", true)
    expect(acceptedWebError).toBeNull()
    expect(acceptedWeb?.status).toBe("accepted")
    expect(await Bun.file(join(root, "design", "architecture.json")).exists()).toBe(true)
    expect(await Bun.file(join(root, "design", "proposals.json")).exists()).toBe(true)

    const designAfterWeb = await storedDesign(root)
    expect(designAfterWeb.elements).toEqual([greenfieldWebApplication])
    const [validatedAfterWeb, validatedAfterWebError] = new TargetDesignValidator().check(
      designAfterWeb,
    )
    expect(validatedAfterWebError).toBeNull()
    expect(validatedAfterWeb?.elements).toEqual([greenfieldWebApplication])

    const [databaseProposal, databaseProposalError] = await service.propose(
      { kind: "add_element", element: greenfieldOrderDatabase },
      "Orders need durable storage in the greenfield design.",
    )
    expect(databaseProposalError).toBeNull()
    expect(databaseProposal?.id).toBe("PROP-2")
    expect(databaseProposal?.status).toBe("pending")
    expect((await storedDesign(root)).elements).toEqual([greenfieldWebApplication])

    const [acceptedDatabase, acceptedDatabaseError] = await service.decide("PROP-2", true)
    expect(acceptedDatabaseError).toBeNull()
    expect(acceptedDatabase?.status).toBe("accepted")

    const [paymentsProposalView, paymentsProposalError] = await plugin.designPropose(
      { kind: "add_element", element: greenfieldPaymentProvider },
      "Payments are handled by an external provider.",
    )
    expect(paymentsProposalError).toBeNull()
    expect(paymentsProposalView?.proposal.id).toBe("PROP-3")
    expect(paymentsProposalView?.proposal.status).toBe("pending")
    expect((await storedDesign(root)).elements).toHaveLength(2)

    const [acceptedPayments, acceptedPaymentsError] = await service.decide("PROP-3", true)
    expect(acceptedPaymentsError).toBeNull()
    expect(acceptedPayments?.status).toBe("accepted")

    const [readsRelationProposal, readsRelationProposalError] = await service.propose(
      { kind: "add_relation", relation: greenfieldWebReadsOrders },
      "The web application reads orders from the database.",
    )
    expect(readsRelationProposalError).toBeNull()
    expect(readsRelationProposal?.id).toBe("PROP-4")
    expect(readsRelationProposal?.status).toBe("pending")

    const [acceptedReadsRelation, acceptedReadsRelationError] = await service.decide("PROP-4", true)
    expect(acceptedReadsRelationError).toBeNull()
    expect(acceptedReadsRelation?.status).toBe("accepted")

    const [paysRelationProposalView, paysRelationProposalError] = await plugin.designPropose(
      { kind: "add_relation", relation: greenfieldWebPaysProvider },
      "The web application sends payments to the provider.",
    )
    expect(paysRelationProposalError).toBeNull()
    expect(paysRelationProposalView?.proposal.id).toBe("PROP-5")
    expect(paysRelationProposalView?.proposal.status).toBe("pending")

    const [acceptedPaysRelation, acceptedPaysRelationError] = await service.decide("PROP-5", true)
    expect(acceptedPaysRelationError).toBeNull()
    expect(acceptedPaysRelation?.status).toBe("accepted")

    const expectedDesign: TargetDesign = {
      version: 1,
      name: "",
      elements: [greenfieldWebApplication, greenfieldOrderDatabase, greenfieldPaymentProvider],
      relations: [greenfieldWebReadsOrders, greenfieldWebPaysProvider],
    }
    expect(await readFile(join(root, "design", "architecture.json"), "utf8")).toBe(
      `${JSON.stringify(expectedDesign, null, 2)}\n`,
    )

    const [reloadedDesign, reloadedError] = await new DesignService(root).target()
    expect(reloadedError).toBeNull()
    expect(reloadedDesign).toEqual(expectedDesign)

    const [reloadedDesignAgain, reloadedAgainError] = await new DesignService(root).target()
    expect(reloadedAgainError).toBeNull()
    expect(reloadedDesignAgain).toEqual(reloadedDesign)

    const [validatedReloaded, validatedReloadedError] = new TargetDesignValidator().check(
      reloadedDesign,
    )
    expect(validatedReloadedError).toBeNull()
    expect(validatedReloaded).toEqual(expectedDesign)

    const [pluginView, pluginViewError] = await plugin.designTarget()
    expect(pluginViewError).toBeNull()
    expect(pluginView?.design).toEqual(expectedDesign)
    expect(pluginView?.pending).toBe(0)

    const [proposals, proposalsError] = await new DesignService(root).proposals()
    expect(proposalsError).toBeNull()
    expect(proposals?.map((proposal) => proposal.id)).toEqual([
      "PROP-1",
      "PROP-2",
      "PROP-3",
      "PROP-4",
      "PROP-5",
    ])
    expect(proposals?.map((proposal) => proposal.status)).toEqual([
      "accepted",
      "accepted",
      "accepted",
      "accepted",
      "accepted",
    ])

    await rm(root, { recursive: true, force: true })
  })
})

describe("design store", () => {
  test("load rejects invalid design files without modifying them", async () => {
    for (const invalidDesign of invalidDesignContents()) {
      const caseRoot = await createRoot()
      await writeTextFile(caseRoot, join("design", "architecture.json"), invalidDesign.contents)
      const [design, error] = await new DesignService(caseRoot).target()
      expect(error).not.toBeNull()
      expect(design).toBeNull()
      expect(await readFile(join(caseRoot, "design", "architecture.json"), "utf8")).toBe(
        invalidDesign.contents,
      )
      await rm(caseRoot, { recursive: true, force: true })
    }
  })

  test("design writes stay behind validation and the workbench router", async () => {
    const repositoryRoot = join(import.meta.dir, "..")
    const designServiceSource = await readFile(
      join(repositoryRoot, "src", "design", "service.ts"),
      "utf8",
    )
    const designRouterSource = await readFile(
      join(repositoryRoot, "src", "workbench", "api", "design-router.ts"),
      "utf8",
    )
    const pluginToolsSource = await readFile(
      join(repositoryRoot, "plugin", "opencode", "src", "tools.ts"),
      "utf8",
    )
    const pluginServiceSource = await readFile(
      join(repositoryRoot, "src", "plugin", "service.ts"),
      "utf8",
    )
    expect(designServiceSource.match(/saveDesign\(/g)).toHaveLength(1)
    expect(designServiceSource).toContain("await this.apply(proposal.operation)")
    expect(designRouterSource).toContain(".decide(proposalId, accept)")
    expect(pluginToolsSource).toContain("spec_design_view")
    expect(pluginToolsSource).toContain("spec_design_propose")
    expect(pluginToolsSource).toContain("spec_design_gap")
    expect(pluginToolsSource).not.toContain("spec_design_accept")
    expect(pluginToolsSource).not.toContain("spec_design_reject")
    expect(pluginToolsSource).not.toContain(".decide(")
    expect(pluginServiceSource).toContain("designPropose")
    expect(pluginServiceSource).toContain("designGap")
    expect(pluginServiceSource).not.toContain(".decide(")
    expect(pluginServiceSource).not.toContain("saveDesign(")

    const saveDesignFiles: string[] = []
    const decideFiles: string[] = []
    const sourceFiles = new Bun.Glob("src/**/*.ts").scan({ cwd: repositoryRoot })
    for await (const sourcePath of sourceFiles) {
      const sourceText = await readFile(join(repositoryRoot, sourcePath), "utf8")
      if (sourceText.includes("saveDesign(")) saveDesignFiles.push(sourcePath)
      if (sourceText.includes(".decide(")) decideFiles.push(sourcePath)
    }
    expect(saveDesignFiles.sort()).toEqual(["src/design/service.ts", "src/design/store.ts"])
    expect(decideFiles.sort()).toEqual(["src/workbench/api/design-router.ts"])
  })

  test("returns an empty design when no file exists", async () => {
    const root = await createRoot()
    const [design, error] = await new DesignService(root).target()
    expect(error).toBeNull()
    expect(design?.elements).toEqual([])
    await rm(root, { recursive: true, force: true })
  })
})
