import { mkdir, rm, stat } from "node:fs/promises"
import { join, resolve } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { ChromeViewCapture } from "./chrome-view-capture"
import { RefinementDoctor } from "./doctor"
import { RefinementGateRunner } from "./gates"
import { GitToolWorkspaceFactory } from "./git-workspace"
import { PacketDeltaBuilder } from "./packet-delta"
import { PacketPresenter } from "./packet-presenter"
import { PacketViewStore } from "./packet-view"
import { PatchApplier } from "./patch-applier"
import { PayloadParser } from "./payload"
import { RefinementPolicy } from "./policy"
import { RefinementReportWriter } from "./report"
import { RefinementRunState, type ActiveRun } from "./run-state"
import { RefinementReviewAssembler } from "./review"
import { RunCatalog, type CatalogRun } from "./run-catalog"
import { SourceBrowser } from "./source-browser"
import { SubjectAnalyzer } from "./subject-analyzer"
import { SubjectPreparer } from "./subject"
import { RefinementValidation } from "./validation"
import { WorkbenchAssets } from "./workbench-assets"
import { WorkbenchPacketBuilder } from "./packet-builder"
import { WorktreeEditor } from "./worktree-editor"
import type {
  ArtifactKind,
  ArtifactView,
  BlindPacket,
  EvaluationRecord,
  GateRunner,
  PacketAttachment,
  PacketBuilder,
  PacketDeltaSectionName,
  PacketManifest,
  PacketSectionView,
  PersistedRefinementState,
  RefinementApplyView,
  RefinementCheckView,
  RefinementDoctorView,
  RefinementPacketView,
  RefinementPatchView,
  RefinementPhase,
  RefinementReport,
  RefinementReviewView,
  RefinementRunSummary,
  RefinementStatusView,
  RefinementUsage,
  Scorecard,
  SourceListView,
  SourceReadView,
  SourceSearchView,
  SubjectAnalysis,
  ToolWorkspaceFactory,
  UsageRole,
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
  private readonly catalog: RunCatalog
  private readonly runState: RefinementRunState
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
    this.catalog = new RunCatalog(this.baseDirectory)
    this.runState = new RefinementRunState(this.catalog, this.now, this.baseDirectory)
    this.patches = new PatchApplier(this.baseDirectory)
    this.reviews = new RefinementReviewAssembler(this.patches)
  }

  async start(
    subjectSource: string,
    maxRevisions: number | null = null,
    maxGateRetries = 1,
    maxVerificationRetries = 1,
  ): Promise<Result<RefinementStatusView, string>> {
    if (
      maxRevisions !== null &&
      (!Number.isInteger(maxRevisions) || maxRevisions < 1 || maxRevisions > 20)
    ) {
      return fail("max revisions must be an integer between 1 and 20, or null for autonomous")
    }
    if (!Number.isInteger(maxGateRetries) || maxGateRetries < 0 || maxGateRetries > 5) {
      return fail("max gate retries must be an integer between 0 and 5")
    }
    if (
      !Number.isInteger(maxVerificationRetries) ||
      maxVerificationRetries < 0 ||
      maxVerificationRetries > 5
    ) {
      return fail("max verification retries must be an integer between 0 and 5")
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
      return fail(workspaceError ?? "tool workspace failed")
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
        evaluationDirectory: join(directory, "preflight"),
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
      source,
      maxRevisions,
      maxGateRetries,
      maxVerificationRetries,
      revision: 0,
      attempt: 0,
      verificationRetries: 0,
      phase: "blind",
      message: "started",
      evaluations: [],
      rejections: [],
      deferredIssueIds: [],
      plannedIssueIds: [],
      expectedDelta: [],
      packet: null,
      acceptedPacket: null,
      blindPath: null,
      judgment: null,
      planFile: null,
      revisionFile: null,
      acceptedRevision: 0,
      acceptedScorecard: null,
      candidate: null,
      candidatePatchFile: null,
      worktreeEditor: null,
      gateReport: null,
      gateFile: null,
      gateFailures: 0,
      startedAt: this.now(),
      updatedAt: this.now(),
      finalized: false,
      reportPath: null,
      diffPath: null,
      usage: {},
      phaseStartedAt: this.now(),
    }
    const packet = await this.buildPacket(run)
    if (packet[1] !== null) {
      await workspace.close()
      await rm(subject.root, { recursive: true, force: true })
      return fail(packet[1])
    }
    run.acceptedPacket = run.packet
    this.active.set(id, run)
    await this.runState.writeManifest(run)

    return this.runState.persist(run)
  }

  async listRuns(): Promise<Result<RefinementRunSummary[], string>> {
    const disk = await this.catalog.list()
    if (disk[1] !== null || disk[0] === null) return fail(disk[1] ?? "run catalog is unavailable")
    const runs = new Map<string, RefinementRunSummary>()
    for (const entry of disk[0]) {
      runs.set(entry.id, this.runState.summary(entry))
    }
    for (const run of this.active.values()) {
      runs.set(run.id, {
        run_id: run.id,
        phase: run.phase,
        revision: run.revision,
        max_revisions: run.maxRevisions,
        attempt: run.attempt,
        max_gate_retries: run.maxGateRetries,
        verification_retries: run.verificationRetries,
        max_verification_retries: run.maxVerificationRetries,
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
    if ("active" in resolved[0]) return ok(this.runState.view(resolved[0].active))

    return ok(this.runState.stateView(resolved[0].disk.state))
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
    if (text.trim() === "") {
      return ok({
        run_id: target[0].id,
        text,
        summary: { path, files: [], additions: 0, deletions: 0, stat: "no changes" },
      })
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
    await this.discardCandidate(run)
    run.phase = "stopped"
    run.message = "cancelled by human"
    const finalized = await this.finalizeRun(run, false)
    if (finalized[1] !== null) return fail(finalized[1] ?? "cancel failed")
    run.finalized = true

    return this.runState.persist(run)
  }

  async check(): Promise<Result<RefinementCheckView, string>> {
    const id = `CHECK-${this.now().replaceAll(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`
    const directory = join(this.baseDirectory, ".spec", "refinement", "checks", id)
    await mkdir(directory, { recursive: true })
    const [subject, subjectError] = await new SubjectPreparer(directory).prepare(this.baseDirectory)
    if (subjectError !== null || subject === null) {
      return fail(subjectError ?? "check subject preparation failed")
    }
    const [workspace, workspaceError] = await this.workspaceFactory.create(directory)
    if (workspaceError !== null || workspace === null) {
      await rm(subject.root, { recursive: true, force: true })
      return fail(workspaceError ?? "check workspace failed")
    }
    const gate = await this.gateRunner.run({
      workspace,
      subjectRoot: subject.root,
      evaluationDirectory: directory,
    })
    if (gate[1] !== null || gate[0] === null) {
      await workspace.close()
      await rm(subject.root, { recursive: true, force: true })
      return fail(gate[1] ?? "gate check failed")
    }
    const gatePath = join(directory, "gate.json")
    const written = await this.runState.writeJson(gatePath, gate[0])
    if (written[1] !== null) {
      await workspace.close()
      await rm(subject.root, { recursive: true, force: true })
      return fail(written[1] ?? "gate check was not written")
    }
    const reportPath = join(directory, "report.md")
    const report = [
      "# Refinement gate check",
      "",
      `Check: ${id}`,
      `Status: ${gate[0].passed ? "passed" : "failed"}`,
      `Deterministic: ${gate[0].deterministic ? "yes" : "no"}`,
      ...(gate[0].determinism === null || gate[0].determinism === undefined
        ? []
        : [
            `First hash: ${gate[0].determinism.firstHash}`,
            `Second hash: ${gate[0].determinism.secondHash}`,
            ...(gate[0].determinism.diffPath === undefined
              ? []
              : [`Determinism diff: ${gate[0].determinism.diffPath}`]),
          ]),
      "",
      "## Failures",
      "",
      ...(gate[0].failures.length === 0
        ? ["- none"]
        : gate[0].failures.map((value) => `- ${value}`)),
      "",
      "## Commands",
      "",
      ...gate[0].commands.map(
        (command) => `- ${command.name}: exit ${command.exitCode} (${command.command.join(" ")})`,
      ),
      "",
    ].join("\n")
    const reportWritten = await attemptAsync(() => Bun.write(reportPath, report))
    if (reportWritten[1] !== null || reportWritten[0] === 0) {
      await workspace.close()
      await rm(subject.root, { recursive: true, force: true })
      return fail(reportWritten[1] ?? "gate check report was not written")
    }
    await workspace.close()
    await rm(subject.root, { recursive: true, force: true })

    return ok({
      check_id: id,
      directory,
      report_path: reportPath,
      passed: gate[0].passed,
      deterministic: gate[0].deterministic,
      determinism: gate[0].determinism ?? null,
      failures: gate[0].failures,
      commands: gate[0].commands,
      changed_paths: gate[0].changedPaths,
    })
  }

  doctor(): Promise<Result<RefinementDoctorView, string>> {
    return new RefinementDoctor(this.baseDirectory).check()
  }

  async packet(runId: string): Promise<Result<RefinementPacketView, string>> {
    const run = this.require(runId, ["blind", "judge", "verify-blind", "verify-judge"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "packet is unavailable")
    if (run[0].packet === null) return fail("packet is unavailable")
    const manifest = await this.packetManifest(run[0])
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet is unavailable")
    }
    return ok({ manifest: manifest[0], attachments: this.packetAttachments(run[0].packet) })
  }

  async packetSections(runId: string, ids: string[]): Promise<Result<PacketSectionView[], string>> {
    const run = this.require(runId, ["blind", "judge", "verify-blind", "verify-judge"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "packet is unavailable")
    if (run[0].packet === null) return fail("packet is unavailable")
    const store = new PacketViewStore(this.packetViewDirectory(run[0].packet))
    const manifest = await this.packetManifest(run[0])
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet is unavailable")
    }
    const read = await store.read(ids)
    if (read[1] !== null || read[0] === null)
      return fail(read[1] ?? "packet section is unavailable")
    const marked = await store.markRead(read[0].map((section) => section.id))
    if (marked[1] !== null) return fail(marked[1] ?? "packet read receipt failed")
    return ok(read[0])
  }

  async recordBlind(
    runId: string,
    payload: unknown,
    usage?: RefinementUsage | null,
  ): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["blind", "verify-blind"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "blind recording failed")
    const missing = await this.missingRequiredPacketSections(run[0])
    if (missing[1] !== null || missing[0] === null) {
      return fail(missing[1] ?? "packet read receipt is unavailable")
    }
    if (missing[0].length > 0) {
      return fail(`blind analysis requires reading packet sections: ${missing[0].join(", ")}`)
    }
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null)
      return fail(parsed[1] ?? "blind payload is invalid")
    const validated = this.validation.validateBlind(parsed[0])
    if (validated[1] !== null || validated[0] === null)
      return fail(validated[1] ?? "blind schema invalid")
    const path = join(this.runState.evaluationDirectory(run[0]), "blind", "analysis.json")
    const written = await this.runState.writeJson(path, validated[0])
    if (written[1] !== null) return fail(written[1] ?? "blind was not written")
    run[0].blindPath = path
    this.recordUsage(run[0], "blind", usage)
    run[0].phase = run[0].revision === 0 ? "judge" : "verify-judge"
    run[0].message =
      run[0].phase === "judge" ? "baseline blind analysis recorded" : "candidate blind recorded"
    run[0].phaseStartedAt = this.now()

    return this.runState.persist(run[0])
  }

  async recordJudgment(
    runId: string,
    payload: unknown,
    usage?: RefinementUsage | null,
  ): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["judge", "verify-judge"])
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
    const judgmentPath = join(this.runState.evaluationDirectory(run[0]), "judge", "judgment.json")
    const written = await this.runState.writeJson(judgmentPath, validated[0])
    if (written[1] !== null) return fail(written[1] ?? "judgment was not written")
    const scorecard = RefinementPolicy.scorecard(validated[0], run[0].revision)
    this.recordUsage(run[0], "judge", usage)
    const verification = run[0].revision > 0
    const record: EvaluationRecord = {
      revision: run[0].revision,
      attempt: run[0].attempt,
      kind: verification ? "verification" : "baseline",
      packet: run[0].packet,
      judgment: validated[0],
      scorecard,
      usage: { ...run[0].usage },
      blindFile: run[0].blindPath,
      judgmentFile: judgmentPath,
      planFile: verification ? run[0].planFile : null,
      revisionFile: verification ? run[0].revisionFile : null,
      candidatePatchFile: verification ? run[0].candidatePatchFile : null,
      gateFile: verification ? run[0].gateFile : null,
      gateReport: verification ? run[0].gateReport : null,
      accepted: false,
      rejection: null,
    }
    run[0].evaluations.push(record)
    run[0].judgment = validated[0]
    run[0].phaseStartedAt = this.now()

    if (!verification) {
      record.accepted = true
      run[0].acceptedRevision = 0
      run[0].acceptedScorecard = scorecard
      if (RefinementPolicy.actionable(validated[0]).length === 0) {
        run[0].phase = "passed"
        run[0].message =
          validated[0].verdict === "pass"
            ? "baseline passed the representation"
            : "baseline has no actionable defects"
        return this.runState.persist(run[0])
      }
      run[0].revision = 1
      run[0].attempt = 1
      run[0].usage = {}
      run[0].phase = "refiner"
      run[0].message = "baseline needs refinement"
      return this.runState.persist(run[0])
    }

    const previous = run[0].acceptedScorecard
    if (previous === null) return fail("accepted score is missing")
    if (RefinementPolicy.repeatedBlockers(previous, scorecard)) {
      record.rejection = "blockers persisted from the accepted representation"
      await this.discardCandidate(run[0])
      run[0].phase = "stopped"
      run[0].message = record.rejection
      return this.runState.persist(run[0])
    }
    if (RefinementPolicy.regressed(previous, scorecard)) {
      return this.rejectCandidate(run[0], record, "candidate regressed the accepted representation")
    }
    if (!RefinementPolicy.improved(previous, scorecard)) {
      return this.rejectCandidate(
        run[0],
        record,
        "candidate did not improve the accepted representation",
      )
    }
    const promoted = await this.promoteCandidate(run[0], scorecard)
    if (promoted[1] !== null) return fail(promoted[1] ?? "candidate promotion failed")
    record.accepted = true
    if (RefinementPolicy.actionable(validated[0]).length === 0) {
      run[0].phase = "passed"
      run[0].message = "candidate passed the representation"
      return this.runState.persist(run[0])
    }
    if (run[0].maxRevisions !== null && run[0].revision >= run[0].maxRevisions) {
      run[0].phase = "exhausted"
      run[0].message = "revision budget exhausted after an accepted improvement"
      return this.runState.persist(run[0])
    }
    run[0].revision++
    run[0].attempt = 1
    run[0].verificationRetries = 0
    run[0].deferredIssueIds = []
    run[0].expectedDelta = []
    run[0].usage = {}
    run[0].gateFile = null
    run[0].planFile = null
    run[0].plannedIssueIds = []
    run[0].revisionFile = null
    run[0].candidatePatchFile = null
    run[0].gateReport = null
    run[0].phase = "refiner"
    run[0].message = "candidate accepted; planning the next revision"
    return this.runState.persist(run[0])
  }

  sourceList(runId: string, query = ""): Result<SourceListView, string> {
    const run = this.require(runId, ["judge", "verify-judge"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "source is unavailable")
    return ok(run[0].source.list(query))
  }

  sourceRead(
    runId: string,
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<SourceReadView, string>> {
    const run = this.require(runId, ["judge", "verify-judge"])
    if (run[1] !== null || run[0] === null)
      return Promise.resolve(fail(run[1] ?? "source is unavailable"))
    return run[0].source.read(path, startLine, endLine)
  }

  sourceSearch(runId: string, query: string): Promise<Result<SourceSearchView, string>> {
    const run = this.require(runId, ["judge", "verify-judge"])
    if (run[1] !== null || run[0] === null)
      return Promise.resolve(fail(run[1] ?? "source is unavailable"))
    return run[0].source.search(query)
  }

  async artifact(runId: string, kind: ArtifactKind): Promise<Result<ArtifactView, string>> {
    const run = this.require(runId, ["judge", "verify-judge", "refiner", "reviser", "gated"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "artifact is unavailable")
    if ((run[0].phase === "judge" || run[0].phase === "verify-judge") && kind !== "blind") {
      return fail("judge may read only the blind artifact")
    }
    const path = this.runState.artifactPath(run[0], kind)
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
    const validated = this.validation.validatePlan(parsed[0], {
      judgment: run[0].judgment,
      allowGate: run[0].gateReport !== null && !run[0].gateReport.passed,
      deferred: run[0].deferredIssueIds,
    })
    if (validated[1] !== null || validated[0] === null)
      return fail(validated[1] ?? "plan schema invalid")
    run[0].expectedDelta = [...new Set(validated[0].issues.flatMap((item) => item.expected_delta))]
    run[0].plannedIssueIds = validated[0].issues.map((item) => item.judgment_id)
    const path = join(this.runState.evaluationDirectory(run[0]), "refine", "plan.json")
    const written = await this.runState.writeJson(path, validated[0])
    if (written[1] !== null) return fail(written[1] ?? "plan was not written")
    this.recordUsage(run[0], "refiner", usage)
    run[0].planFile = path
    run[0].revisionFile = null
    run[0].candidatePatchFile = null
    run[0].gateReport = null
    const outOfScope = new Set(validated[0].out_of_scope.map((item) => item.judgment_id))
    const blockers = (run[0].judgment?.issues ?? []).filter(
      (issue) => issue.severity === "blocker" && outOfScope.has(issue.id),
    )
    if (blockers.length > 0) {
      run[0].phase = "stopped"
      run[0].message = `blockers require out-of-scope changes: ${blockers.map((issue) => issue.id).join(", ")}`
      return this.runState.persist(run[0])
    }
    if (validated[0].issues.length === 0) {
      run[0].phase = "stopped"
      run[0].message = "refiner found no in-scope analyzer change"
      return this.runState.persist(run[0])
    }
    const candidate = await run[0].workspace.createCandidate(
      `revision-${RefinementPolicy.number(run[0].revision)}`,
    )
    if (candidate[1] !== null || candidate[0] === null) {
      return fail(candidate[1] ?? "candidate workspace failed")
    }
    const editor = await WorktreeEditor.create(candidate[0])
    if (editor[1] !== null || editor[0] === null) {
      await run[0].workspace.discard(candidate[0])
      return fail(editor[1] ?? "candidate editor failed")
    }
    run[0].candidate = candidate[0]
    run[0].worktreeEditor = editor[0]
    run[0].phase = "reviser"
    run[0].message = "plan recorded"
    run[0].phaseStartedAt = this.now()

    return this.runState.persist(run[0])
  }

  readWorktree(
    runId: string,
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<WorktreeReadView, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null || run[0].worktreeEditor === null)
      return Promise.resolve(fail(run[1] ?? "worktree is unavailable"))
    return run[0].worktreeEditor.read(path, startLine, endLine)
  }

  writeWorktree(runId: string, path: string, content: string): Promise<Result<true, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null || run[0].worktreeEditor === null)
      return Promise.resolve(fail(run[1] ?? "worktree is unavailable"))
    return run[0].worktreeEditor.write(path, content)
  }

  editWorktree(
    runId: string,
    path: string,
    oldText: string,
    newText: string,
  ): Promise<Result<true, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null || run[0].worktreeEditor === null)
      return Promise.resolve(fail(run[1] ?? "worktree is unavailable"))
    return run[0].worktreeEditor.edit(path, oldText, newText)
  }

  bashWorktree(runId: string, command: string[]): Promise<Result<WorktreeCommandView, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null || run[0].worktreeEditor === null)
      return Promise.resolve(fail(run[1] ?? "worktree is unavailable"))
    return run[0].worktreeEditor.bash(command)
  }

  async recordRevision(
    runId: string,
    payload: unknown,
    usage?: RefinementUsage | null,
  ): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["reviser"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "revision recording failed")
    if (run[0].candidate === null) return fail("candidate workspace is missing")
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null)
      return fail(parsed[1] ?? "revision payload is invalid")
    const validated = this.validation.validateRevision(parsed[0])
    if (validated[1] !== null || validated[0] === null)
      return fail(validated[1] ?? "revision schema invalid")
    const committed = await run[0].candidate.commit(
      `refinement revision ${RefinementPolicy.number(run[0].revision)}`,
    )
    if (committed[1] !== null || committed[0] === null) {
      return fail(committed[1] ?? "candidate commit failed")
    }
    const path = join(this.runState.evaluationDirectory(run[0]), "revise", "result.json")
    const written = await this.runState.writeJson(path, validated[0])
    if (written[1] !== null) return fail(written[1] ?? "revision was not written")
    const diff = await run[0].candidate.diff()
    if (diff[1] !== null || diff[0] === null) return fail(diff[1] ?? "candidate patch failed")
    const patchPath = join(this.runState.evaluationDirectory(run[0]), "candidate.patch")
    const patchWritten = await attemptAsync(() => Bun.write(patchPath, diff[0]))
    if (patchWritten[1] !== null || patchWritten[0] === 0) {
      return fail(patchWritten[1] ?? "candidate patch was not written")
    }
    run[0].revisionFile = path
    run[0].candidatePatchFile = patchPath
    this.recordUsage(run[0], "reviser", usage)
    run[0].phase = "gated"
    run[0].message = "revision recorded"
    run[0].phaseStartedAt = this.now()

    return this.runState.persist(run[0])
  }

  async gate(runId: string): Promise<Result<RefinementStatusView, string>> {
    const run = this.require(runId, ["gated"])
    if (run[1] !== null || run[0] === null) return fail(run[1] ?? "gate failed")
    if (run[0].candidate === null) return fail("candidate workspace is missing")
    const result = await this.gateRunner.run({
      workspace: run[0].candidate,
      subjectRoot: run[0].subject.root,
      evaluationDirectory: this.runState.evaluationDirectory(run[0]),
    })
    if (result[1] !== null || result[0] === null) return fail(result[1] ?? "gate failed")
    run[0].gateReport = result[0]
    const gatePath = join(this.runState.evaluationDirectory(run[0]), "gate.json")
    const written = await this.runState.writeJson(gatePath, result[0])
    if (written[1] !== null) return fail(written[1] ?? "gate report was not written")
    run[0].gateFile = gatePath
    this.recordUsage(run[0], "gate", null)
    if (!result[0].passed) {
      await this.discardCandidate(run[0])
      run[0].gateFailures++
      if (run[0].gateFailures > run[0].maxGateRetries) {
        return this.resumeAfterDeferred(run[0], `gate failure: ${result[0].failures.join("; ")}`)
      }
      run[0].attempt++
      run[0].usage = {}
      run[0].phase = "refiner"
      run[0].message = `gate failure: ${result[0].failures.join("; ")}`
      run[0].phaseStartedAt = this.now()
      return this.runState.persist(run[0])
    }
    run[0].gateFailures = 0
    const packet = await this.buildPacket(run[0])
    if (packet[1] !== null) {
      run[0].phase = "failed"
      run[0].message = packet[1] ?? "candidate packet failed"
      return this.runState.persist(run[0])
    }
    const candidatePacket = packet[0]
    const delta = await PacketDeltaBuilder.read(candidatePacket.directory)
    if (delta[1] !== null || delta[0] === null) {
      run[0].phase = "failed"
      run[0].message = delta[1] ?? "candidate delta failed"
      return this.runState.persist(run[0])
    }
    const changed = delta[0].changed_sections
    const expected = run[0].expectedDelta
    const reason = this.deltaRejection(changed, expected)
    if (reason !== null) {
      run[0].rejections.push({
        revision: run[0].revision,
        attempt: run[0].attempt,
        reason,
        planFile: run[0].planFile,
        candidatePatchFile: run[0].candidatePatchFile,
        gateFile: run[0].gateFile,
        deltaFile: join(candidatePacket.directory, "delta.json"),
        expectedDelta: expected,
        changedSections: changed,
      })
      return this.retryOrStopCandidate(run[0], reason)
    }
    run[0].message = "candidate gates passed"

    return this.runState.persist(run[0])
  }

  async dispose(): Promise<void> {
    for (const run of this.active.values()) {
      if (!run.finalized) await this.finish(run.id, false)
      await rm(run.subject.root, { recursive: true, force: true })
    }
    this.active.clear()
  }

  async stop(runId: string, message: string): Promise<Result<RefinementStatusView, string>> {
    const run = this.active.get(runId)
    if (run === undefined) return fail(`unknown refinement run: ${runId}`)
    if (run.finalized || run.phase === "finished") {
      return fail(`refinement run is already finished: ${runId}`)
    }
    await this.discardCandidate(run)
    run.phase = "failed"
    run.message = message
    run.phaseStartedAt = this.now()
    const finalized = await this.finalizeRun(run, false)
    if (finalized[1] !== null) return fail(finalized[1] ?? "stop failed")
    run.finalized = true

    return this.runState.persist(run)
  }

  async finish(runId: string, keepWorktree = false): Promise<Result<RefinementStatusView, string>> {
    const run = this.active.get(runId)
    if (run === undefined) return fail(`unknown refinement run: ${runId}`)
    if (run.finalized || run.phase === "finished") {
      return fail(`refinement run is already finished: ${runId}`)
    }
    await this.discardCandidate(run)
    const finalized = await this.finalizeRun(run, keepWorktree)
    if (finalized[1] !== null) return fail(finalized[1] ?? "finish failed")
    run.finalized = true
    run.phase = "finished"
    run.message = "finished for human review"
    run.phaseStartedAt = this.now()

    return this.runState.persist(run)
  }

  private async discardCandidate(run: ActiveRun): Promise<void> {
    if (run.candidate === null) return
    await run.workspace.discard(run.candidate)
    run.candidate = null
    run.worktreeEditor = null
  }

  private deltaRejection(
    changed: PacketDeltaSectionName[],
    expected: PacketDeltaSectionName[],
  ): string | null {
    if (changed.length === 0) return "candidate produced no generated-output change"
    if (expected.length === 0) return null
    if (expected.some((section) => changed.includes(section))) return null

    return `candidate changed ${changed.join(", ")} but planned ${expected.join(", ")}`
  }

  private async rejectCandidate(
    run: ActiveRun,
    record: EvaluationRecord,
    reason: string,
  ): Promise<Result<RefinementStatusView, string>> {
    record.rejection = reason

    return this.retryOrStopCandidate(run, reason)
  }

  private deferIssues(run: ActiveRun, issueIds: string[]): void {
    run.deferredIssueIds = [...new Set([...run.deferredIssueIds, ...issueIds])]
  }

  private async resumeAfterDeferred(
    run: ActiveRun,
    reason: string,
  ): Promise<Result<RefinementStatusView, string>> {
    this.deferIssues(run, run.plannedIssueIds)
    const deferred = new Set(run.deferredIssueIds)
    const remaining =
      run.judgment === null
        ? []
        : RefinementPolicy.actionable(run.judgment).filter((issue) => !deferred.has(issue.id))
    if (remaining.length === 0) {
      run.phase = "stopped"
      run.message = `${reason}; no plannable issues remain`
      run.phaseStartedAt = this.now()
      return this.runState.persist(run)
    }
    run.attempt++
    run.gateFailures = 0
    run.verificationRetries = 0
    run.expectedDelta = []
    run.usage = {}
    run.planFile = null
    run.plannedIssueIds = []
    run.revisionFile = null
    run.candidatePatchFile = null
    run.gateReport = null
    run.gateFile = null
    run.phase = "refiner"
    run.message = `${reason}; planning remaining issues`
    run.phaseStartedAt = this.now()
    return this.runState.persist(run)
  }

  private async retryOrStopCandidate(
    run: ActiveRun,
    reason: string,
  ): Promise<Result<RefinementStatusView, string>> {
    await this.discardCandidate(run)
    if (run.verificationRetries >= run.maxVerificationRetries) {
      return this.resumeAfterDeferred(run, `${reason}; verification retries exhausted`)
    }
    run.verificationRetries++
    run.attempt++
    run.usage = {}
    run.phase = "refiner"
    run.message = `${reason}; verification retry ${run.verificationRetries}/${run.maxVerificationRetries}`
    run.phaseStartedAt = this.now()

    return this.runState.persist(run)
  }

  private async promoteCandidate(
    run: ActiveRun,
    scorecard: Scorecard,
  ): Promise<Result<true, string>> {
    if (run.candidate === null || run.candidate.headCommit === null) {
      return fail("candidate is not committed")
    }
    const promoted = await run.workspace.promote(run.candidate)
    if (promoted[1] !== null) return promoted
    run.acceptedRevision = run.revision
    run.acceptedScorecard = scorecard
    run.acceptedPacket = run.packet
    run.candidate = null
    run.worktreeEditor = null

    return ok(true)
  }

  private async finalizeRun(run: ActiveRun, keepWorktree: boolean): Promise<Result<void, string>> {
    const diff = await run.workspace.acceptedDiff()
    if (diff[1] !== null || diff[0] === null) {
      return fail(diff[1] ?? "accepted diff failed")
    }
    const diffPath = join(run.directory, "final.patch")
    const diffWritten = await attemptAsync(() => Bun.write(diffPath, diff[0]))
    if (diffWritten[1] !== null) return fail(diffWritten[1] ?? "diff was not written")
    run.diffPath = diffPath
    const report: RefinementReport = {
      runId: run.id,
      phase: run.phase,
      message: run.message,
      manifest: this.runState.manifest(run),
      evaluations: run.evaluations,
      rejections: run.rejections,
      acceptedRevision: run.acceptedRevision,
      reportPath: "",
      diffPath,
      worktreePath: run.workspace.path,
    }
    const written = await attemptAsync(() => RefinementReportWriter.write(run.directory, report))
    if (written[1] !== null || written[0] === null) {
      return fail(written[1] ?? "report was not written")
    }
    run.reportPath = written[0]
    await this.runState.writeManifest(run)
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
        state: this.runState.persisted(run),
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
  }

  private packetViewDirectory(packet: BlindPacket): string {
    return join(packet.directory, "presented")
  }

  private async packetManifest(run: ActiveRun): Promise<Result<PacketManifest, string>> {
    if (run.packet === null) return fail("packet is unavailable")
    const store = new PacketViewStore(this.packetViewDirectory(run.packet))
    const existing = await store.manifest()
    if (existing[1] === null && existing[0] !== null) return existing
    const presented = await PacketPresenter.present(run.packet)
    if (presented[1] !== null || presented[0] === null) {
      return fail(presented[1] ?? "packet is unavailable")
    }
    return store.ensure({ version: 1, sections: presented[0].sections })
  }

  private async missingRequiredPacketSections(run: ActiveRun): Promise<Result<string[], string>> {
    if (run.packet === null) return ok([])
    const store = new PacketViewStore(this.packetViewDirectory(run.packet))
    const manifest = await store.manifest()
    if (manifest[1] !== null || manifest[0] === null) return ok([])
    const served = await store.served()
    if (served[1] !== null || served[0] === null) {
      return fail(served[1] ?? "packet read receipt is unavailable")
    }
    const read = new Set(served[0])
    return ok(
      manifest[0].sections
        .filter((section) => section.required && !read.has(section.id))
        .map((section) => section.id),
    )
  }

  private packetAttachments(packet: BlindPacket): PacketAttachment[] {
    return ["map.png", "node.png", "review.png"].map((name) => ({
      path: join(packet.directory, "view", name),
      mime: "image/png",
      filename: name,
    }))
  }

  private async buildPacket(run: ActiveRun): Promise<Result<BlindPacket, string>> {
    const outputDirectory = join(this.runState.evaluationDirectory(run), "packet")
    await mkdir(outputDirectory, { recursive: true })
    const candidate = run.candidate
    const toolRoot = candidate === null ? run.workspace.path : candidate.path
    const toolCommit =
      candidate === null ? run.workspace.baseCommit : (candidate.headCommit ?? candidate.baseCommit)
    const packet = await this.packetBuilder.build({
      subjectRoot: run.subject.root,
      subjectName: run.subject.name,
      subjectCommit: run.subject.commit,
      toolRoot,
      toolCommit,
      outputDirectory,
      ...(run.acceptedPacket === null ? {} : { previousDirectory: run.acceptedPacket.directory }),
    })
    if (packet[1] !== null || packet[0] === null) return fail(packet[1] ?? "packet failed")
    run.packet = packet[0]
    run.blindPath = null
    run.judgment = null
    run.phase = run.revision === 0 ? "blind" : "verify-blind"
    run.message = `${run.revision === 0 ? "baseline" : "candidate"} packet ready`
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
}
