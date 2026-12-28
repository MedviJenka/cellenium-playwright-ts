import { expect, test } from '@playwright/test';
import type OpenAI from 'openai';
import { z } from 'zod';
import { AgentStepLimitError, defineTool, runAgent, type AgentStep } from '../../src/agent.js';

type CreateBody = OpenAI.Chat.ChatCompletionCreateParamsNonStreaming;
type ScriptedMessage = Partial<OpenAI.Chat.ChatCompletionMessage>;

/** A fake OpenAI client that replays `replies` in order and records every request body. */
function scriptedClient(replies: ScriptedMessage[]): { client: OpenAI; bodies: CreateBody[] } {
  const bodies: CreateBody[] = [];
  const create = (body: CreateBody) => {
    // Deep copy: the agent keeps appending to the same messages array.
    bodies.push(structuredClone(body));
    const message = replies.shift();
    if (!message) {
      return Promise.reject(new Error('no scripted reply left'));
    }
    return Promise.resolve({ choices: [{ message: { role: 'assistant', content: null, refusal: null, ...message } }] });
  };
  return { client: { chat: { completions: { create } } } as unknown as OpenAI, bodies };
}

const toolCall = (id: string, name: string, args: unknown): OpenAI.Chat.ChatCompletionMessageToolCall => ({
  id,
  type: 'function',
  function: { name, arguments: JSON.stringify(args) },
});

const Answer = z.strictObject({ total: z.number() });

const add = defineTool({
  name: 'add',
  description: 'Add two numbers.',
  parameters: z.strictObject({ a: z.number(), b: z.number() }),
  run: ({ a, b }) => String(a + b),
});

const base = { schema: Answer, schemaName: 'answer', instructions: 'Use the tools.', prompt: 'What is 2 + 3?', model: 'openai/test-model' };

test('runs tool calls and returns the validated final answer', async () => {
  const { client, bodies } = scriptedClient([
    { tool_calls: [toolCall('c1', 'add', { a: 2, b: 3 })] },
    { content: JSON.stringify({ total: 5 }) },
  ]);
  const seen: AgentStep[] = [];

  const result = await runAgent({ ...base, client, tools: [add], onStep: (step) => void seen.push(step) });

  expect(result.output).toEqual({ total: 5 });
  expect(seen).toHaveLength(1);
  expect(result.steps[0]?.toolCalls[0]).toMatchObject({ name: 'add', args: { a: 2, b: 3 }, output: { text: '5' }, failed: false });
  expect(bodies[0]?.model).toBe('test-model');
  expect(bodies[1]?.messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: '5' });
});

test('tools are sent as strict function schemas', async () => {
  const { client, bodies } = scriptedClient([{ content: JSON.stringify({ total: 0 }) }]);

  await runAgent({ ...base, client, tools: [add] });

  const [tool] = bodies[0]?.tools ?? [];
  expect(tool).toMatchObject({ type: 'function', function: { name: 'add', strict: true } });
  const parameters = (tool as OpenAI.Chat.ChatCompletionFunctionTool).function.parameters as Record<string, unknown>;
  expect(parameters).toMatchObject({ additionalProperties: false, required: ['a', 'b'] });
  expect(parameters).not.toHaveProperty('$schema');
});

test('bad arguments, unknown tools and thrown errors go back to the model', async () => {
  const broken = defineTool({
    name: 'broken',
    description: 'Always fails.',
    parameters: z.strictObject({}),
    run: () => {
      throw new Error('element not found');
    },
  });
  const { client, bodies } = scriptedClient([
    { tool_calls: [toolCall('c1', 'add', { a: 'two', b: 3 }), toolCall('c2', 'missing', {}), toolCall('c3', 'broken', {})] },
    { content: JSON.stringify({ total: 5 }) },
  ]);

  const result = await runAgent({ ...base, client, tools: [add, broken] });

  expect(result.steps[0]?.toolCalls.map((call) => call.failed)).toEqual([true, true, true]);
  const toolMessages = bodies[1]?.messages.filter((message) => message.role === 'tool').map((message) => message.content);
  expect(toolMessages?.[1]).toBe('Error: unknown tool "missing"');
  expect(toolMessages?.[2]).toBe('Error: element not found');
  expect(toolMessages?.[0]).toMatch(/^Error: /);
});

test('images returned by tools are shown to the model in a user message', async () => {
  const look = defineTool({
    name: 'look',
    description: 'Screenshot.',
    parameters: z.strictObject({}),
    run: () => ({ text: 'took a screenshot', images: ['data:image/png;base64,AAAA'] }),
  });
  const { client, bodies } = scriptedClient([{ tool_calls: [toolCall('c1', 'look', {})] }, { content: JSON.stringify({ total: 1 }) }]);

  await runAgent({ ...base, client, tools: [look] });

  expect(bodies[1]?.messages.at(-1)).toEqual({
    role: 'user',
    content: [
      { type: 'text', text: 'Images returned by: look' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
    ],
  });
});

test('stops with AgentStepLimitError after maxSteps turns', async () => {
  const { client } = scriptedClient([
    { tool_calls: [toolCall('c1', 'add', { a: 1, b: 1 })] },
    { tool_calls: [toolCall('c2', 'add', { a: 1, b: 1 })] },
  ]);

  const error = await runAgent({ ...base, client, tools: [add], maxSteps: 2 }).catch((caught: unknown) => caught);

  expect(error).toBeInstanceOf(AgentStepLimitError);
  expect((error as AgentStepLimitError).steps).toHaveLength(2);
});

test('a refusal is reported as an error', async () => {
  const { client } = scriptedClient([{ refusal: 'cannot help' }]);

  await expect(runAgent({ ...base, client, tools: [add] })).rejects.toThrow('the agent model refused: cannot help');
});
