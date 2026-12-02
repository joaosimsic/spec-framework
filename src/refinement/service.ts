import { mkdir, rm, stat } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { ChromeViewCapture } from "./chrome-view-capture"
import { RefinementDoctor } from "./doctor"
import { RefinementGateRunner } from "./gates"
import { GitToolWorkspaceFactory } from "./git-workspace"
import { PacketPresenter } from "./packet-presenter"
import { PatchApplier } from "./patch-applier"
import { PayloadParser } from "./payload"
import { RefinementPolicy } from "./policy"
import { RefinementReportWriter } from "./report"
import { RefinementReviewAssembler } from "./review"
import { RunCatalog, type CatalogRun } from "./run-catalog"
import { SourceBrowser } from "./source-browser"
import { SubjectAnalyzer } from "./subject-analyzer"
import { SubjectPreparer } from "./subject"
import type { PreparedSubject } from "./subject"
import { RefinementValidation } from "./validation"
import { WorkbenchAssets } from "./workbench-assets"
import { WorkbenchPacketBuilder } from "./packet-builder"
import { WorktreeEditor } from "./worktree-editor"
import type {
  ArtifactKind,
  ArtifactView,
  BlindPacket,
  GateRunner,
  IterationRecord,
  Judgment,
  PacketBuilder,
  PacketView,
  RefinementApplyView,
  RefinementDoctorView,
  RefinementManifest,
  RefinementPhase,
  RefinementPatchView,
  RefinementPlan,
  RefinementReport,
  RefinementReviewView,
  RefinementRunSummary,
  RefinementStatusView,
  RefinementUsage,
  UsageRole,
  DeterminismView,
  PersistedRefinementState,
  SourceListView,
  SourceReadView,
  SourceSearchView,
  SubjectAnalysis,
  ToolCheckpoint,
  ToolWorkspace,
  ToolWorkspaceFactory,
  WorkbenchAssetManager,
  WorktreeCommandView,
  WorktreeReadView,
} from "./types"

export interface RefinementServiceOptions {
  workspaceFactory?: ToolWorkspaceFactory
  packetBuilder?: PacketBuilder
  gateRunner?: GateRunner
  analyzerFactory?: (toolRoot: string) => SubjectAnalysis
  now?: () => string
  runId?: () => string
  assets?: WorkbenchAssetManager
  preflight?: boolean
  determinismRunner?: (
    workspacePath: string,
    subjectRoot: string,
  ) => Promise<Result<DeterminismView, string>>
}

interface ActiveRun {
  id: string
  directory: string
  subject: PreparedSubject
  workspace: ToolWorkspace
  analyzer: SubjectAnalysis
  source: SourceBrowser
  sourceCache: Map<string, string>
  worktree: WorktreeEditor
  iterations: number
  iteration: number
  phase: RefinementPhase
  message: string
  records: IterationRecord[]
  packet: BlindPacket | null
  blindPath: string | null
  judgment: Judgment | null
  plan: RefinementPlan | null
  checkpoint: ToolCheckpoint | null
  gateFailures: number
  previousScorecard: ReturnType<typeof RefinementPolicy.scorecard> | null
  stagnation: number
  startedAt: string
  updatedAt: string
  finalized: boolean
  reportPath: string | null
  diffPath: string | null
  usage: Partial<Record<UsageRole, RefinementUsage>>
  determinism: DeterminismView | null
  phaseStartedAt: string
}

export class RefinementService {
  private readonly active = new Map<string, ActiveRun>()
  private readonly validation = new RefinementValidation()
  private readonly baseDirectory: string
  private readonly workspaceFactory: ToolWorkspaceFactory
  private readonly packetBuilder: PacketBuilder
  private readonly gateRunner: GateRunner
  private readonly analyzerFactory: (toolRoot: string) => SubjectAnalysis
  private readonly now: () => string
  private readonly runId: () => string
  private readonly assets: WorkbenchAssetManager
  private readonly preflight: boolean
  private readonly determinismRunner: (
    workspacePath: string,
    subjectRoot: string,
  ) => Promise<Result<DeterminismView, string>>
  private readonly catalog: RunCatalog
  private readonly patches: PatchApplier
  private readonly reviews: RefinementReviewAssembler

  constructor(baseDirectory: string, options: RefinementServiceOptions = {}) {
    this.baseDirectory = resolve(baseDirectory)
    this.workspaceFactory =
      options.workspaceFactory ?? new GitToolWorkspaceFactory(this.baseDirectory)
    this.packetBuilder =
      options.packetBuilder ??
      new WorkbenchPacketBuilder(
        join(import.meta.dir, "..", "workbench", "web", "dist"),
        new ChromeViewCapture(),
      )
    this.gateRunner = options.gateRunner ?? new RefinementGateRunner()
    this.analyzerFactory = options.analyzerFactory ?? ((toolRoot) => new SubjectAnalyzer(toolRoot))
    this.now = options.now ?? (() => new Date().toISOString())
    this.runId =
      options.runId ??
      (() => `RUN-${this.now().replaceAll(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`)
    this.assets = options.assets ?? new WorkbenchAssets(this.baseDirectory)
    this.preflight = options.preflight ?? true
    this.determinismRunner =
      options.determinismRunner ??
      ((workspacePath, subjectRoot) =>
        new SubjectAnalyzer(workspacePath).deterministic(subjectRoot))
    this.catalog = new RunCatalog(this.baseDirectory)
    this.patches = new PatchApplier(this.baseDirectory)
    this.reviews = new RefinementReviewAssembler(this.patches)
  }

  async start(
    subjectSource: string,
    iterations = 3,
  ): Promise<Result<RefinementStatusView, string>> {
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > 20) {
      return fail("iterations must be an integer between 1 and 20")
    }
    const assets = await this.assets.ensure()
    if (assets[1] !== null) return fail(`workbench assets are unavailable: ${assets[1]}`)
    const id = this.runId()
    if (this.active.has(id)) return fail(`run already exists: ${id}`)
    const directory = join(this.baseDirectory, ".spec", "refinement", id)
    const [existing] = await attemptAsync(() => stat(directory))
    if (existing !== null) return fail(`run directory already exists: ${id}`)
    await mkdir(directory, { recursive: true })
    const [subject, subjectError] = await new SubjectPreparer(directory).prepare(
      resolve(this.baseDirectory, subjectSource),
    )
    if (subjectError !== null || subject === null) {
      await rm(directory, { recursive: true, force: true })
      return fail(subjectError ?? "subject preparation failed")
    }
    const [workspace, workspaceError] = await this.workspaceFactory.create(directory)
    if (workspaceError !== null || workspace === null) {
      await rm(subject.root, { recursive: true, force: true })
      await rm(directory, { recursive: true, force: true })
      return fail(workspaceError ?? "tool worktree failed")
    }
    const [worktree, worktreeError] = await WorktreeEditor.create(workspace)
    if (worktreeError !== null || worktree === null) {
      await workspace.close()
      await rm(subject.root, { recursive: true, force: true })
      return fail(worktreeError ?? "worktree editor failed")
    }
    const analyzer = this.analyzerFactory(workspace.path)
    const analysis = await analyzer.analyze(subject.root)
    if (analysis[1] !== null) {
      await workspace.close()
      await rm(subject.root, { recursive: true, force: true })
      return fail(analysis[1])
    }
    const sourceCache = new Map<string, string>()
    const [source, sourceError] = await SourceBrowser.create(subject.root, sourceCache)
    if (sourceError !== null || source === null) {
      await workspace.close()
      await rm(subject.root, { recursive: true, force: true })
      return fail(sourceError ?? "source browser failed")
    }
    if (this.preflight) {
      const preflight = await this.gateRunner.run({
        workspace,
        subjectRoot: subject.root,
        iterationDirectory: join(directory, "preflight"),
      })
      if (preflight[1] !== null || preflight[0] === null) {
        await workspace.close()
        await rm(subject.root, { recursive: true, force: true })
        return fail(preflight[1] ?? "baseline preflight failed")
      }
      if (!preflight[0].passed) {
        await workspace.close()
        await rm(subject.root, { recursive: true, force: true })
        return fail(`baseline preflight failed: ${preflight[0].failures.join("; ")}`)
      }
    }
    const run: ActiveRun = {
      id,
      directory,
      subject,
      workspace,
      analyzer,
      source,
      sourceCache,
      worktree,
      iterations,
      iteration: 0,
      phase: "blind",
      message: "started",
      records: [],
      packet: null,
      blindPath: null,
      judgment: null,
      plan: null,
      checkpoint: null,
      gateFailures: 0,
      previousScorecard: null,
      stagnation: 0,
      startedAt: this.now(),
      updatedAt: this.now(),
      finalized: false,
      reportPath: null,
      diffPath: null,
      usage: {},
      determinism: null,
      phaseStartedAt: this.now(),
    }
    const packet = await this.buildPacket(run, 1)
    if (packet[1] !== null) {
      await workspace.close()
      await rm(subject.root, { recursive: true, force: true })
      return fail(packet[1])
    }
    this.active.set(id, run)
    await this.writeManifest(run)

    return this.persist(run)
  }

  async listRuns(): Promise<Result<RefinementRunSummary[], string>> {
    const disk = await this.catalog.list()
    if (disk[1] !== null || disk[0] === null) return fail(disk[1] ?? "run catalog is unavailable")
    const runs = new Map<string, RefinementRunSummary>()
    for (const entry of disk[0]) {
      runs.set(entry.id, this.summary(entry))
    }
    for (const run of this.active.values()) {
      runs.set(run.id, {
        run_id: run.id,
        phase: run.phase,
        iteration: run.iteration,
        subject_name: run.subject.name,
        updated_at: run.updatedAt,
      })
    }

    return ok(
      [...runs.values()].sort((left, right) => {
        const byTime = right.updated_at.localeCompare(left.updated_at)
        return byTime === 0 ? right.run_id.localeCompare(left.run_id) : byTime
      }),
    )
  }

  async status(runId?: string): Promise<Result<RefinementStatusView, string>> {
    const resolved = await this.resolve(runId)
    if (resolved[1] !== null || resolved[0] === null) {
      return fail(resolved[1] ?? "refinement run is unavailable")
    }
    if ("active" in resolved[0]) return ok(this.view(resolved[0].active))

    return ok(this.stateView(resolved[0].disk.state))
  }

  async review(runId?: string): Promise<Result<RefinementReviewView, string>> {
    const target = await this.target(runId)
    if (target[1] !== null || target[0] === null) {
      return fail(target[1] ?? "refinement run is unavailable")
    }

    return this.reviews.build(target[0])
  }

  async patch(runId?: string): Promise<Result<RefinementPatchView, string>> {
    const target = await this.target(runId)
    if (target[1] !== null || target[0] === null) {
      return fail(target[1] ?? "refinement run is unavailable")
    }
    const path = target[0].state.diff_path ?? join(target[0].directory, "final.patch")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      return fail(`refinement patch is unavailable; finish the run first: ${path}`)
    }
    const summary = await this.patches.inspect(path)
    if (summary[1] !== null || summary[0] === null) {
      return fail(summary[1] ?? "refinement patch is unavailable")
    }

    return ok({ run_id: target[0].id, text, summary: summary[0] })
  }

  async apply(runId?: string): Promise<Result<RefinementApplyView, string>> {
    const target = await this.target(runId)
    if (target[1] !== null || target[0] === null) {
      return fail(target[1] ?? "refinement run is unavailable")
    }
    if (!target[0].finalized) {
      return fail(`refinement run is not finalized; finish it first: ${target[0].id}`)
    }
    const path = target[0].state.diff_path ?? join(target[0].directory, "final.patch")
    if (!(await Bun.file(path).exists())) {
      return fail(`refinement patch is unavailable; finish the run first: ${path}`)
    }

    return this.patches.apply(
      {
        id: target[0].id,
        directory: target[0].directory,
        subjectName: target[0].state.subject_name,
        ...(target[0].subjectSource === null ? {} : { subjectSource: target[0].subjectSource }),
      },
      path,
    )
  }

  async cancel(runId?: string): Promise<Result<RefinementStatusView, string>> {
    const selected = this.activeRun(runId)
    if (selected[1] !== null || selected[0] === null) {
      return fail(selected[1] ?? "no active refinement run")
    }
    const run = selected[0]
    if (run.finalized || run.phase === "finished") {
      return fail(`refinement run is already finished: ${run.id}`)
    }
    run.phase = "stopped"
    run.message = "cancelled by human"
    const finalized = await this.finalizeRun(run, false)
    if (finalized[1] !== null) return fail(finalized[1] ?? "cancel failed")
    run.finalized = true

    return this.persist(run)
  }

  doctor(): Promise<Result<RefinementDoctorView, string>> {
    return new RefinementDoctor(this.baseDirectory).check()
  }

  async packet(runId: string): Promise<Result<PacketView, string>> {
    const run = this.require(runId, ["blind", "judge"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "packet is unavailable")
    if (run[0].packet === null) return fail("packet is unavailable")

    return PacketPresenter.present(run[0].packet)
  }

  async recordBlind(
    runId: string,
    payload: unknown,
    usage?: RefinementUsage | null,
  ): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["blind"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "blind recording failed")
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null)
      return fail(parsed[1] ?? "blind payload is invalid")
    const validated = this.validation.validateBlind(parsed[0])
    if (validated[1] !== null || validated[0] === null)
      return fail(validated[1] ?? "blind schema invalid")
    const directory = join(this.iterationDirectory(run[0]), "blind")
    const path = join(directory, "analysis.json")
    const written = await this.writeJson(path, validated[0])
    if (written[1] !== null) return fail(written[1] ?? "blind was not written")
    run[0].blindPath = path
    this.recordUsage(run[0], "blind", usage)
    run[0].phase = "judge"
    run[0].message = "blind analysis recorded"
    run[0].phaseStartedAt = this.now()

    return this.persist(run[0])
  }

  async recordJudgment(
    runId: string,
    payload: unknown,
    usage?: RefinementUsage | null,
  ): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["judge"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "judgment recording failed")
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null)
      return fail(parsed[1] ?? "judgment payload is invalid")
    const validated = await this.validation.validateJudgment(parsed[0], run[0].subject.root)
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "judgment schema invalid")
    }
    if (run[0].blindPath === null || run[0].packet === null)
      return fail("blind analysis is missing")
    const judgmentPath = join(this.iterationDirectory(run[0]), "judge", "judgment.json")
    const written = await this.writeJson(judgmentPath, validated[0])
    if (written[1] !== null) return fail(written[1] ?? "judgment was not written")
    const scorecard = RefinementPolicy.scorecard(validated[0], run[0].iteration)
    const record: IterationRecord = {
      iteration: run[0].iteration,
      packet: run[0].packet,
      judgment: validated[0],
      scorecard,
      usage: {},
      determinism: null,
      blindFile: run[0].blindPath,
      judgmentFile: judgmentPath,
      planFile: null,
      revisionFile: null,
      gateReport: null,
      checkpoint: null,
      reverted: false,
    }
    run[0].records.push(record)
    this.recordUsage(run[0], "judge", usage)
    run[0].judgment = validated[0]
    const previous = run[0].previousScorecard
    const previousRecord = run[0].records.at(-2)
    if (previous !== null && !RefinementPolicy.improved(previous, scorecard)) {
      run[0].stagnation++
    } else {
      run[0].stagnation = 0
    }
    run[0].previousScorecard = scorecard
    if (RefinementPolicy.actionable(validated[0]).length === 0) {
      run[0].phase = "passed"
      run[0].message =
        validated[0].verdict === "pass"
          ? "judge passed the representation"
          : "no actionable defects"
      return this.persist(run[0])
    }
    if (previous !== null && RefinementPolicy.regressed(previous, scorecard)) {
      if (previousRecord?.checkpoint !== null && previousRecord?.checkpoint !== undefined) {
        const reverted = await run[0].workspace.revert(previousRecord.checkpoint)
        if (reverted[1] !== null) return fail(reverted[1] ?? "semantic rollback failed")
        previousRecord.reverted = true
        run[0].checkpoint = previousRecord.checkpoint
      }
      run[0].phase = "stopped"
      run[0].message = `semantic regression: severity ${RefinementPolicy.severity(previous)} -> ${RefinementPolicy.severity(scorecard)}; previous revision reverted`
      return this.persist(run[0])
    }
    if (previous !== null && RefinementPolicy.repeatedBlockers(previous, scorecard)) {
      run[0].phase = "stopped"
      run[0].message = "blockers persisted across iterations"
      return this.persist(run[0])
    }
    if (run[0].iteration >= run[0].iterations) {
      run[0].phase = "exhausted"
      run[0].message = "iteration budget exhausted at final judgment"
      return this.persist(run[0])
    }
    if (run[0].stagnation >= 2) {
      run[0].phase = "stopped"
      run[0].message = "score did not improve for two iterations"
      return this.persist(run[0])
    }
    const checkpoint = await run[0].workspace.checkpoint(
      `iteration-${RefinementPolicy.number(run[0].iteration)}`,
      this.iterationDirectory(run[0]),
    )
    if (checkpoint[1] !== null || checkpoint[0] === null) {
      return fail(checkpoint[1] ?? "checkpoint failed")
    }
    record.checkpoint = checkpoint[0]
    run[0].checkpoint = checkpoint[0]
    run[0].phase = "refiner"
    run[0].message = "judgment needs refinement"
    run[0].phaseStartedAt = this.now()

    return this.persist(run[0])
  }

  sourceList(runId: string, query = ""): Result<SourceListView, string> {
    const run = this.require(runId, ["judge"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "source is unavailable")
    return ok(run[0].source.list(query))
  }

  sourceRead(
    runId: string,
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<SourceReadView, string>> {
    const run = this.require(runId, ["judge"])
    if (run[1] !== null || run[0] === null)
      return Promise.resolve(fail(run[1] ?? "source is unavailable"))
    return run[0].source.read(path, startLine, endLine)
  }

  sourceSearch(runId: string, query: string): Promise<Result<SourceSearchView, string>> {
    const run = this.require(runId, ["judge"])
    if (run[1] !== null || run[0] === null)
      return Promise.resolve(fail(run[1] ?? "source is unavailable"))
    return run[0].source.search(query)
  }

  async artifact(runId: string, kind: ArtifactKind): Promise<Result<ArtifactView, string>> {
    const run = this.require(runId, ["judge", "refiner", "reviser", "gated"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "artifact is unavailable")
    if (run[0].phase === "judge" && kind !== "blind") {
      return fail("judge may read only the blind artifact")
    }
    if (kind === "blind") {
      if (run[0].blindPath === null) return fail("blind artifact is unavailable")
      const blindPath = run[0].blindPath
      const [text, readError] = await attemptAsync(() => Bun.file(blindPath).text())
      if (readError !== null || text === null)
        return fail(readError ?? "blind artifact is unavailable")
      return ok({ kind, text })
    }
    const record = run[0].records.at(-1)
    if (record === undefined) return fail("artifact is unavailable")
    const path = this.artifactPath(record, kind)
    if (path === null) return fail(`${kind} artifact is unavailable`)
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null)
      return fail(readError ?? `${kind} artifact is unavailable`)
    return ok({ kind, text })
  }

  async recordPlan(
    runId: string,
    payload: unknown,
    usage?: RefinementUsage | null,
  ): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["refiner"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "plan recording failed")
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null)
      return fail(parsed[1] ?? "plan payload is invalid")
    const validated = this.validation.validatePlan(parsed[0])
    if (validated[1] !== null || validated[0] === null)
      return fail(validated[1] ?? "plan schema invalid")
    const path = join(this.iterationDirectory(run[0]), "refine", "plan.json")
    const written = await this.writeJson(path, validated[0])
    if (written[1] !== null) return fail(written[1] ?? "plan was not written")
    const record = run[0].records.at(-1)
    if (record === undefined) return fail("iteration record is missing")
    record.planFile = path
    this.recordUsage(run[0], "refiner", usage)
    run[0].plan = validated[0]
    const outOfScope = new Set(validated[0].out_of_scope.map((item) => item.judgment_id))
    const blockers = (run[0].judgment?.issues ?? []).filter(
      (issue) => issue.severity === "blocker" && outOfScope.has(issue.id),
    )
    if (blockers.length > 0) {
      run[0].phase = "stopped"
      run[0].message = `blockers require out-of-scope changes: ${blockers.map((issue) => issue.id).join(", ")}`
    } else if (validated[0].issues.length === 0) {
      run[0].phase = "stopped"
      run[0].message = "refiner found no in-scope analyzer change"
    } else {
      run[0].phase = "reviser"
      run[0].message = "plan recorded"
      run[0].phaseStartedAt = this.now()
    }

    return this.persist(run[0])
  }

  readWorktree(
    runId: string,
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<WorktreeReadView, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null)
      return Promise.resolve(fail(run[1] ?? "worktree is unavailable"))
    return run[0].worktree.read(path, startLine, endLine)
  }

  writeWorktree(runId: string, path: string, content: string): Promise<Result<true, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null)
      return Promise.resolve(fail(run[1] ?? "worktree is unavailable"))
    return run[0].worktree.write(path, content)
  }

  editWorktree(
    runId: string,
    path: string,
    oldText: string,
    newText: string,
  ): Promise<Result<true, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null)
      return Promise.resolve(fail(run[1] ?? "worktree is unavailable"))
    return run[0].worktree.edit(path, oldText, newText)
  }

  bashWorktree(runId: string, command: string[]): Promise<Result<WorktreeCommandView, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null)
      return Promise.resolve(fail(run[1] ?? "worktree is unavailable"))
    return run[0].worktree.bash(command)
  }

  async recordRevision(
    runId: string,
    payload: unknown,
    usage?: RefinementUsage | null,
  ): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "revision recording failed")
    if (run[0].determinism === null || !run[0].determinism.deterministic) {
      return fail("determinism check must pass before recording a revision")
    }
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null)
      return fail(parsed[1] ?? "revision payload is invalid")
    const validated = this.validation.validateRevision(parsed[0])
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "revision schema invalid")
    }
    const path = join(this.iterationDirectory(run[0]), "revise", "result.json")
    const written = await this.writeJson(path, validated[0])
    if (written[1] !== null) return fail(written[1] ?? "revision was not written")
    const record = run[0].records.at(-1)
    if (record === undefined) return fail("iteration record is missing")
    record.revisionFile = path
    record.determinism = run[0].determinism
    this.recordUsage(run[0], "reviser", usage)
    run[0].phase = "gated"
    run[0].message = "revision recorded"
    run[0].phaseStartedAt = this.now()

    return this.persist(run[0])
  }

  async determinism(runId: string): Promise<Result<DeterminismView, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "determinism check failed")
    const checked = await this.determinismRunner(run[0].workspace.path, run[0].subject.root)
    if (checked[1] !== null || checked[0] === null) {
      return fail(checked[1] ?? "determinism check failed")
    }
    run[0].determinism = checked[0]
    if (!checked[0].deterministic) {
      return fail(
        `generated spec is not deterministic: ${checked[0].firstHash} != ${checked[0].secondHash}`,
      )
    }
    const record = run[0].records.at(-1)
    if (record !== undefined) record.determinism = checked[0]

    return checked
  }

  async gate(runId: string): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["gated"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "gate failed")
    const result = await this.gateRunner.run({
      workspace: run[0].workspace,
      subjectRoot: run[0].subject.root,
      iterationDirectory: this.iterationDirectory(run[0]),
    })
    if (result[1] !== null || result[0] === null) return fail(result[1] ?? "gate failed")
    const record = run[0].records.at(-1)
    if (record === undefined) return fail("iteration record is missing")
    record.gateReport = result[0]
    const written = await this.writeJson(
      join(this.iterationDirectory(run[0]), "gate.json"),
      result[0],
    )
    if (written[1] !== null) return fail(written[1] ?? "gate report was not written")
    this.recordUsage(run[0], "gate", null)
    if (!result[0].passed) {
      if (run[0].checkpoint !== null) {
        const reverted = await run[0].workspace.revert(run[0].checkpoint)
        if (reverted[1] !== null) return fail(reverted[1])
        record.reverted = true
      }
      run[0].gateFailures++
      run[0].phase = run[0].gateFailures >= 2 ? "failed" : "refiner"
      run[0].message = `gate failure: ${result[0].failures.join("; ")}`
      run[0].phaseStartedAt = this.now()
      return this.persist(run[0])
    }
    run[0].gateFailures = 0
    run[0].phase = "advanced"
    run[0].message = "gates passed"

    return this.persist(run[0])
  }

  async advance(runId: string): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["advanced"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "advance failed")
    if (run[0].iteration >= run[0].iterations) {
      run[0].phase = "exhausted"
      run[0].message = "iteration budget exhausted"
      return this.persist(run[0])
    }
    const analysis = await run[0].analyzer.analyze(run[0].subject.root)
    if (analysis[1] !== null) return fail(analysis[1])
    const source = await SourceBrowser.create(run[0].subject.root, run[0].sourceCache)
    if (source[1] !== null || source[0] === null) return fail(source[1] ?? "source browser failed")
    run[0].source = source[0]
    const packet = await this.buildPacket(run[0], run[0].iteration + 1)
    if (packet[1] !== null) return fail(packet[1] ?? "packet failed")

    return this.persist(run[0])
  }

  async dispose(): Promise<void> {
    for (const run of this.active.values()) {
      if (!run.finalized) await this.finish(run.id, false)
      await run.workspace.close()
      await rm(run.subject.root, { recursive: true, force: true })
    }
    this.active.clear()
  }

  async finish(runId: string, keepWorktree = false): Promise<Result<RefinementStatusView, string>> {
    const run = this.active.get(runId)
    if (run === undefined) return fail(`unknown refinement run: ${runId}`)
    if (run.finalized || run.phase === "finished") {
      return fail(`refinement run is already finished: ${runId}`)
    }
    const finalized = await this.finalizeRun(run, keepWorktree)
    if (finalized[1] !== null) return fail(finalized[1] ?? "finish failed")
    run.finalized = true
    run.phase = "finished"
    run.message = "finished for human review"

    return this.persist(run)
  }

  private async finalizeRun(run: ActiveRun, keepWorktree: boolean): Promise<Result<void, string>> {
    const diff = await run.workspace.diff()
    const diffPath = join(run.directory, "final.patch")
    const diffWritten = await attemptAsync(() =>
      Bun.write(diffPath, diff[1] === null && diff[0] !== null ? diff[0] : ""),
    )
    if (diffWritten[1] !== null) return fail(diffWritten[1] ?? "diff was not written")
    run.diffPath = diffPath
    const report: RefinementReport = {
      runId: run.id,
      phase: run.phase,
      message: run.message,
      manifest: this.manifest(run),
      iterations: run.records,
      reportPath: "",
      diffPath,
      worktreePath: run.workspace.path,
    }
    const written = await attemptAsync(() => RefinementReportWriter.write(run.directory, report))
    if (written[1] !== null || written[0] === null) {
      return fail(written[1] ?? "report was not written")
    }
    run.reportPath = written[0]
    await this.writeManifest(run)
    if (!keepWorktree) await run.workspace.close()
    await rm(run.subject.root, { recursive: true, force: true })

    return ok(undefined)
  }

  private activeRun(runId?: string): Result<ActiveRun, string> {
    if (runId !== undefined) {
      const run = this.active.get(runId)
      return run === undefined ? fail(`unknown active refinement run: ${runId}`) : ok(run)
    }
    const runs = [...this.active.values()].filter((run) => !run.finalized)
    if (runs.length === 0) return fail("no active refinement run")
    runs.sort((left, right) => {
      const byTime = right.updatedAt.localeCompare(left.updatedAt)
      return byTime === 0 ? right.id.localeCompare(left.id) : byTime
    })
    const [latest] = runs
    return latest === undefined ? fail("no active refinement run") : ok(latest)
  }

  private async resolve(
    runId?: string,
  ): Promise<Result<{ active: ActiveRun } | { disk: CatalogRun }, string>> {
    if (runId !== undefined) {
      const active = this.active.get(runId)
      if (active !== undefined) return ok({ active })
      const disk = await this.catalog.read(runId)
      if (disk[1] !== null || disk[0] === null) return fail(disk[1] ?? "refinement run not found")

      return ok({ disk: disk[0] })
    }
    const candidates: Array<{
      updatedAt: string
      id: string
      value: { active: ActiveRun } | { disk: CatalogRun }
    }> = []
    for (const run of this.active.values()) {
      candidates.push({ updatedAt: run.updatedAt, id: run.id, value: { active: run } })
    }
    const disk = await this.catalog.list()
    if (disk[1] !== null || disk[0] === null) return fail(disk[1] ?? "run catalog is unavailable")
    for (const entry of disk[0]) {
      if (this.active.has(entry.id)) continue
      candidates.push({ updatedAt: entry.state.updated_at, id: entry.id, value: { disk: entry } })
    }
    candidates.sort((left, right) => {
      const byTime = right.updatedAt.localeCompare(left.updatedAt)
      return byTime === 0 ? right.id.localeCompare(left.id) : byTime
    })
    const [latest] = candidates
    return latest === undefined ? fail("no refinement runs") : ok(latest.value)
  }

  private async target(runId?: string): Promise<
    Result<
      {
        id: string
        directory: string
        state: PersistedRefinementState
        finalized: boolean
        subjectSource: string | null
      },
      string
    >
  > {
    const resolved = await this.resolve(runId)
    if (resolved[1] !== null || resolved[0] === null) {
      return fail(resolved[1] ?? "refinement run is unavailable")
    }
    if ("active" in resolved[0]) {
      const run = resolved[0].active
      return ok({
        id: run.id,
        directory: run.directory,
        state: this.persisted(run),
        finalized: run.finalized,
        subjectSource: run.subject.source,
      })
    }

    return ok({
      id: resolved[0].disk.id,
      directory: resolved[0].disk.directory,
      state: resolved[0].disk.state,
      finalized: resolved[0].disk.state.diff_path !== null,
      subjectSource: await this.manifestSource(resolved[0].disk.directory),
    })
  }

  private async manifestSource(directory: string): Promise<string | null> {
    const path = join(directory, "manifest.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return null
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null || typeof parsed !== "object") return null
    const source = (parsed as Record<string, unknown>)["subjectSource"]

    return typeof source === "string" && source !== "" ? source : null
  }

  private recordUsage(
    run: ActiveRun,
    role: UsageRole,
    usage: RefinementUsage | null | undefined,
  ): void {
    const started = Date.parse(run.phaseStartedAt)
    const current = Date.parse(this.now())
    const duration =
      Number.isFinite(started) && Number.isFinite(current) ? Math.max(0, current - started) : 0
    run.usage[role] = {
      input_tokens: usage?.input_tokens ?? 0,
      output_tokens: usage?.output_tokens ?? 0,
      reasoning_tokens: usage?.reasoning_tokens ?? 0,
      cache_read_tokens: usage?.cache_read_tokens ?? 0,
      cache_write_tokens: usage?.cache_write_tokens ?? 0,
      cost: usage?.cost ?? 0,
      duration_ms: duration,
    }
    const record = run.records.at(-1)
    if (record !== undefined) record.usage = { ...run.usage }
  }

  private async persist(run: ActiveRun): Promise<Result<RefinementStatusView, string>> {
    run.updatedAt = this.now()
    const written = await this.catalog.write(this.persisted(run))
    if (written[1] !== null) return fail(written[1])

    return ok(this.view(run))
  }

  private persisted(run: ActiveRun): PersistedRefinementState {
    const view = this.view(run)
    const record = run.records.at(-1)

    return {
      version: 1,
      run_id: view.run_id,
      phase: view.phase,
      iteration: view.iteration,
      iterations: view.iterations,
      subject_name: view.subject_name,
      subject_commit: view.subject_commit,
      tool_base_commit: view.tool_base_commit,
      actionable: view.actionable,
      blockers: view.blockers,
      majors: view.majors,
      minors: view.minors,
      criteria: view.criteria,
      gate_failures: view.gate_failures,
      worktree: view.worktree,
      report_path: view.report_path,
      diff_path: view.diff_path,
      started_at: run.startedAt,
      updated_at: run.updatedAt,
      message: run.message,
      latest_artifacts: {
        blind: record?.blindFile ?? run.blindPath,
        judgment: record?.judgmentFile ?? null,
        plan: record?.planFile ?? null,
        revision: record?.revisionFile ?? null,
      },
    }
  }

  private stateView(state: PersistedRefinementState): RefinementStatusView {
    return {
      run_id: state.run_id,
      phase: state.phase,
      iteration: state.iteration,
      iterations: state.iterations,
      subject_name: state.subject_name,
      subject_commit: state.subject_commit,
      tool_base_commit: state.tool_base_commit,
      actionable: state.actionable,
      blockers: state.blockers,
      majors: state.majors,
      minors: state.minors,
      criteria: state.criteria,
      gate_failures: state.gate_failures,
      worktree: state.worktree,
      report_path: state.report_path,
      diff_path: state.diff_path,
      message: state.message,
      started_at: state.started_at,
      updated_at: state.updated_at,
    }
  }

  private summary(entry: CatalogRun): RefinementRunSummary {
    return {
      run_id: entry.id,
      phase: entry.state.phase,
      iteration: entry.state.iteration,
      subject_name: entry.state.subject_name,
      updated_at: entry.state.updated_at,
    }
  }

  private async buildPacket(
    run: ActiveRun,
    iteration: number,
  ): Promise<Result<BlindPacket, string>> {
    const outputDirectory = join(
      run.directory,
      "iterations",
      RefinementPolicy.number(iteration),
      "packet",
    )
    await mkdir(outputDirectory, { recursive: true })
    const packet = await this.packetBuilder.build({
      subjectRoot: run.subject.root,
      subjectName: run.subject.name,
      subjectCommit: run.subject.commit,
      toolRoot: run.workspace.path,
      toolCommit: run.workspace.baseCommit,
      outputDirectory,
      ...(run.packet === null ? {} : { previousDirectory: run.packet.directory }),
    })
    if (packet[1] !== null || packet[0] === null) return fail(packet[1] ?? "packet failed")
    run.iteration = iteration
    run.packet = packet[0]
    run.blindPath = null
    run.judgment = null
    run.plan = null
    run.checkpoint = null
    run.usage = {}
    run.determinism = null
    run.phase = "blind"
    run.message = `iteration ${iteration} packet ready`
    run.phaseStartedAt = this.now()
    return ok(packet[0])
  }

  private require(runId: string, phases: RefinementPhase[]): Result<ActiveRun, string> {
    const run = this.active.get(runId)
    if (run === undefined) return fail(`unknown refinement run: ${runId}`)
    if (!phases.includes(run.phase)) {
      return fail(`run is in phase ${run.phase}; expected ${phases.join(" or ")}`)
    }
    return ok(run)
  }

  private iterationDirectory(run: ActiveRun): string {
    return join(run.directory, "iterations", RefinementPolicy.number(run.iteration))
  }

  private artifactPath(record: IterationRecord, kind: ArtifactKind): string | null {
    if (kind === "blind") return record.blindFile
    if (kind === "judgment") return record.judgmentFile
    if (kind === "plan") return record.planFile
    return record.revisionFile
  }

  private view(run: ActiveRun): RefinementStatusView {
    const scorecard = run.records.at(-1)?.scorecard
    return {
      run_id: run.id,
      phase: run.phase,
      iteration: run.iteration,
      iterations: run.iterations,
      subject_name: run.subject.name,
      subject_commit: run.subject.commit,
      tool_base_commit: run.workspace.baseCommit,
      actionable: scorecard?.actionable ?? 0,
      blockers: scorecard?.blockers ?? 0,
      majors: scorecard?.majors ?? 0,
      minors: scorecard?.minors ?? 0,
      criteria: scorecard?.criteria ?? {},
      gate_failures: run.gateFailures,
      worktree: run.workspace.path,
      report_path: run.reportPath,
      diff_path: run.diffPath,
      message: run.message,
      started_at: run.startedAt,
      updated_at: run.updatedAt,
    }
  }

  private manifest(run: ActiveRun): RefinementManifest {
    return {
      version: 1,
      startedAt: run.startedAt,
      toolRoot: this.baseDirectory,
      subjectSource: run.subject.source,
      subjectName: run.subject.name,
      subjectCommit: run.subject.commit,
      toolBaseCommit: run.workspace.baseCommit,
      iterationsRequested: run.iterations,
    }
  }

  private async writeManifest(run: ActiveRun): Promise<void> {
    await this.writeJson(join(run.directory, "manifest.json"), this.manifest(run))
  }

  private async writeJson(path: string, value: unknown): Promise<Result<true, string>> {
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(value, null, 2)}\n`),
    )
    if (writeError !== null || written === 0) return fail(writeError ?? "write failed")
    return ok(true)
  }
}
