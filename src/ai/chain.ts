/**
 * QA vision chain: vision agent -> eval agent -> final answer agent, as a LangGraph state graph.
 *
 *   START -> vision -> eval --approved or out of attempts--> final -> END
 *                ^        |
 *                +--------+ rejected: the review goes back to the vision agent as feedback
 *
 * With `references` the agents compare the screenshots against approved images.
 * The answer always has the fixed `QaAnswer` shape. Its confidence never exceeds the evaluator's
 * accuracy score, and when the evaluator never approved the findings the verdict is `inconclusive`.
 */

import { DEFAULT_QA_PROMPT, evalAgent, finalAnswerAgent, visionAgent } from './agents/vision_agent.js';
import type { EvalReview, QaAnswer, VisionFindings } from './schemas/vision_schema.js';
import type { OpenAIConnection } from '../vision.js';

/** A screenshot: a file path, a `data:image/...` URI, or the Buffer `page.screenshot()` returns. */
export type ScreenshotInput = string | Buffer;

export interface QaChainRequest extends OpenAIConnection {
  /** One or more screenshots of the screen under test. */
  screenshots: ScreenshotInput | ScreenshotInput[];
  /** What to check, e.g. "Is the cart badge showing 2?". Omitted: a general defect review. */
  prompt?: string;
  /** Approved images to compare the screenshots with. Turns the chain into a comparison. */
  references?: ScreenshotInput[];
  /** What the target is and any app-specific rules, e.g. "a product card from a clothing store". */
  context?: string;
  /** Vision passes before answering with what is there. Default 2 (one retry). */
  maxAttempts?: number;
  /** Per-agent model overrides, e.g. a stronger model for the evaluator. Fall back to `model` / OPENAI_MODEL. */
  models?: { vision?: string; eval?: string; final?: string };
}

export interface QaChainResult {
  answer: QaAnswer;
  /** The findings the answer was written from (the last vision pass). */
  findings: VisionFindings;
  review: EvalReview;
  /** True when the evaluator approved the findings. */
  approved: boolean;
  /** Vision passes run. */
  attempts: number;
}

function toImage(screenshot: ScreenshotInput): string {
  if (typeof screenshot === 'string') {
    return screenshot;
  }
  // page.screenshot() is PNG unless `type: 'jpeg'` was passed; JPEG starts with FF D8.
  const mime = screenshot[0] === 0xff && screenshot[1] === 0xd8 ? 'image/jpeg' : 'image/png';
  return `data:${mime};base64,${screenshot.toString('base64')}`;
}

/** Applied after the final agent, so the answer can never claim more certainty than the review allows. */
export function guardAnswer(answer: QaAnswer, review: EvalReview): QaAnswer {
  return {
    ...answer,
    verdict: review.approved ? answer.verdict : 'inconclusive',
    confidence: Math.min(answer.confidence, review.accuracy_score),
  };
}

async function buildGraph(request: QaChainRequest, maxAttempts: number) {
  // Imported here so `import 'cellenium'` does not load LangGraph for tests that never use the chain.
  const { Annotation, END, START, StateGraph } = await import('@langchain/langgraph');
  const { client, model, models = {} } = request;
  const connection = (override?: string): OpenAIConnection => ({ client, model: override ?? model });

  const State = Annotation.Root({
    images: Annotation<string[]>,
    references: Annotation<string[]>,
    prompt: Annotation<string>,
    attempts: Annotation<number>,
    findings: Annotation<VisionFindings | undefined>,
    review: Annotation<EvalReview | undefined>,
    answer: Annotation<QaAnswer | undefined>,
  });
  type S = typeof State.State;

  const need = <T>(value: T | undefined, what: string): T => {
    if (value === undefined) {
      throw new Error(`QA chain: ${what} missing from state`);
    }
    return value;
  };

  return new StateGraph(State)
    .addNode('vision', async (state: S) => ({
      findings: await visionAgent({
        ...connection(models.vision),
        images: state.images,
        referenceImages: state.references,
        prompt: state.prompt,
        previous: state.findings && state.review ? { findings: state.findings, review: state.review } : undefined,
      }),
      attempts: state.attempts + 1,
    }))
    .addNode('eval', async (state: S) => ({
      review: await evalAgent({
        ...connection(models.eval),
        images: state.images,
        referenceImages: state.references,
        prompt: state.prompt,
        findings: need(state.findings, 'findings'),
      }),
    }))
    .addNode('final', async (state: S) => {
      const review = need(state.review, 'review');
      const answer = await finalAnswerAgent({
        ...connection(models.final),
        prompt: state.prompt,
        findings: need(state.findings, 'findings'),
        review,
      });
      return { answer: guardAnswer(answer, review) };
    })
    .addEdge(START, 'vision')
    .addEdge('vision', 'eval')
    .addConditionalEdges('eval', (state: S) =>
      state.review?.approved || state.attempts >= maxAttempts ? 'final' : 'vision',
    )
    .addEdge('final', END)
    .compile();
}

/** Ask the QA vision chain about screenshots and get a reviewed answer in the fixed `QaAnswer` shape. */
export async function runQaChain(request: QaChainRequest): Promise<QaChainResult> {
  const screenshots = [request.screenshots].flat();
  if (screenshots.length === 0) {
    throw new Error('runQaChain needs at least one screenshot');
  }
  const maxAttempts = Math.max(1, request.maxAttempts ?? 2);
  const graph = await buildGraph(request, maxAttempts);
  const references = (request.references ?? []).map(toImage);
  const question =
    request.prompt?.trim() || (references.length > 0 ? 'Does ACTUAL match REFERENCE?' : DEFAULT_QA_PROMPT);

  const state = await graph.invoke(
    {
      images: screenshots.map(toImage),
      references,
      prompt: request.context ? `Context: ${request.context}\n${question}` : question,
      attempts: 0,
    },
    // Each attempt is two steps (vision, eval), plus final.
    { recursionLimit: maxAttempts * 2 + 5 },
  );

  if (!state.answer || !state.findings || !state.review) {
    throw new Error('QA chain finished without an answer');
  }
  return {
    answer: state.answer,
    findings: state.findings,
    review: state.review,
    approved: state.review.approved,
    attempts: state.attempts,
  };
}
