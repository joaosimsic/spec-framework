import { z } from "zod"

export type ToolContent =
  { type: "text"; text: string } | { type: "file"; uri: string; mime: string; name?: string }

export interface ToolResult {
  content: string | ToolContent[]
  metadata?: Record<string, unknown>
}

export interface PluginToolContext {
  sessionID: string
  directory: string
}

export interface ToolDefinition {
  description: string
  input: z.ZodObject<z.ZodRawShape>
  execute(input: unknown, context: PluginToolContext): Promise<ToolResult>
}

export function defineTool<Shape extends z.ZodRawShape>(definition: {
  description: string
  input?: Shape
  execute: (input: z.infer<z.ZodObject<Shape>>, context: PluginToolContext) => Promise<ToolResult>
}): ToolDefinition {
  const shape = definition.input ?? ({} as Shape)
  const input = z.object(shape)

  return {
    description: definition.description,
    input,
    execute: (value, context) => definition.execute(value as z.infer<z.ZodObject<Shape>>, context),
  }
}
