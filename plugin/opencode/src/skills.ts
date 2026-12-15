import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { Skill } from "@opencode/plugin"
import { attemptAsync, fail, ok, type Result } from "@spec-framework/cli/plugin"

interface SkillMetadata {
  name: string
  description: string
  body: string
}

const frontmatterPattern = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/

export async function pluginSkills(): Promise<Result<Skill.Info[], string>> {
  const root = join(import.meta.dir, "..", "skills")
  const [entries, entriesError] = await attemptAsync(() => readdir(root, { withFileTypes: true }))
  if (entriesError !== null) return fail(entriesError)
  const directories = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  const skills: Skill.Info[] = []
  for (const directory of directories) {
    const path = join(root, directory, "SKILL.md")
    const [text, textError] = await attemptAsync(() => Bun.file(path).text())
    if (textError !== null) return fail(textError)
    const [metadata, metadataError] = parseMetadata(text)
    if (metadataError !== null) return fail(metadataError)
    skills.push(
      Skill.Info.make({
        id: Skill.ID.make(metadata.name),
        name: Skill.Name.make(metadata.name),
        description: metadata.description,
        path: Skill.Info.fields.path.make(path),
        content: metadata.body,
      }),
    )
  }

  return ok(skills)
}

function parseMetadata(text: string): Result<SkillMetadata, string> {
  const match = frontmatterPattern.exec(text)
  if (match === null) return fail("skill is missing frontmatter")
  const fields = new Map<string, string>()
  for (const line of (match[1] ?? "").split("\n")) {
    const separator = line.indexOf(":")
    if (separator === -1) continue
    fields.set(line.slice(0, separator).trim(), line.slice(separator + 1).trim())
  }
  const name = fields.get("name")
  if (name === undefined || name === "") return fail("skill is missing a name")
  const description = fields.get("description")
  if (description === undefined || description === "") return fail("skill is missing a description")

  return ok({ name, description, body: (match[2] ?? "").trim() })
}
