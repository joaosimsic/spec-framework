import { dirname, join } from "node:path"

export class PackageNameLookup {
  private readonly cache = new Map<string, string | null>()
  private descriptionValue: string | null | undefined = undefined

  constructor(private readonly root: string) {}

  async description(): Promise<string | null> {
    if (this.descriptionValue !== undefined) return this.descriptionValue
    const file = Bun.file(join(this.root, "package.json"))
    if (!(await file.exists())) {
      this.descriptionValue = null
      return null
    }
    try {
      const parsed = (await file.json()) as Record<string, unknown>
      const description = parsed["description"]
      this.descriptionValue =
        typeof description === "string" && description.trim() !== "" ? description.trim() : null
    } catch {
      this.descriptionValue = null
    }

    return this.descriptionValue
  }

  async nameFor(filePath: string): Promise<string | null> {
    let directory = dirname(filePath)
    const visited: string[] = []
    while (true) {
      const cached = this.cache.get(directory)
      if (cached !== undefined) {
        for (const item of visited) this.cache.set(item, cached)
        return cached
      }
      visited.push(directory)
      const name = await this.read(directory)
      if (name !== null) {
        for (const item of visited) this.cache.set(item, name)
        return name
      }
      const parent = dirname(directory)
      if (parent === directory || directory === ".") break
      directory = parent
    }
    for (const item of visited) this.cache.set(item, null)

    return null
  }

  private async read(directory: string): Promise<string | null> {
    const file = Bun.file(join(this.root, directory, "package.json"))
    if (!(await file.exists())) return null
    try {
      const parsed = (await file.json()) as Record<string, unknown>
      const name = parsed["name"]
      return typeof name === "string" && name.trim() !== "" ? name.trim() : null
    } catch {
      return null
    }
  }
}
