import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { CanonicalJson } from "../core/canonical-json"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { GeneratedSpecOrder } from "./canonical"
import type { GeneratedSpec } from "./types"
import { GeneratedSpecValidator } from "./validator"

export class GeneratedSpecWriter {
  private readonly validator = new GeneratedSpecValidator()

  constructor(private readonly root: string) {}

  async write(spec: GeneratedSpec): Promise<Result<string, string>> {
    const [validated, validationError] = this.validator.check(spec)
    if (validationError !== null || validated === null) {
      return fail(validationError ?? "generated spec is invalid")
    }
    const [, referenceError] = this.validator.checkReferences(validated)
    if (referenceError !== null) return fail(referenceError)

    const canonical = GeneratedSpecOrder.apply(validated)
    const directory = join(this.root, "spec", "generated")
    const path = join(directory, "spec.gen.json")
    const [written, writeError] = await attemptAsync(async () => {
      await mkdir(directory, { recursive: true })
      await Bun.write(path, CanonicalJson.document(canonical))
      return path
    })
    if (writeError !== null || written === null) {
      return fail(writeError ?? "generated spec was not written")
    }

    return ok(written)
  }
}
