import type { WorkbenchFlowAccess } from "../../types"
import { HumanLabel } from "./human-label"
import type { PipelineAccessGroup } from "./pipeline-types"

export class PipelineAccessGroups {
  static build(accesses: WorkbenchFlowAccess[]): PipelineAccessGroup[] {
    const groups = new Map<string, PipelineAccessGroup>()
    for (const access of accesses) {
      const group = groups.get(access.channel) ?? {
        key: access.channel,
        label: PipelineAccessGroups.label(access.channel),
        rows: [],
      }
      group.rows.push({
        id: `${access.nodeId}:${access.source}:${access.line}`,
        label: access.source,
        line: access.line,
        target: access.target ?? null,
      })
      groups.set(access.channel, group)
    }

    return [...groups.values()].sort((left, right) => right.rows.length - left.rows.length)
  }

  private static label(channel: string): string {
    const human = HumanLabel.of(channel.replaceAll("_", " "))

    return human.charAt(0).toUpperCase() + human.slice(1)
  }
}
