/**
 * The three agents of the QA vision chain. Each is a single structured-output call through
 * `analyzeImages`, so they share the OpenAI client, model settings and strict JSON schemas
 * of the rest of cellenium. The LangGraph wiring lives in `../chain.ts`.
 */

import {
  EvalReviewSchema,
  QaAnswerSchema,
  VisionFindingsSchema,
  type EvalReview,
  type QaAnswer,
  type VisionFindings,
} from '../schemas/vision_schema.js';
import { analyzeImages, type OpenAIConnection } from '../../vision.js';

/** Used when the caller asks no question: a general QA pass over the screen. */
export const DEFAULT_QA_PROMPT =
  'Review this screen as a QA engineer. Report any visible defect: broken or missing images, overlapping or ' +
  'cut-off text, misaligned elements, error messages, empty states that look wrong, or placeholder text.';

const VISION_INSTRUCTIONS =
  'You are the vision agent of a QA assistant. Read the screenshot(s) and record only what is visibly there. ' +
  'Transcribe text exactly. Do not guess at anything hidden, cropped, too small or blurry to read: leave it out ' +
  'and lower your confidence instead. A screenshot may be cropped to one element: content cut off at the image ' +
  'edge is cropping, not a defect. Answer the user question from your observations only. ' +
  'If reviewer feedback is included, fix every point it raises.';

const EVAL_INSTRUCTIONS =
  "You are the evaluator of a QA assistant. You get the screenshot(s), the user question and another agent's " +
  'findings. Check every finding against the screenshot yourself. Reject any claim the image does not support, ' +
  'list relevant things that were missed, and check that the answer to the question follows from the evidence. ' +
  'Approve only if a QA engineer could rely on the findings. When you do not approve, write feedback that tells ' +
  'the vision agent exactly what to look at again.';

const FINAL_INSTRUCTIONS =
  'You are the final answer agent of a QA assistant. Write the answer from the verified findings only: ignore ' +
  'every claim the evaluator rejected and include what it said was missed. Do not add facts of your own. ' +
  'verdict is pass when the expectation in the question holds (or, without a specific expectation, when no ' +
  'defect is found), fail when it does not, and inconclusive when the evidence cannot decide it. ' +
  'Rate each issue: critical blocks the user, major breaks a feature, minor is a visible flaw, cosmetic is polish.';

export interface AgentCall extends OpenAIConnection {
  /** File paths or `data:image/...` URIs. */
  images: string[];
  /** Approved images to compare `images` against; sent first, labelled REFERENCE. */
  referenceImages?: string[];
  prompt: string;
}

const COMPARE_RULES =
  ' REFERENCE images show the approved look; ACTUAL images show what renders now. Compare ACTUAL with REFERENCE: ' +
  'record what each one depicts and every visible difference that matters. Unless the question says otherwise, ' +
  'ignore differences in size, crop, compression and lighting.';

/** Instructions plus the comparison rules when reference images are sent. */
const withMode = (instructions: string, call: Pick<AgentCall, 'referenceImages'>): string =>
  call.referenceImages?.length ? instructions + COMPARE_RULES : instructions;

export interface VisionAgentInput extends AgentCall {
  /** Findings and review of the previous attempt, when the evaluator sent it back. */
  previous?: { findings: VisionFindings; review: EvalReview };
}

const json = (value: unknown): string => JSON.stringify(value, null, 2);

export function visionAgent({ previous, prompt, ...call }: VisionAgentInput): Promise<VisionFindings> {
  const retry = previous
    ? `\n\nYour previous findings:\n${json(previous.findings)}\n\nReviewer feedback:\n${json(previous.review)}`
    : '';
  return analyzeImages({
    ...call,
    schema: VisionFindingsSchema,
    schemaName: 'vision_findings',
    instructions: withMode(VISION_INSTRUCTIONS, call),
    prompt: `User question: ${prompt}${retry}`,
  });
}

export function evalAgent({
  findings,
  prompt,
  ...call
}: AgentCall & { findings: VisionFindings }): Promise<EvalReview> {
  return analyzeImages({
    ...call,
    schema: EvalReviewSchema,
    schemaName: 'eval_review',
    instructions: withMode(EVAL_INSTRUCTIONS, call),
    prompt: `User question: ${prompt}\n\nFindings to check:\n${json(findings)}`,
  });
}

/** Text only on purpose: the answer is written from the reviewed evidence, not from a fresh look at the image. */
export function finalAnswerAgent({
  findings,
  review,
  prompt,
  ...connection
}: OpenAIConnection & { prompt: string; findings: VisionFindings; review: EvalReview }): Promise<QaAnswer> {
  return analyzeImages({
    ...connection,
    images: [],
    schema: QaAnswerSchema,
    schemaName: 'qa_answer',
    instructions: FINAL_INSTRUCTIONS,
    prompt: `User question: ${prompt}\n\nFindings:\n${json(findings)}\n\nEvaluator review:\n${json(review)}`,
  });
}
