import type { TestDetails } from '@playwright/test';

/** Links a regression test to its entry in BUGS.md; shown as an "issue" annotation in the HTML report. */
export function knownDefect(id: string, summary: string): TestDetails {
  return { annotation: { type: 'issue', description: `BUGS.md ${id}: ${summary}` } };
}
