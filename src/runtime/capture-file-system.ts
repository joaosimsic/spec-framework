import { access, mkdir, readdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"

export class RuntimeCaptureFileSystem {
  static async read(path: string): Promise<Result<string | null, string>> {
    const read = await attemptAsync(async () => {
      const file = Bun.file(path)
      return (await file.exists()) ? file.text() : null
    })
    if (read[1] !== null) return fail(read[1])
    return ok(read[0])
  }

  static async exists(path: string): Promise<boolean> {
    const result = await attemptAsync(async () => {
      await access(path)
      return true
    })
    return result[1] === null && result[0] === true
  }

  static async write(path: string, content: string): Promise<Result<true, string>> {
    const written = await attemptAsync(async () => {
      await mkdir(dirname(path), { recursive: true })
      await Bun.write(path, content)
      return true as const
    })
    if (written[1] !== null) return fail(written[1])
    return ok(true)
  }

  static async writeFiles(
    directory: string,
    files: Record<string, string>,
  ): Promise<Result<true, string>> {
    const ready = await attemptAsync(async () => {
      await mkdir(directory, { recursive: true })
      return true as const
    })
    if (ready[1] !== null) return fail(ready[1])
    for (const name of Object.keys(files).sort()) {
      const written = await this.write(join(directory, name), files[name] ?? "")
      if (written[1] !== null) return fail(written[1])
    }
    return ok(true)
  }

  static async remove(path: string): Promise<Result<true, string>> {
    const removed = await attemptAsync(async () => {
      await rm(path, { recursive: true, force: false })
      return true as const
    })
    if (removed[1] !== null) return fail(removed[1])
    return ok(true)
  }

  static async directories(path: string): Promise<Result<string[], string>> {
    const listed = await attemptAsync(async () => {
      const entries = await readdir(path, { withFileTypes: true })
      return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    })
    if (listed[1] !== null) {
      if (/ENOENT|no such file or directory/i.test(listed[1])) return ok([])
      return fail(listed[1])
    }
    return ok(listed[0].sort())
  }
}
