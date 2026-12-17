import type { ChecklistRunDetailView } from "./types"

const PHASES = ["triage", "implement", "gate", "review", "commit"] as const

export class ChecklistTerminalView {
  static render(detail: ChecklistRunDetailView): string {
    const run = detail.run
    const lines: string[] = []
    lines.push(`CHECKLIST ${run.status.toUpperCase()}  ${run.run_id}`)
    lines.push(`branch ${run.branch}`)
    lines.push("")
    const current = run.current
    if (current === null) {
      lines.push(`no active item · ${run.message}`)
    } else {
      lines.push(`ACTIVE ${current.id}  ${current.title}`)
      lines.push(
        `attempt ${current.attempt} · window ${current.worker_windows} · stalls ${current.worker_stalls} · phase ${current.phase}`,
      )
      const activePhase = current.phase === "retry" ? "implement" : current.phase
      const stepper = PHASES.map((phase) => {
        const label = phase === "implement" && current.phase === "retry" ? "retry" : phase
        return phase === activePhase ? `[${label.toUpperCase()}]` : ` ${label} `
      }).join(" -> ")
      lines.push(stepper)
      if (current.defects.length > 0) {
        lines.push(`defects: ${ChecklistTerminalView.oneline(current.defects.join("; "), 140)}`)
      }
    }
    lines.push("")
    lines.push(
      `accepted ${run.accepted.length} · blocked ${run.blocked.length} · role ${
        detail.active_role === null
          ? "none"
          : `${detail.active_role.agent.replace("spec-checklist-", "")} (pid ${detail.active_role.pid})`
      }`,
    )
    if (run.message !== "") lines.push(`status: ${ChecklistTerminalView.oneline(run.message, 150)}`)
    lines.push("")
    lines.push("ITEMS")
    const items = detail.items
    const visible = items.filter((item) => item.state !== "pending").slice(-12)
    const pending = items.filter((item) => item.state === "pending").slice(0, 6)
    for (const item of [...visible, ...pending]) {
      const mark =
        item.state === "accepted"
          ? "[x]"
          : item.state === "blocked"
            ? "[!]"
            : item.state === "active"
              ? "[>]"
              : "[ ]"
      lines.push(`  ${mark} ${item.id.padEnd(5)} ${ChecklistTerminalView.oneline(item.title, 100)}`)
    }
    const remaining = items.length - visible.length - pending.length
    if (remaining > 0) lines.push(`  ... ${remaining} more pending items`)
    if (run.blocked.length > 0) {
      lines.push("")
      lines.push("BLOCKED")
      for (const item of run.blocked) {
        lines.push(
          `  ${item.id} ${ChecklistTerminalView.oneline(item.reason, 150)}${item.needs_human ? " [human decision]" : ""}`,
        )
      }
    }
    if (run.accepted.length > 0) {
      lines.push("")
      lines.push("ACCEPTED")
      for (const item of run.accepted.slice(-6)) {
        lines.push(
          `  ${item.id} ${item.commit.slice(0, 10)} ${ChecklistTerminalView.oneline(item.title, 90)}`,
        )
      }
    }
    lines.push("")
    lines.push("TIMELINE")
    for (const event of [...detail.events].slice(-8).reverse()) {
      lines.push(
        `  ${event.at.slice(11, 19)} ${event.kind.padEnd(22)} ${ChecklistTerminalView.oneline(event.message, 110)}`,
      )
    }
    lines.push("")
    lines.push(`OUTPUT ${detail.log_tail?.name ?? "(no log yet)"}`)
    const tail =
      detail.log_tail?.text
        .split(/\r?\n/)
        .filter((line) => line.trim() !== "")
        .slice(-8) ?? []
    if (tail.length === 0) lines.push("  waiting for role output")
    for (const line of tail) {
      lines.push(`  ${ChecklistTerminalView.oneline(line, 150)}`)
    }
    if (detail.changes !== null && detail.changes.paths.length > 0) {
      lines.push("")
      lines.push(`WORKTREE ${detail.changes.paths.length} changed files`)
      for (const line of detail.changes.diff_stat.split(/\r?\n/).slice(-5)) {
        lines.push(`  ${line}`)
      }
    }
    lines.push("")
    lines.push("[Ctrl-C] cancel run · live updates every 500ms")
    return `${lines.join("\n")}\n`
  }

  private static oneline(text: string, limit: number): string {
    const clean = text.replaceAll(/\s+/g, " ").trim()
    return clean.length <= limit ? clean : `${clean.slice(0, limit - 1)}…`
  }
}
