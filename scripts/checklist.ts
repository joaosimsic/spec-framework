import { ChecklistRunHost, ChecklistRunInspector, ChecklistRunStore } from "../src/checklist"
import { ChecklistTerminalView } from "../src/checklist/terminal-view"
import type { ChecklistRunDetailView, ChecklistRunState } from "../src/checklist"

interface CliOptions {
  runId: string | null
  plain: boolean
  help: boolean
}

function parseArguments(argumentsList: string[]): CliOptions {
  const options: CliOptions = { runId: null, plain: false, help: false }
  for (let index = 0; index < argumentsList.length; index++) {
    const argument = argumentsList[index] ?? ""
    if (argument === "--help" || argument === "-h") options.help = true
    else if (argument === "--plain") options.plain = true
    else if (argument === "--run") {
      options.runId = argumentsList[index + 1] ?? null
      index++
    } else if (argument.startsWith("--run=")) options.runId = argument.slice(6)
  }
  return options
}

function usage(): string {
  return [
    "Usage: bun run checklist [--run <run-id>] [--plain]",
    "",
    "Starts a new attached checklist run in this foreground process, or attaches to an",
    "existing running/waiting run with --run. Ctrl-C cancels the run and kills active",
    "role process groups. --plain prints events without the live dashboard.",
    "",
  ].join("\n")
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2))
  if (options.help) {
    process.stdout.write(usage())
    return
  }
  const baseDirectory = process.cwd()
  const host = new ChecklistRunHost(baseDirectory)
  const driver = { pollIntervalMs: 500 }
  const started =
    options.runId === null
      ? await host.startNew({ driver })
      : await host.attach(options.runId, { driver })
  if (started[1] !== null || started[0] === null) {
    console.error(started[1] ?? "checklist run did not start")
    process.exit(1)
  }
  const handle = started[0]
  const store = new ChecklistRunStore(baseDirectory)
  const inspector = new ChecklistRunInspector(baseDirectory)
  let stopping = false
  const stop = (): void => {
    if (stopping) return
    stopping = true
    void handle.stop()
  }
  process.on("SIGINT", stop)
  process.on("SIGTERM", stop)
  let completionDone = false
  const resultPromise = handle.completion.then((result) => {
    completionDone = true
    return result
  })

  if (options.plain || process.stdout.isTTY !== true) {
    let cursor = 0
    let lastMessage = ""
    const tick = async (): Promise<void> => {
      const events = await store.events(handle.runId)
      if (events[1] === null && events[0] !== null) {
        for (const event of events[0].slice(cursor)) {
          process.stdout.write(`${event.at.slice(11, 19)} ${event.kind} ${event.message}\n`)
        }
        cursor = Math.max(cursor, events[0].length)
      }
      const state = await store.read(handle.runId)
      if (state[1] === null && state[0] !== null && state[0].message !== lastMessage) {
        lastMessage = state[0].message
        if (lastMessage !== "started") process.stdout.write(`[status] ${lastMessage}\n`)
      }
    }
    await tick()
    const timer = setInterval(() => {
      if (!completionDone) void tick()
    }, 500)
    const result = await resultPromise
    clearInterval(timer)
    await tick()
    printFinal(result[0], result[1])
    if (result[1] !== null) process.exitCode = 1
    return
  }

  let rendering = false
  let lastDetail: ChecklistRunDetailView | null = null
  const render = async (): Promise<void> => {
    if (rendering) return
    rendering = true
    const detail = await inspector.detail(handle.runId)
    rendering = false
    if (detail[1] !== null || detail[0] === null) return
    lastDetail = detail[0]
    process.stdout.write("\x1b[2J\x1b[H")
    process.stdout.write(ChecklistTerminalView.render(detail[0]))
  }
  await render()
  const timer = setInterval(() => {
    if (!completionDone) void render()
  }, 500)
  const result = await resultPromise
  clearInterval(timer)
  await render()
  process.stdout.write("\x1b[2J\x1b[H")
  if (lastDetail !== null) process.stdout.write(ChecklistTerminalView.render(lastDetail))
  printFinal(result[0], result[1])
  if (result[1] !== null) process.exitCode = 1
}

function printFinal(state: ChecklistRunState | null, error: string | null): void {
  if (error !== null) {
    console.error(`checklist run error: ${error}`)
    return
  }
  if (state === null) return
  process.stdout.write(
    `\nrun ${state.run_id} ${state.status}: ${state.accepted.length} accepted, ${state.blocked.length} blocked. Branch ${state.branch}\n`,
  )
}

await main()
