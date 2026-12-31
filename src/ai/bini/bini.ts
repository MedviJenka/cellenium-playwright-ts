import { writeFile } from 'node:fs/promises';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { runQaChain, type QaChainResult } from '../chain.js';
import { encodeImage } from '../../vision.js';
import { getConfig } from '../../settings.js';

/**
 * bini: the AI QA helper for any page or element, built on cellenium's QA vision chain
 * (vision agent -> eval agent -> final answer agent).
 *
 * bini knows nothing about the app under test. The caller names the target (a Page or a Locator)
 * and, optionally, what should be true; bini screenshots it, runs the chain and returns the
 * reviewed answer in the fixed `QaAnswer` shape. App knowledge stays in the tests and their data.
 */

/** Anything bini can screenshot: a whole page or one element. */
export type BiniTarget = Page | Locator;

export interface BiniOptions {
  /** Label for the files bini attaches to the report. Defaults to the prompt. */
  name?: string;
  /** What the target is and any app-specific rules, e.g. "a product card from a clothing store". */
  context?: string;
  /** Vision passes before answering with what is there. Default 2 (one retry after a rejected review). */
  maxAttempts?: number;
}

/** True when an OpenAI model and key are configured; bini tests are skipped otherwise. */
export function isBiniConfigured(): boolean {
  const { OPENAI_MODEL, OPENAI_API_KEY } = getConfig();
  return Boolean(OPENAI_MODEL && OPENAI_API_KEY);
}

const isPage = (target: BiniTarget): target is Page => 'goto' in target;

export class Bini {
  constructor(private readonly testInfo: TestInfo) {}

  /**
   * Screenshots the target and answers `prompt` about it. Without a prompt, a general defect review.
   *
   * @example const { answer } = await bini.run(page.getByRole('img', { name: 'Logo' }), 'shows the company logo');
   */
  async run(target: BiniTarget, prompt?: string, options: BiniOptions = {}): Promise<QaChainResult> {
    return this.chain(target, prompt, [], options);
  }

  /**
   * Compares a screenshot of the target with an approved image (file path or data URI).
   * Catches wrong content that a DOM assertion would accept, e.g. a valid but different photo.
   */
  async compare(
    target: BiniTarget,
    referenceImage: string,
    prompt?: string,
    options: BiniOptions = {},
  ): Promise<QaChainResult> {
    return this.chain(target, prompt, [referenceImage], options);
  }

  private async chain(
    target: BiniTarget,
    prompt: string | undefined,
    referenceImages: string[],
    { name = prompt ?? 'qa review', context, maxAttempts }: BiniOptions,
  ): Promise<QaChainResult> {
    const screenshot = await this.screenshot(target);
    const references = referenceImages.map(encodeImage);

    for (const [index, reference] of references.entries()) {
      await this.keep(`bini reference ${index + 1} – ${name}`, {
        body: Buffer.from(reference.slice(reference.indexOf(',') + 1), 'base64'),
        contentType: reference.slice('data:'.length, reference.indexOf(';')),
      });
    }
    await this.keep(`bini input – ${name}`, { body: screenshot, contentType: 'image/png' });

    const result = await runQaChain({ screenshots: screenshot, references, prompt, context, maxAttempts });

    await this.keep(`bini result – ${name}`, {
      body: JSON.stringify(result, null, 2),
      contentType: 'application/json',
    });
    return result;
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
