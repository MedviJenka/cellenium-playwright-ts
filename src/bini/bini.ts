import { writeFile } from 'node:fs/promises';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { z } from 'zod';
import { runAgent, type AgentStep } from '../agent.js';
import { analyzeImages, encodeImage } from '../vision.js';
import { getConfig } from '../settings.js';
import { browserTools } from './browserTools.js';

/**
 * bini: AI checks for any page or element, built on cellenium's `analyzeImages` and `runAgent`.
 *
 * bini knows nothing about the app under test. The caller names the target (a Page or a Locator)
 * and says in plain words what should be true; bini looks at the rendered pixels and answers
 * with a structured verdict. App knowledge (what a product card is, which photo is right) stays
 * in the tests and their data.
 */

/** Anything bini can screenshot: a whole page or one element. */
export type BiniTarget = Page | Locator;

export const CheckVerdictSchema = z.strictObject({
  observed: z.string().describe('What the screenshot actually shows that is relevant to the expectation, briefly.'),
  passed: z.boolean().describe('True only if the screenshot clearly satisfies the expectation.'),
  reason: z.string().describe('One sentence explaining the verdict.'),
  confidence: z.number().min(0).max(100).describe('Confidence in the verdict, from 0 to 100.'),
});

export type CheckVerdict = z.infer<typeof CheckVerdictSchema>;

const CHECK_INSTRUCTIONS =
  'You are a QA engineer reviewing a screenshot of a web application. You are given an expectation. ' +
  'Decide whether the screenshot satisfies it. A placeholder, a broken image, an error, missing content ' +
  'or content that contradicts the expectation is a failure. Judge only what is visible; do not assume.';

export const CompareVerdictSchema = z.strictObject({
  reference_depicts: z.string().describe('What the REFERENCE image shows, in a short noun phrase.'),
  actual_depicts: z.string().describe('What the ACTUAL image shows, in a short noun phrase.'),
  matches: z.boolean().describe('True only if ACTUAL matches REFERENCE in the respects that matter.'),
  differences: z.array(z.string()).describe('Visible differences between the two, most important first.'),
  reason: z.string().describe('One sentence explaining the verdict.'),
  confidence: z.number().min(0).max(100).describe('Confidence in the verdict, from 0 to 100.'),
});

export type CompareVerdict = z.infer<typeof CompareVerdictSchema>;

const COMPARE_INSTRUCTIONS =
  'You are a QA engineer comparing what a web application renders now against an approved image. ' +
  'The REFERENCE image is the approved look. The ACTUAL image is what the page renders now. ' +
  'Decide whether ACTUAL shows the same thing as REFERENCE. A placeholder, a broken image or different content ' +
  'is a mismatch. Unless told otherwise, ignore differences in size, crop, compression and lighting. ' +
  'Judge only what is visible.';

export const ExplorationVerdictSchema = z.strictObject({
  goal_met: z.boolean().describe('True only if the goal was reached and its outcome was confirmed on the page.'),
  observations: z.array(z.string()).describe('What was seen along the way, especially anything that looked wrong.'),
  reason: z.string().describe('One sentence explaining the verdict.'),
  confidence: z.number().min(0).max(100).describe('Confidence in the verdict, from 0 to 100.'),
});

export type ExplorationVerdict = z.infer<typeof ExplorationVerdictSchema>;

const EXPLORE_INSTRUCTIONS =
  'You are a QA engineer testing a web application through a real browser. You are given a goal. ' +
  'Use read_page to find elements by role and accessible name, act with click, fill, select_option and goto, ' +
  'and use screenshot to check what a user would actually see. Do not guess names: read the page first. ' +
  'If an action fails, read the page again and try a different element. ' +
  'When the goal is reached, confirm it on the page and answer. If the goal cannot be reached, or the page shows ' +
  'something wrong (broken images, wrong data, missing content, errors), stop and answer with goal_met false.';

export interface BiniOptions {
  /** Label for the files bini attaches to the report. Defaults to the expectation or goal. */
  name?: string;
  /** What the target is and any app-specific rules, e.g. "a product card from a clothing store". */
  context?: string;
}

export interface ExploreOptions extends BiniOptions {
  /** Model turns before giving up. Default 15. */
  maxSteps?: number;
}

export interface AskRequest<S extends z.ZodObject> extends BiniOptions {
  /** Strict Zod object the model must fill. */
  schema: S;
  /** Name of that JSON schema (letters, digits and underscores). */
  schemaName: string;
  /** System instructions: what to look for and how to judge it. */
  instructions: string;
  prompt: string;
  /** Approved images (file paths or data URIs) to send first, labelled REFERENCE. */
  referenceImages?: string[];
}

/** True when an OpenAI model and key are configured; bini tests are skipped otherwise. */
export function isBiniConfigured(): boolean {
  const { OPENAI_MODEL, OPENAI_API_KEY } = getConfig();
  return Boolean(OPENAI_MODEL && OPENAI_API_KEY);
}

const isPage = (target: BiniTarget): target is Page => 'goto' in target;

const withContext = (prompt: string, context?: string): string => (context ? `Context: ${context}\n${prompt}` : prompt);

export class Bini {
  constructor(private readonly testInfo: TestInfo) {}

  /**
   * Checks one plain-language expectation against a screenshot of the target.
   *
   * @example await bini.check(page.getByRole('img', { name: 'Logo' }), 'shows the company logo, not a broken image')
   */
  async check(target: BiniTarget, expectation: string, options: BiniOptions = {}): Promise<CheckVerdict> {
    return this.ask(target, {
      ...options,
      name: options.name ?? expectation,
      schema: CheckVerdictSchema,
      schemaName: 'check_verdict',
      instructions: CHECK_INSTRUCTIONS,
      prompt: `Expectation: ${expectation}\nDoes the screenshot satisfy it?`,
    });
  }

  /**
   * Compares a screenshot of the target with an approved image (file path or data URI).
   * Catches wrong content that a DOM assertion would accept, e.g. a valid but different photo.
   */
  async compare(
    target: BiniTarget,
    referenceImage: string,
    expectation = 'ACTUAL matches REFERENCE.',
    options: BiniOptions = {},
  ): Promise<CompareVerdict> {
    return this.ask(target, {
      ...options,
      name: options.name ?? expectation,
      schema: CompareVerdictSchema,
      schemaName: 'compare_verdict',
      instructions: COMPARE_INSTRUCTIONS,
      prompt: `${expectation}\nDoes ACTUAL match REFERENCE?`,
      referenceImages: [referenceImage],
    });
  }

  /**
   * Escape hatch for any question with your own schema and instructions. Screenshots the target,
   * sends it (after any reference images) and returns the parsed answer. Everything is attached.
   */
  async ask<S extends z.ZodObject>(target: BiniTarget, request: AskRequest<S>): Promise<z.output<S>> {
    const name = request.name ?? request.schemaName;
    const screenshot = await this.screenshot(target);
    const references = (request.referenceImages ?? []).map(encodeImage);

    for (const [index, reference] of references.entries()) {
      await this.keep(`bini reference ${index + 1} – ${name}`, {
        body: Buffer.from(reference.slice(reference.indexOf(',') + 1), 'base64'),
        contentType: reference.slice('data:'.length, reference.indexOf(';')),
      });
    }
    await this.keep(`bini input – ${name}`, { body: screenshot, contentType: 'image/png' });

    const verdict = await analyzeImages({
      schema: request.schema,
      schemaName: request.schemaName,
      instructions: request.instructions,
      prompt: withContext(request.prompt, request.context),
      images: [`data:image/png;base64,${screenshot.toString('base64')}`],
      referenceImages: references,
    });

    await this.keep(`bini verdict – ${name}`, {
      body: JSON.stringify(verdict, null, 2),
      contentType: 'application/json',
    });
    return verdict;
  }

  /**
   * Multi-step check: bini drives the page with browser tools until it reaches `goal` or gives up.
   * Every step (tool calls and screenshots) and the final verdict are attached to the HTML report.
   */
  async explore(
    page: Page,
    goal: string,
    { maxSteps = 15, context, name }: ExploreOptions = {},
  ): Promise<ExplorationVerdict> {
    const onStep = async (step: AgentStep): Promise<void> => {
      const log = step.toolCalls.map(({ name: tool, args, output, failed }) => ({
        name: tool,
        args,
        failed,
        result: output.text,
      }));
      await this.keep(`bini step ${step.step}`, {
        body: JSON.stringify(log, null, 2),
        contentType: 'application/json',
      });
      for (const [index, image] of step.toolCalls.flatMap((call) => call.output.images ?? []).entries()) {
        const body = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
        await this.keep(`bini step ${step.step} screenshot ${index + 1}`, { body, contentType: 'image/png' });
      }
    };

    const { output } = await runAgent({
      schema: ExplorationVerdictSchema,
      schemaName: 'exploration_verdict',
      instructions: EXPLORE_INSTRUCTIONS,
      prompt: withContext(`Goal: ${goal}\nThe browser is already open on ${page.url()}.`, context),
      tools: browserTools(page),
      maxSteps,
      onStep,
    });

    await this.keep(`bini exploration verdict – ${name ?? goal}`, {
      body: JSON.stringify(output, null, 2),
      contentType: 'application/json',
    });
    return output;
  }

  private async screenshot(target: BiniTarget): Promise<Buffer> {
    if (isPage(target)) {
      return target.screenshot({ animations: 'disabled', fullPage: true });
    }
    await target.scrollIntoViewIfNeeded();
    return target.screenshot({ animations: 'disabled' });
  }

  /**
   * Saves what bini sent to or got from the model as a file in the test's output folder
   * (test-results/<test>/bini-*.png|json), kept for passing tests too, and attaches it to the HTML report.
   */
  private async keep(
    name: string,
    { body, contentType }: { body: string | Buffer; contentType: string },
  ): Promise<void> {
    const extension = contentType === 'application/json' ? 'json' : (contentType.split('/')[1] ?? 'bin');
    const slug = name
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80)
      .replace(/-$/, '')
      .toLowerCase();
    await writeFile(this.testInfo.outputPath(`${slug}.${extension}`), body);
    await this.testInfo.attach(name, { body, contentType });
  }
}
