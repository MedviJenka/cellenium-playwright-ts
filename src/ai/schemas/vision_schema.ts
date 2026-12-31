/**
 * Structured outputs of the QA vision chain. Every schema is a strict Zod object (all fields
 * required, nullable where optional, no extra keys) so it can be sent as an OpenAI strict JSON schema.
 */

import { z } from 'zod';

const confidence = (what: string) => z.number().min(0).max(100).describe(`${what}, from 0 to 100.`);

/** Step 1, vision agent: raw evidence read off the screenshot. */
export const VisionFindingsSchema = z.strictObject({
  summary: z.string().describe('What the screen shows, in one or two sentences.'),
  observations: z
    .array(
      z.strictObject({
        element: z.string().describe('The UI element, e.g. "Login button", "product card #2".'),
        detail: z.string().describe('What is visibly true about it: state, text, color, alignment.'),
        location: z.string().describe('Where it is on the screen, e.g. "top-right header".'),
      }),
    )
    .describe('Concrete, visible facts. One per element.'),
  visible_text: z.array(z.string()).describe('Text transcribed exactly as shown, preserving spelling and casing.'),
  potential_issues: z
    .array(
      z.strictObject({
        description: z
          .string()
          .describe('The visible defect: broken image, overlap, cut-off text, error, misalignment.'),
        location: z.string(),
      }),
    )
    .describe('Visible defects only. Empty when none are seen.'),
  answer_to_prompt: z
    .string()
    .nullable()
    .describe('Direct answer to the user question, backed by the observations; null when there is no question.'),
  confidence: confidence('Confidence that the findings are accurate and complete'),
});

export type VisionFindings = z.infer<typeof VisionFindingsSchema>;

/** Step 2, eval agent: an independent check of the vision findings against the same screenshot. */
export const EvalReviewSchema = z.strictObject({
  approved: z.boolean().describe('True when the findings are accurate enough to answer from.'),
  accuracy_score: confidence('How accurate and complete the findings are'),
  rejected_claims: z
    .array(
      z.strictObject({
        claim: z.string().describe('The finding, quoted or paraphrased.'),
        reason: z.string().describe('Why the screenshot does not support it.'),
      }),
    )
    .describe('Findings that are wrong or not visible in the screenshot.'),
  missed: z
    .array(z.string())
    .describe('Things visible in the screenshot, relevant to the question, that the findings left out.'),
  feedback: z.string().describe('Instructions for the vision agent to fix the findings; empty when approved.'),
});

export type EvalReview = z.infer<typeof EvalReviewSchema>;

/** Step 3, final answer agent: the fixed answer shape every caller gets. */
export const QaAnswerSchema = z.strictObject({
  verdict: z
    .enum(['pass', 'fail', 'inconclusive'])
    .describe(
      'pass: the expectation holds / no defects. fail: it does not / defects found. inconclusive: not enough evidence.',
    ),
  answer: z.string().describe('The answer for the QA engineer, in one to three sentences.'),
  confidence: confidence('Confidence in the verdict'),
  observations: z.array(z.string()).describe('The verified facts the verdict is based on.'),
  issues: z.array(
    z.strictObject({
      severity: z.enum(['critical', 'major', 'minor', 'cosmetic']),
      description: z.string(),
      location: z.string(),
    }),
  ),
});

export type QaAnswer = z.infer<typeof QaAnswerSchema>;
