import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { loadSettings } from '../../src/settings.js';
import { tempDir } from './helpers.js';

test('defaults need no configuration', ({}, testInfo) => {
  const cwd = tempDir(testInfo);

  const config = loadSettings({ cwd, env: {} });

  expect(config.APP_ENV).toBe('dev');
  expect(config.SCREENSHOTS_DIR).toBe(path.join(cwd, 'data', 'screenshots'));
  expect(config.TEST_HEADLESS).toBe(true);
  expect(config.OPENAI_MODEL).toBeUndefined();
});

test('environment variables override .env and empty values count as unset', ({}, testInfo) => {
  const cwd = tempDir(testInfo);
  fs.writeFileSync(path.join(cwd, '.env'), 'SCREENSHOTS_DIR=shots\nTEST_HEADLESS=false\nOPENAI_MODEL=from-file\nOPENAI_API_KEY=\n');

  const config = loadSettings({ cwd, env: { OPENAI_MODEL: 'from-env' } });

  expect(config.SCREENSHOTS_DIR).toBe(path.join(cwd, 'shots'));
  expect(config.TEST_HEADLESS).toBe(false);
  expect(config.OPENAI_MODEL).toBe('from-env');
  expect(config.OPENAI_API_KEY).toBeUndefined();
});

test('an invalid value is reported by setting name', ({}, testInfo) => {
  expect(() => loadSettings({ cwd: tempDir(testInfo), env: { TEST_HEADLESS: 'maybe' } })).toThrow(/^Invalid settings - TEST_HEADLESS: /);
});
