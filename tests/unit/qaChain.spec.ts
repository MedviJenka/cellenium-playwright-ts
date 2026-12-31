import { expect, test } from '@playwright/test';
import type OpenAI from 'openai';
import { z } from 'zod';
import { guardAnswer, runQaChain } from '../../src/ai/chain.js';
import {
  EvalReviewSchema,
  QaAnswerSchema,
  VisionFindingsSchema,
  type EvalReview,
  type QaAnswer,
  type VisionFindings,
} from '../../src/ai/schemas/vision_schema.js';

type CreateBody = OpenAI.Chat.ChatCompletionCreateParamsNonStreaming;

/** A fake OpenAI client that replays JSON `replies` in order and records every request body. */
function scriptedClient(replies: unknown[]): { client: OpenAI; bodies: CreateBody[] } {
  const bodies: CreateBody[] = [];
  const create = (body: CreateBody) => {
    bodies.push(structuredClone(body));
    if (replies.length === 0) {
      return Promise.reject(new Error('no scripted reply left'));
    }
    const content = JSON.stringify(replies.shift());
    return Promise.resolve({ choices: [{ message: { role: 'assistant', content, refusal: null } }] });
  };
  return { client: { chat: { completions: { create } } } as unknown as OpenAI, bodies };
}

const findings: VisionFindings = {
  summary: 'Cart page with two items.',
  observations: [{ element: 'cart badge', detail: 'shows 2', location: 'top-right header' }],
  visible_text: ['Your Cart', '2'],
  potential_issues: [],
  answer_to_prompt: 'Yes, the badge shows 2.',
  confidence: 90,
};
const approved: EvalReview = { approved: true, accuracy_score: 85, rejected_claims: [], missed: [], feedback: '' };
const rejected: EvalReview = {
  approved: false,
  accuracy_score: 40,
  rejected_claims: [{ claim: 'badge shows 2', reason: 'it shows 3' }],
  missed: [],
  feedback: 'Read the badge again.',
};
const answer: QaAnswer = {
  verdict: 'pass',
  answer: 'The cart badge shows 2.',
  confidence: 95,
  observations: ['cart badge shows 2'],
  issues: [],
};

const shot = 'data:image/png;base64,SHOT';
const userText = (body: CreateBody | undefined): string => {
  const content = body?.messages[1]?.content;
  return Array.isArray(content) ? content.map((part) => (part.type === 'text' ? part.text : '')).join('\n') : '';
};
const imageCount = (body: CreateBody | undefined): number => {
  const content = body?.messages[1]?.content;
  return Array.isArray(content) ? content.filter((part) => part.type === 'image_url').length : 0;
};

for (const [name, schema] of Object.entries({ VisionFindingsSchema, EvalReviewSchema, QaAnswerSchema })) {
  test(`${name} satisfies OpenAI strict mode`, () => {
    const json = z.toJSONSchema(schema) as { required: string[]; properties: object; additionalProperties: boolean };
    expect(json.additionalProperties).toBe(false);
    expect(json.required.sort()).toEqual(Object.keys(json.properties).sort());
  });
}

test('approved findings go vision -> eval -> final', async () => {
  const { client, bodies } = scriptedClient([findings, approved, answer]);

  const result = await runQaChain({ client, model: 'openai/test-model', screenshots: shot, prompt: 'Badge shows 2?' });

  expect(bodies.map((body) => body.response_format)).toMatchObject([
    { json_schema: { name: 'vision_findings' } },
    { json_schema: { name: 'eval_review' } },
    { json_schema: { name: 'qa_answer' } },
  ]);
  // Vision and eval see the screenshot; the final agent answers from the reviewed evidence only.
  expect(bodies.map(imageCount)).toEqual([1, 1, 0]);
  expect(userText(bodies[1])).toContain('Badge shows 2?');
  expect(userText(bodies[1])).toContain('cart badge');
  expect(result).toEqual({
    answer: { ...answer, confidence: 85 },
    findings,
    review: approved,
    approved: true,
    attempts: 1,
  });
});

test('a rejected review sends its feedback back to the vision agent', async () => {
  const fixed = { ...findings, answer_to_prompt: 'No, the badge shows 3.' };
  const { client, bodies } = scriptedClient([findings, rejected, fixed, approved, { ...answer, verdict: 'fail' }]);

  const result = await runQaChain({ client, model: 'test-model', screenshots: shot, prompt: 'Badge shows 2?' });

  expect(bodies).toHaveLength(5);
  expect(userText(bodies[2])).toContain('Read the badge again.');
  expect(result.findings).toEqual(fixed);
  expect(result.attempts).toBe(2);
  expect(result.answer.verdict).toBe('fail');
});

test('never approved: answers after maxAttempts, as inconclusive', async () => {
  const { client, bodies } = scriptedClient([findings, rejected, answer]);

  const result = await runQaChain({ client, model: 'test-model', screenshots: shot, maxAttempts: 1 });

  expect(bodies).toHaveLength(3);
  expect(result.approved).toBe(false);
  expect(result.answer.verdict).toBe('inconclusive');
  expect(result.answer.confidence).toBe(40);
});

test('without a prompt the chain runs a general defect review', async () => {
  const { client, bodies } = scriptedClient([findings, approved, answer]);

  await runQaChain({ client, model: 'test-model', screenshots: [Buffer.from('png')] });

  expect(userText(bodies[0])).toContain('Review this screen as a QA engineer');
  const image = (bodies[0]?.messages[1]?.content as OpenAI.Chat.ChatCompletionContentPart[])[1];
  expect(image).toEqual({
    type: 'image_url',
    image_url: { url: `data:image/png;base64,${Buffer.from('png').toString('base64')}` },
  });
});

test('per-agent models override the default model', async () => {
  const { client, bodies } = scriptedClient([findings, approved, answer]);

  await runQaChain({ client, model: 'base', models: { eval: 'openai/strong' }, screenshots: shot });

  expect(bodies.map((body) => body.model)).toEqual(['base', 'strong', 'base']);
});

test('no screenshots is an error', async () => {
  await expect(runQaChain({ screenshots: [] })).rejects.toThrow('at least one screenshot');
});

test('guardAnswer caps confidence at the review accuracy', () => {
  expect(guardAnswer(answer, approved)).toEqual({ ...answer, confidence: 85 });
});

test('references turn the chain into a comparison, labelled REFERENCE then ACTUAL', async () => {
  const { client, bodies } = scriptedClient([findings, approved, answer]);

  await runQaChain({
    client,
    model: 'test-model',
    screenshots: shot,
    references: ['data:image/png;base64,REF'],
    context: 'a product card',
  });

  for (const body of bodies.slice(0, 2)) {
    expect(body.messages[0]?.content).toContain('Compare ACTUAL with REFERENCE');
    expect(userText(body)).toContain('REFERENCE (expected), 1 image(s):');
    expect(imageCount(body)).toBe(2);
  }
  expect(userText(bodies[0])).toContain('Context: a product card\nDoes ACTUAL match REFERENCE?');
  expect(bodies[2]?.messages[0]?.content).not.toContain('Compare ACTUAL');
});
