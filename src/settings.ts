import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

/** Runtime configuration, read from `.env` in the working directory and environment variables. */
const SettingsSchema = z.object({
  /** Free-form environment name (dev, staging, ...) for tests and scripts to branch on. */
  APP_ENV: z.string().default('dev'),
  /** Directory of `<screen>.yaml` locator files, relative to the working directory. */
  LOCATORS_DIR: z.string().default('locators'),
  /** Where `PageEngine.getScreenshot` saves images, relative to the working directory. */
  SCREENSHOTS_DIR: z.string().default(path.join('data', 'screenshots')),
  TEST_HEADLESS: z.stringbool().default(true),
  /** Only the vision helper needs these. */
  OPENAI_MODEL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
});

export type Settings = z.infer<typeof SettingsSchema>;

export interface LoadOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

/**
 * Environment variables take precedence over `.env`, and empty values count as unset.
 * Relative directories are resolved against `cwd`.
 */
export function loadSettings({ cwd = process.cwd(), env = process.env }: LoadOptions = {}): Settings {
  const file = path.join(cwd, '.env');
  const fromFile = fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {};
  const merged = Object.fromEntries(
    Object.entries({ ...fromFile, ...env }).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = SettingsSchema.safeParse(merged);
  if (!result.success) {
    const details = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid settings - ${details}`);
  }
  const settings = result.data;
  return {
    ...settings,
    LOCATORS_DIR: path.resolve(cwd, settings.LOCATORS_DIR),
    SCREENSHOTS_DIR: path.resolve(cwd, settings.SCREENSHOTS_DIR),
  };
}

let cached: Settings | undefined;

/** Settings of the current process, loaded on first use so importing cellenium never needs a configured environment. */
export function getConfig(): Settings {
  cached ??= loadSettings();
  return cached;
}
