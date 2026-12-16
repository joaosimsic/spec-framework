import { run } from "../src/pipeline"

await run(process.argv[2] ?? "default")
