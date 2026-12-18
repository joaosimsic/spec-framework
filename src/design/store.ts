import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { DesignProposalFileValidator, TargetDesignValidator } from "./schema"
import {
  DESIGN_PROPOSAL_VERSION,
  emptyTargetDesign,
  type DesignProposalFile,
  type TargetDesign,
} from "./types"

const DESIGN_FILE = "design/architecture.json"
const PROPOSAL_FILE = "design/proposals.json"

export class DesignStore {
  constructor(private readonly root: string) {}

  async loadDesign(): Promise<Result<TargetDesign, string>> {
    const [text, readError] = await this.read(DESIGN_FILE)
    if (readError !== null) return fail(readError)
    if (text === null) return ok(emptyTargetDesign(""))

    const [parsedDesign, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsedDesign === null)
      return fail(parseError ?? "design file is empty")
    const [design, validationError] = new TargetDesignValidator().check(parsedDesign)
    if (validationError !== null || design === null)
      return fail(validationError ?? "target design is invalid")

    return ok(design)
  }

  async saveDesign(design: TargetDesign): Promise<Result<TargetDesign, string>> {
    const [, writeError] = await this.write(DESIGN_FILE, design)
    if (writeError !== null) return fail(writeError)

    return ok(design)
  }

  async loadProposals(): Promise<Result<DesignProposalFile, string>> {
    const [text, readError] = await this.read(PROPOSAL_FILE)
    if (readError !== null) return fail(readError)
    if (text === null) return ok({ version: DESIGN_PROPOSAL_VERSION, proposals: [] })

    const [parsedFile, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsedFile === null)
      return fail(parseError ?? "proposal file is empty")
    const [file, validationError] = new DesignProposalFileValidator().check(parsedFile)
    if (validationError !== null || file === null)
      return fail(validationError ?? "proposal file is invalid")

    return ok(file)
  }

  async saveProposals(file: DesignProposalFile): Promise<Result<DesignProposalFile, string>> {
    const [, writeError] = await this.write(PROPOSAL_FILE, file)
    if (writeError !== null) return fail(writeError)

    return ok(file)
  }

  private async read(path: string): Promise<Result<string | null, string>> {
    const file = Bun.file(join(this.root, path))
    const [exists, existsError] = await attemptAsync(() => file.exists())
    if (existsError !== null) return fail(existsError)
    if (!exists) return ok(null)

    const [text, readError] = await attemptAsync(() => file.text())
    if (readError !== null) return fail(readError)
    if (text === "") return fail(`${path} is empty`)

    return ok(text)
  }

  private async write(path: string, value: unknown): Promise<Result<boolean, string>> {
    const filePath = join(this.root, path)
    const [, mkdirError] = await attemptAsync(() => mkdir(dirname(filePath), { recursive: true }))
    if (mkdirError !== null) return fail(mkdirError)
    const [, writeError] = await attemptAsync(() =>
      Bun.write(filePath, `${JSON.stringify(value, null, 2)}\n`),
    )
    if (writeError !== null) return fail(writeError)

    return ok(true)
  }
}
