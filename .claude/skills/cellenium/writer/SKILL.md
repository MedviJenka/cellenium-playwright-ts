---
name: writer
description: Implement behavior-focused Playwright Test tests in TypeScript from an approved test specification. Use when concrete spec files, fixtures, data-driven cases, or regression tests must be written without changing production behavior.
disable-model-invocation: true
---

# Test Writer

Implement the approved test specification as maintainable Playwright Test tests in TypeScript. This is the third TestFlow stage and the only stage that writes test code.

## Inputs

Require a `test-spec` case set or equivalent explicit acceptance criteria. Preserve its `PRD-*` to `TST-*` traceability. If an expected result is materially ambiguous, return it to `prd-reader` or `test-spec`; do not invent an assertion.

## Rules

1. **Follow the repository**
   - Read `playwright.config.ts` (projects, `testDir`, `testMatch`, `use`, `baseURL`), `package.json` scripts, `tsconfig.json`, fixture modules (`test.extend`), nearby specs, page-object classes (`src/pages`, `src/components`), and the YAML locator files before editing.
   - Match the existing import style (ESM imports need the `.js` suffix under `NodeNext`), naming, tags, and test placement.
   - Reuse fixtures and helpers before adding new ones.
   - For UI tests, follow the element pattern the target area already uses. Selectors never appear inline in spec files.
     - **Page objects** (the established suite): import `test` and `expect` from the repository's fixture module (for example `src/fixtures/test.fixture.ts`), request page fixtures such as `loginPage`, and use their `Locator` fields and methods. Add a missing element as a `readonly` `Locator` field in the page or component class, built in the constructor with `getByRole`, `getByLabel`, `getByTestId`, or another stable locator.
     - **YAML POM** (cellenium engine): import `test` and `expect` from `cellenium/fixtures`, select the screen with `test.use({ screenName: '<Screen>' })`, and use elements by logical name: `await engine.getElement('<name>')`. Switch screens after a navigation with `engine.screen = '<Screen>'`. Selectors live in `locators/<Screen>.yaml`.
     - Do not mix the two patterns for one screen, and do not migrate existing tests between them unless asked.

2. **Test behavior, not implementation**
   - Exercise public functions, classes, endpoints, commands, events, or user surfaces.
   - Assert observable return values, state, output, errors, side effects, or persisted data.
   - Never inspect private fields, stub the function under test, or duplicate the implementation algorithm in the assertion.

3. **Keep tests deterministic**
   - Isolate filesystem work under `testInfo.outputPath()`.
   - Pass configuration explicitly (function options, or fixture options with `test.use`) instead of changing `process.env` during a run.
   - Capture output through an injected writer or logger instead of patching globals.
   - Replace the clock (`page.clock`), network (`page.route`), randomness, subprocesses, and third-party services only at their boundaries.
   - Never use `page.waitForTimeout()` or other real sleeps. Use web-first assertions such as `await expect(locator).toBeVisible()` and Playwright's auto-waiting.
   - Tests run in parallel worker processes: never depend on test order or shared mutable state.

4. **Use Playwright Test deliberately**
   - Generate data-driven cases by looping over a typed case table and declaring one `test()` per row. Every title must be unique and readable.
   - Use exact error expectations when the message is part of the contract: `expect(() => parse(input)).toThrow(/expected message/)`, or `await expect(promise).rejects.toThrow(/expected message/)`.
   - Use web-first assertions for UI state. Do not write `expect(await locator.isVisible()).toBe(true)`, because it does not retry.
   - Use only the tags (`{ tag: '@smoke' }`) and projects that the repository already defines.
   - Keep each test focused on one behavior; multiple assertions are acceptable when they prove one outcome. Use `test.step()` to label the phases of a long user flow.

5. **Keep setup proportionate**
   - Prefer local values over fixtures used once.
   - Put shared setup in the narrowest fixture scope: a test-scoped fixture before `{ scope: 'worker' }`.
   - Avoid `{ auto: true }` fixtures unless the repository already requires them for isolation.
   - If setup is larger than the behavior, simplify the boundary instead of building a mock maze.

6. **Preserve production code**
   - Do not modify application code, configuration defaults, or public contracts unless the user explicitly expands the task.
   - Do not weaken or delete existing tests to make new tests pass.
   - Do not add `test.skip`, `test.fixme`, `test.fail`, `test.only`, retries, larger timeouts, or exception swallowing as substitutes for a working test.

## Implementation sequence

1. Map each `TST-*` case to an exact `test()` or case-table row.
2. Add the smallest coherent test file change.
3. List the new tests with `npx playwright test --list <files>` and type-check with `npx tsc --noEmit` to catch import, fixture, type, and duplicate-title errors.
4. Run the narrowest affected selection (`npx playwright test <file>:<line>` or `-g "<title>"`, with `--project` when needed).
5. Interpret the result:
   - For unimplemented requested behavior, capture the expected RED failure.
   - For regression coverage of existing behavior, require GREEN.
   - A listing, type, fixture, environment, or unrelated failure is not valid RED evidence; fix the test harness first.
6. Refactor test code without changing the asserted behavior.
7. Hand the exact test paths and case mapping to `executor`.

## Test naming

Use titles that state the condition and the observable result:

```ts
test('rejects a duplicate email without creating a user', async ({ request }) => {
  // ...
});
```

Avoid titles such as `case 1`, `method called`, or `works`.

## Output contract

Report:

- files created or modified;
- `TST-*` cases implemented by each test;
- fixtures, routes, and mocks added or reused;
- the listing and type-check commands and results;
- the targeted command and RED/GREEN result;
- any blocked case with the exact missing contract or dependency.

## Quality gate

Writing is complete only when:

- all approved cases are implemented or explicitly blocked;
- tests list and type-check successfully;
- each assertion can fail for a plausible product regression;
- boundaries are mocked, internals are not;
- tests are isolated and deterministic;
- no placeholders, empty tests, unconditional passes, or fake fallbacks remain;
- `executor` receives runnable paths and commands.
