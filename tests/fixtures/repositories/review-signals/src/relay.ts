import { writeFile } from "node:fs/promises"

export async function relay(): Promise<void> {
  const target = process.env.INGEST_TARGET ?? "default.txt"
  const preferred = process.env.INGEST_TARGET ?? "default.txt"
  await writeFile("out.txt", `${preferred}${target}`)
}
