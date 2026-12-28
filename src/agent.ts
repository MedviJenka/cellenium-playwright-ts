/**
 * Multi-step agent: the model calls your tools in a loop until it answers with a strict Zod schema.
 *
 * Plain OpenAI chat completions with function tools and structured outputs, no agent framework.
 * Each turn the model either calls tools (we run them and send the results back) or replies
 * with the final JSON, which is validated against `schema`.
 */

import type OpenAI from 'openai';
import type { z } from 'zod';
import { buildVisionMessages, connect, encodeImage, strictJsonSchema, type OpenAIConnection } from './vision.js';

/** What a tool sends back to the model. Images (paths or data URIs) are shown to the model after the tool results. */
export interface ToolOutput {
  text: string;
  images?: string[];
}

export interface AgentTool<P extends z.ZodObject = z.ZodObject> {
  /** Function name the model calls (letters, digits, underscores and dashes). */
  name: string;
  description: string;
  /** Strict Zod object: every field required (use `.nullable()` for optional ones), no extra keys. */
  parameters: P;
  run(args: z.output<P>): Promise<string | ToolOutput> | string | ToolOutput;
}

/** Identity helper so `run` gets its argument type from `parameters`. */
export function defineTool<P extends z.ZodObject>(tool: AgentTool<P>): AgentTool<P> {
  return tool;
}

export interface ToolCallRecord {
  name: string;
  args: unknown;
  output: ToolOutput;
  /** True when the arguments were invalid or the tool threw; the error text was sent to the model. */
  failed: boolean;
}

export interface AgentStep {
  /** 1-based turn number. */
  step: number;
  /** Text the model wrote alongside its tool calls, if any. */
  thought: string | null;
  toolCalls: ToolCallRecord[];
}

export interface AgentRequest<S extends z.ZodObject> extends OpenAIConnection {
  /** Strict Zod object of the final answer. */
  schema: S;
  /** Name of that JSON schema (letters, digits and underscores). */
  schemaName: string;
  /** System instructions: the agent's role, how to use the tools and when to stop. */
  instructions: string;
  prompt: string;
  /** Images sent with the prompt. */
  images?: string[];
  /** Expected-looking sample images, sent before `images` and labelled REFERENCE. */
  referenceImages?: string[];
  // Tools of different parameter types share one array, so the element type is erased here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tools: AgentTool<any>[];
  /** Model turns before giving up. Default 10. */
  maxSteps?: number;
  /** Called after every turn that ran tools, e.g. to attach screenshots to a test report. */
  onStep?: (step: AgentStep) => void | Promise<void>;
}

export interface AgentResult<T> {
  output: T;
  steps: AgentStep[];
}

export class AgentStepLimitError extends Error {
  constructor(
    readonly steps: AgentStep[],
    maxSteps: number,
  ) {
    super(`the agent did not finish within ${maxSteps} steps`);
    this.name = 'AgentStepLimitError';
  }
}

function toChatTool(tool: AgentTool): OpenAI.Chat.ChatCompletionFunctionTool {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      strict: true,
      parameters: strictJsonSchema(tool.parameters),
    },
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function runTool(tool: AgentTool | undefined, name: string, rawArgs: string): Promise<ToolCallRecord> {
  if (!tool) {
    return { name, args: rawArgs, output: { text: `Error: unknown tool "${name}"` }, failed: true };
  }
  let args: unknown = rawArgs;
  try {
    const parsed = tool.parameters.parse(JSON.parse(rawArgs));
    args = parsed;
    const result = await tool.run(parsed);
    return { name, args, output: typeof result === 'string' ? { text: result } : result, failed: false };
  } catch (error) {
    // Fed back to the model so it can correct itself instead of failing the whole run.
    return { name, args, output: { text: `Error: ${errorText(error)}` }, failed: true };
  }
}

/** Run the tool-calling loop until the model returns a final answer matching `schema`. */
export async function runAgent<S extends z.ZodObject>(request: AgentRequest<S>): Promise<AgentResult<z.output<S>>> {
  const { openai, model } = await connect(request);
  const maxSteps = request.maxSteps ?? 10;
  const toolsByName = new Map(request.tools.map((tool) => [tool.name, tool]));
  const messages = buildVisionMessages(
    request.prompt,
    request.images ?? [],
    request.instructions,
    request.referenceImages,
  );
  const steps: AgentStep[] = [];

  for (let step = 1; step <= maxSteps; step++) {
    const completion = await openai.chat.completions.create({
      model,
      messages,
      tools: request.tools.map(toChatTool),
      response_format: {
        type: 'json_schema',
        json_schema: { name: request.schemaName, strict: true, schema: strictJsonSchema(request.schema) },
      },
    });
    const message = completion.choices[0]?.message;
    if (!message) {
      throw new Error('the agent model returned no message');
    }

    const calls = (message.tool_calls ?? []).filter((call) => call.type === 'function');
    if (calls.length === 0) {
      if (message.refusal) {
        throw new Error(`the agent model refused: ${message.refusal}`);
      }
      if (!message.content) {
        throw new Error('the agent model returned no content');
      }
      return { output: request.schema.parse(JSON.parse(message.content)), steps };
    }

    messages.push({ role: 'assistant', content: message.content, tool_calls: calls });
    const records: ToolCallRecord[] = [];
    for (const call of calls) {
      // Sequential on purpose: browser tools act on one shared page.
      const record = await runTool(toolsByName.get(call.function.name), call.function.name, call.function.arguments);
      records.push(record);
      messages.push({ role: 'tool', tool_call_id: call.id, content: record.output.text });
    }

    // Tool messages are text-only, so images returned by tools follow as one user message.
    const images = records.flatMap((record) =>
      (record.output.images ?? []).map((image) => ({ name: record.name, image })),
    );
    if (images.length > 0) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: `Images returned by: ${images.map(({ name }) => name).join(', ')}` },
          ...images.map(({ image }) => ({ type: 'image_url' as const, image_url: { url: encodeImage(image) } })),
        ],
      });
    }

    const record: AgentStep = { step, thought: message.content, toolCalls: records };
    steps.push(record);
    await request.onStep?.(record);
  }

  throw new AgentStepLimitError(steps, maxSteps);
}
