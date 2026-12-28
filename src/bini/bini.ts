import { writeFile } from 'node:fs/promises';
import type { Page, TestInfo } from '@playwright/test';
import { z } from 'zod';
import { runAgent, type AgentStep } from '../agent.js';
import { analyzeImages, encodeImage } from '../vision.js';
import { getConfig } from '../settings.js';
import type { ProductCardComponent } from '../components/ProductCardComponent.js';
import { browserTools } from './browserTools.js';

/**
 * bini: computer-vision checks built on cellenium's `analyzeImages`.
 *
 * DOM assertions can only compare an image URL against a known-good URL. bini looks at the
 * rendered pixels and judges whether the photo shows the product named on the card,
 * so it needs no reference oracle and also catches a wrong-but-valid image.
 */
export const ProductImageVerdictSchema = z.strictObject({
  title_seen: z.string().describe('Product title exactly as printed on the card.'),
  image_depicts: z.string().describe('What the product photo actually shows, in a short noun phrase.'),
  matches_title: z.boolean().describe('True only if the photo shows the product the title and description name.'),
  reason: z.string().describe('One sentence explaining the verdict.'),
  confidence: z.number().min(0).max(100).describe('Confidence in the verdict, from 0 to 100.'),
});

export type ProductImageVerdict = z.infer<typeof ProductImageVerdictSchema>;

const PRODUCT_IMAGE_INSTRUCTIONS =
  'You are a QA engineer reviewing one product card from an online clothing and accessories store. ' +
  'The card shows a product photo, a title, a description, a price and a button. ' +
  'Decide whether the photo depicts the product that the title and description name. ' +
  'An animal, a placeholder, a broken image or a different kind of product is a mismatch. ' +
  'Ignore colour or styling differences when the product type is clearly right. Judge only what is visible.';

export const ReferenceImageVerdictSchema = z.strictObject({
  reference_depicts: z.string().describe('What the REFERENCE image shows, in a short noun phrase.'),
  actual_depicts: z.string().describe('What the ACTUAL image shows, in a short noun phrase.'),
  matches_reference: z.boolean().describe('True only if the ACTUAL image shows the same product as the REFERENCE.'),
  differences: z.array(z.string()).describe('Visible differences between the two, most important first.'),
  reason: z.string().describe('One sentence explaining the verdict.'),
  confidence: z.number().min(0).max(100).describe('Confidence in the verdict, from 0 to 100.'),
});

export type ReferenceImageVerdict = z.infer<typeof ReferenceImageVerdictSchema>;

const REFERENCE_IMAGE_INSTRUCTIONS =
  'You are a QA engineer comparing a product photo on a web shop against the expected photo. ' +
  'The REFERENCE image is the approved photo of the product. The ACTUAL image is what the page renders now. ' +
  'Decide whether ACTUAL shows the same product as REFERENCE: same kind of item, same model, same colour and shape. ' +
  'An animal, a placeholder, a broken image or a different product is a mismatch. ' +
  'Ignore differences in size, crop, compression and background lighting. Judge only what is visible.';

export const ExplorationVerdictSchema = z.strictObject({
  goal_met: z.boolean().describe('True only if the goal was reached and its outcome was confirmed on the page.'),
  observations: z.array(z.string()).describe('What was seen along the way, especially anything that looked wrong.'),
  reason: z.string().describe('One sentence explaining the verdict.'),
  confidence: z.number().min(0).max(100).describe('Confidence in the verdict, from 0 to 100.'),
});

export type ExplorationVerdict = z.infer<typeof ExplorationVerdictSchema>;

const EXPLORE_INSTRUCTIONS =
  'You are a QA engineer testing a web shop through a real browser. You are given a goal. ' +
  'Use read_page to find elements by role and accessible name, act with click, fill, select_option and goto, ' +
  'and use screenshot to check what a user would actually see. Do not guess names: read the page first. ' +
  'If an action fails, read the page again and try a different element. ' +
  'When the goal is reached, confirm it on the page and answer. If the goal cannot be reached, or the page shows ' +
  'something wrong (broken images, wrong prices, missing items, errors), stop and answer with goal_met false.';

export interface ExploreOptions {
  /** Model turns before giving up. Default 15. */
  maxSteps?: number;
}

/** True when an OpenAI model and key are configured; bini tests are skipped otherwise. */
export function isBiniConfigured(): boolean {
  const { OPENAI_MODEL, OPENAI_API_KEY } = getConfig();
  return Boolean(OPENAI_MODEL && OPENAI_API_KEY);
}

export class Bini {
  constructor(private readonly testInfo: TestInfo) {}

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
      .toLowerCase();
    const file = this.testInfo.outputPath(`${slug}.${extension}`);
    await writeFile(file, body);
    await this.testInfo.attach(name, { body, contentType });
  }

  /**
   * Compares the card's product photo with an approved sample (file path or data URI).
   * Catches a wrong photo even when it is plausible for the title, e.g. another backpack.
   */
  async compareProductImage(
    card: ProductCardComponent,
    referenceImage: string,
    productName: string,
  ): Promise<ReferenceImageVerdict> {
    await card.image.scrollIntoViewIfNeeded();
    const actual = await card.image.screenshot({ animations: 'disabled' });
    const reference = encodeImage(referenceImage);
    await this.keep(`bini reference – ${productName}`, {
      body: Buffer.from(reference.slice(reference.indexOf(',') + 1), 'base64'),
      contentType: reference.slice('data:'.length, reference.indexOf(';')),
    });
    await this.keep(`bini actual – ${productName}`, { body: actual, contentType: 'image/png' });

    const verdict = await analyzeImages({
      schema: ReferenceImageVerdictSchema,
      schemaName: 'reference_image_verdict',
      instructions: REFERENCE_IMAGE_INSTRUCTIONS,
      prompt: `Both images should show "${productName}". Does ACTUAL show the same product as REFERENCE?`,
      images: [`data:image/png;base64,${actual.toString('base64')}`],
      referenceImages: [reference],
    });

    await this.keep(`bini reference verdict – ${productName}`, {
      body: JSON.stringify(verdict, null, 2),
      contentType: 'application/json',
    });
    return verdict;
  }

  /** Screenshots the card, asks the model for a verdict and attaches both to the HTML report. */
  async inspectProductCard(card: ProductCardComponent, expectedProductName: string): Promise<ProductImageVerdict> {
    await card.image.scrollIntoViewIfNeeded();
    const screenshot = await card.root.screenshot({ animations: 'disabled' });
    await this.keep(`bini input – ${expectedProductName}`, { body: screenshot, contentType: 'image/png' });

    const verdict = await analyzeImages({
      schema: ProductImageVerdictSchema,
      schemaName: 'product_image_verdict',
      instructions: PRODUCT_IMAGE_INSTRUCTIONS,
      prompt: `The product on this card should be "${expectedProductName}". Does the photo show it?`,
      images: [`data:image/png;base64,${screenshot.toString('base64')}`],
    });

    await this.keep(`bini verdict – ${expectedProductName}`, {
      body: JSON.stringify(verdict, null, 2),
      contentType: 'application/json',
    });
    return verdict;
  }

  /**
   * Multi-step check: bini drives the page with browser tools until it reaches `goal` or gives up.
   * Every step (tool calls and screenshots) and the final verdict are attached to the HTML report.
   */
  async explore(page: Page, goal: string, { maxSteps = 15 }: ExploreOptions = {}): Promise<ExplorationVerdict> {
    const onStep = async (step: AgentStep): Promise<void> => {
      const log = step.toolCalls.map(({ name, args, output, failed }) => ({ name, args, failed, result: output.text }));
      await this.keep(`bini step ${step.step}`, {
        body: JSON.stringify(log, null, 2),
        contentType: 'application/json',
      });
      for (const [index, image] of step.toolCalls.flatMap((call) => call.output.images ?? []).entries()) {
        const body = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
        await this.keep(`bini step ${step.step} screenshot ${index + 1}`, {
          body,
          contentType: 'image/png',
        });
      }
    };

    const { output } = await runAgent({
      schema: ExplorationVerdictSchema,
      schemaName: 'exploration_verdict',
      instructions: EXPLORE_INSTRUCTIONS,
      prompt: `Goal: ${goal}\nThe browser is already open on ${page.url()}.`,
      tools: browserTools(page),
      maxSteps,
      onStep,
    });

    await this.keep('bini exploration verdict', {
      body: JSON.stringify(output, null, 2),
      contentType: 'application/json',
    });
    return output;
  }
}
