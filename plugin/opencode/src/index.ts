import { join } from "node:path"
import { Plugin } from "@opencode/plugin"
import {
  attemptAsync,
  fail,
  formatContextBlock,
  guardCommand,
  guardWrite,
  ok,
  InterviewGateService,
  InterviewService,
  PluginWorkbenchRegistry,
  RefinementService,
  SpecPluginService,
  type Result,
} from "@spec-framework/cli/plugin"
import { applyPluginAgents } from "./agents"
import { AutonomousRefinementDriver, type RoleSessionHost } from "./autonomous-driver"
import { ChecklistCoordinator, checklistTools } from "./checklist-tools"
import { applyPluginCommands } from "./commands"
import { pluginSkills } from "./skills"
import { specTools } from "./tools"
import { RefinementUsageReader } from "./usage"

export default Plugin.define({
  id: "spec-framework",
  async setup(context) {
    const directory = context.location.directory
    const services = new Map<string, SpecPluginService>()
    const refinements = new Map<string, RefinementService>()
    const drivers = new Map<string, AutonomousRefinementDriver>()
    const interviews = new Map<string, InterviewService>()
    const interviewGates = new Map<string, InterviewGateService>()
    const workbench = new PluginWorkbenchRegistry()
    const usage = new RefinementUsageReader(context.session)
    const contextCache = new Map<string, { at: number; block: string }>()

    const serviceFor = (target: string): SpecPluginService => {
      const existing = services.get(target)
      if (existing !== undefined) return existing
      const created = new SpecPluginService(target)
      services.set(target, created)
      return created
    }

    const refinementFor = (target: string): RefinementService => {
      const existing = refinements.get(target)
      if (existing !== undefined) return existing
      const created = new RefinementService(target)
      refinements.set(target, created)
      return created
    }

    const interviewFor = (target: string): InterviewService => {
      const existing = interviews.get(target)
      if (existing !== undefined) return existing
      const created = new InterviewService(target)
      interviews.set(target, created)
      return created
    }

    const interviewGateFor = (target: string): InterviewGateService => {
      const existing = interviewGates.get(target)
      if (existing !== undefined) return existing
      const created = new InterviewGateService(target)
      interviewGates.set(target, created)
      return created
    }

    const contextBlock = async (target: string): Promise<string | null> => {
      const cached = contextCache.get(target)
      if (cached !== undefined && Date.now() - cached.at < 5000) return cached.block
      const [found] = await fileExists(join(target, ".spec", "analysis.sqlite"))
      if (!found) return null
      const [status, error] = await serviceFor(target).status()
      if (error !== null || status === null) return null
      const block = formatContextBlock(status)
      contextCache.set(target, { at: Date.now(), block })
      return block
    }

    await context.agent.transform((editor) => applyPluginAgents(editor))
    await applyPluginCommands(context)

    const [skills, skillsError] = await pluginSkills()
    if (skillsError !== null) throw new Error(skillsError)
    if (skills !== null) {
      await context.skill.transform((editor) => {
        for (const skill of skills) editor.add(skill)
      })
    }

    const roleSessions: RoleSessionHost = {
      create: async (title) => {
        const session = await context.session.create({ title })
        return { id: session.id }
      },
      switchAgent: async (sessionID, agent) => {
        await context.session.switchAgent({ sessionID, agent })
      },
      prompt: async (sessionID, text) => {
        await context.session.prompt({ sessionID, text })
      },
      wait: async (sessionID) => {
        await context.session.wait({ sessionID })
      },
      remove: async (sessionID) => {
        await context.session.remove({ sessionID })
      },
    }
    const checklist = new ChecklistCoordinator(directory)
    const startAutonomous = (directory: string, runId: string): void => {
      const driver = new AutonomousRefinementDriver(refinementFor(directory), roleSessions)
      drivers.set(runId, driver)
      void attemptAsync(() => driver.run(runId)).then(() => {
        drivers.delete(runId)
      })
    }

    const tools = {
      ...specTools({
        service: serviceFor,
        refinement: refinementFor,
        interview: interviewFor,
        interviewGate: interviewGateFor,
        usage: (runId, sessionID) => usage.capture(runId, sessionID),
        workbench,
        startAutonomous,
      }),
      ...checklistTools({ coordinator: checklist }),
    }
    await context.tool.transform((editor) => {
      for (const [name, definition] of Object.entries(tools)) {
        editor.add({
          name,
          description: definition.description,
          input: definition.input,
          execute: (input, toolContext) =>
            definition.execute(input, {
              sessionID: toolContext.sessionID,
              directory,
            }),
        })
      }
    })

    await context.session.hook("context", async (event) => {
      const block = await contextBlock(directory)
      if (block !== null) event.system.push({ type: "text", text: block })
    })

    await context.tool.hook("execute.before", (event) => {
      if (event.tool === "bash" || event.tool === "shell") {
        const command = stringField(event.input, "command")
        if (command === null) return
        const failure = guardCommand(command)
        if (failure !== null) throw new Error(failure)
      }
      if (event.tool === "edit" || event.tool === "write" || event.tool === "patch") {
        const path = writePath(event.input)
        if (path === null) return
        const failure = guardWrite(path)
        if (failure !== null) throw new Error(failure)
      }
    })

    return async () => {
      for (const driver of drivers.values()) driver.stop()
      drivers.clear()
      await Promise.all([...refinements.values()].map((service) => service.dispose()))
      refinements.clear()
      interviews.clear()
      interviewGates.clear()
      services.clear()
      contextCache.clear()
      await workbench.dispose()
    }
  },
})

async function fileExists(path: string): Promise<Result<boolean, string>> {
  try {
    return ok(await Bun.file(path).exists())
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error))
  }
}

function stringField(input: unknown, key: string): string | null {
  if (typeof input !== "object" || input === null) return null
  const value = (input as Record<string, unknown>)[key]
  return typeof value === "string" ? value : null
}

function writePath(input: unknown): string | null {
  for (const key of ["filePath", "path", "file", "filename"]) {
    const value = stringField(input, key)
    if (value !== null && value !== "") return value
  }

  return null
}
