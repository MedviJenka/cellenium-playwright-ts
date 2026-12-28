import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { PageEngine, xpathLiteral } from '../../src/engine/pageEngine.js';
import { tempDir } from './helpers.js';

test('getScreenshot creates the directory and returns the saved path', async ({}, testInfo) => {
  const screenshotsDir = path.join(tempDir(testInfo), 'screenshots');
  let saved: string | undefined;
  const page = {
    screenshot: async ({ path: file }: { path: string }) => {
      saved = file;
      fs.writeFileSync(file, 'png');
    },
  } as unknown as Page;

  const screenshot = await new PageEngine(page, { screenshotsDir }).getScreenshot('home');

  const expected = path.join(screenshotsDir, 'home.png');
  expect(screenshot).toBe(expected);
  expect(saved).toBe(expected);
  expect(fs.readFileSync(expected, 'utf8')).toBe('png');
});

test('xpathLiteral quotes any value', () => {
  expect(xpathLiteral('plain')).toBe("'plain'");
  expect(xpathLiteral("it's")).toBe(`"it's"`);
  expect(xpathLiteral(`say "hi"`)).toBe(`'say "hi"'`);
  expect(xpathLiteral(`"it's"`)).toBe(`concat('"it', "'", 's"')`);
});
