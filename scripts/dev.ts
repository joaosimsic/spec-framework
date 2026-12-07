import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { attempt } from "../src/core/result"
import viteConfig from "../src/workbench/web/vite.config"

const viteBinary = join(
  dirname(fileURLToPath(import.meta.resolve("vite/package.json"))),
  "bin",
  "vite.js",
)
const webPort = viteConfig.server?.port
const apiProxy = viteConfig.server?.proxy?.["/api/"]
const apiTarget = typeof apiProxy === "object" && apiProxy !== null ? apiProxy.target : undefined

if (webPort === undefined) {
  console.error("dev: web port is not configured")
  process.exit(1)
}
if (typeof apiTarget !== "string") {
  console.error("dev: api proxy target is not configured")
  process.exit(1)
}

const [apiUrl, apiUrlError] = attempt(() => new URL(apiTarget))
if (apiUrlError !== null || apiUrl === null) {
  console.error(`dev: invalid api proxy target: ${apiTarget}`)
  process.exit(1)
}

const apiPort = Number(apiUrl.port || (apiUrl.protocol === "https:" ? "443" : "80"))
const webOrigins = [
  `http://localhost:${webPort}`,
  `http://127.0.0.1:${webPort}`,
  `http://[::1]:${webPort}`,
]

const analysis = Bun.spawn(["bun", "run", "bin/spec.ts", "analyze"], {
  stdout: "inherit",
  stderr: "inherit",
})
const analysisExitCode = await analysis.exited
if (analysisExitCode !== 0) process.exit(analysisExitCode)

console.log(`dev: open http://localhost:${webPort} for hot reload`)

const workbenchArguments = [
  "bun",
  "run",
  "bin/spec.ts",
  "workbench",
  "--host",
  apiUrl.hostname,
  "--port",
  String(apiPort),
  ...webOrigins.flatMap((origin) => ["--allowed-origin", origin]),
]
const workbench = Bun.spawn(workbenchArguments, {
  stdout: "inherit",
  stderr: "inherit",
})
const web = Bun.spawn(
  [
    process.execPath,
    viteBinary,
    "dev",
    "src/workbench/web",
    "--config",
    "src/workbench/web/vite.config.ts",
  ],
  {
    stdout: "inherit",
    stderr: "inherit",
  },
)
let stopping = false

function stop(): void {
  if (stopping) return
  stopping = true
  workbench.kill()
  web.kill()
}

process.on("SIGINT", stop)
process.on("SIGTERM", stop)

const exited = await Promise.race([
  workbench.exited.then((code) => ({ name: "workbench", code })),
  web.exited.then((code) => ({ name: "web", code })),
])
stop()
await Promise.all([workbench.exited, web.exited])
console.log(`dev: ${exited.name} stopped`)
process.exit(exited.code ?? 0)
