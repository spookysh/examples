// A complete tool-calling agent in one file. It gives a model Spooky's tools, lets it
// call them until it has an answer, and records what it ran. Swap in any model the AI SDK supports.
import { createOpenAI } from "@ai-sdk/openai"
import { isSpookyError } from "@spookysh/sdk"
import type { SpookyAiTool } from "@spookysh/sdk/ai"
import { generateText, isStepCount, jsonSchema, tool, type LanguageModel, type ToolSet } from "ai"

export type ToolCall = { name: string; args: unknown; ok: boolean }

/** spookyTools() and spookyDirectTools() both return an object of tool definitions. */
export type SpookyToolSet = { readonly [name: string]: SpookyAiTool }

/** Adapts Spooky's tool definitions to the AI SDK and logs each call. */
export function toAiTools(definitions: object, calls: ToolCall[] = []): ToolSet {
  const tools: ToolSet = {}
  for (const definition of Object.values(definitions as SpookyToolSet)) {
    tools[definition.name] = tool({
      description: definition.description,
      inputSchema: jsonSchema(definition.inputSchema),
      execute: async (args: unknown, { abortSignal }) => {
        try {
          const result = await definition.execute(args, { abortSignal })
          calls.push({ name: definition.name, args, ok: true })
          return result
        } catch (error) {
          if (!isSpookyError(error)) throw error
          calls.push({ name: definition.name, args, ok: false })
          // Return the failure as data so the model can correct its arguments and retry.
          return { error: { code: error.code, message: error.message, hint: error.hint } }
        }
      },
    })
  }
  return tools
}

export async function runAgent(options: {
  model: LanguageModel
  system: string
  prompt: string
  /** The result of spookyTools() or spookyDirectTools(). */
  tools: object
  /** Model round trips before the agent must answer. */
  maxSteps?: number
}) {
  const calls: ToolCall[] = []
  const result = await generateText({
    model: options.model,
    system: options.system,
    prompt: options.prompt,
    tools: toAiTools(options.tools, calls),
    stopWhen: isStepCount(options.maxSteps ?? 6),
    maxRetries: 0,
  })
  return { answer: result.text.trim(), calls }
}

/** Reads the same model settings as the rest of this repository. */
export function modelFromEnv(env: Record<string, string | undefined> = process.env): LanguageModel {
  if (!env.OPENAI_API_KEY) throw new Error("Set OPENAI_API_KEY to run the agent")
  const provider = createOpenAI({
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
  })
  return provider.chat(env.MODEL ?? "gpt-4.1-mini")
}
