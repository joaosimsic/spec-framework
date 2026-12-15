import type { PluginAgentDefinition } from "../plugin/opencode/src/agents"
import type { ToolContent, ToolResult } from "../plugin/opencode/src/tool"

export function contentOf(result: ToolResult | undefined): string {
  const content = result?.content
  if (typeof content === "string") return content
  if (content === undefined) return ""

  return content.map((part) => (part.type === "text" ? part.text : "")).join("")
}

export function fileContents(result: ToolResult | undefined): Array<{
  type: "file"
  uri: string
  mime: string
  name?: string
}> {
  const content: string | ToolContent[] | undefined = result?.content
  if (!Array.isArray(content)) return []

  return content.filter(
    (part): part is Extract<ToolContent, { type: "file" }> => part.type === "file",
  )
}

export function effectOf(
  agent: PluginAgentDefinition | undefined,
  action: string,
): string | undefined {
  return agent?.permissions.find((rule) => rule.action === action)?.effect
}

export function allows(agent: PluginAgentDefinition | undefined, action: string): boolean {
  return effectOf(agent, action) === "allow"
}
