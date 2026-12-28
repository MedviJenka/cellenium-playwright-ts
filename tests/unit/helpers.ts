import fs from 'node:fs';
import path from 'node:path';
import type { TestInfo } from '@playwright/test';
import YAML from 'yaml';

/** A fresh directory under the test's output folder, removed by Playwright between runs. */
export function tempDir(testInfo: TestInfo): string {
  const directory = testInfo.outputPath('tmp');
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

export function writeScreen(directory: string, screen: string, entries: unknown): void {
  fs.writeFileSync(path.join(directory, `${screen}.yaml`), YAML.stringify(entries));
}

