import fs from 'node:fs';
import type { TestInfo } from '@playwright/test';

/** A fresh directory under the test's output folder, removed by Playwright between runs. */
export function tempDir(testInfo: TestInfo): string {
  const directory = testInfo.outputPath('tmp');
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

