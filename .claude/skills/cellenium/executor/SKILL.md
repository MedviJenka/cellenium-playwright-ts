---
name: executor
description: Discover and execute Playwright Test tests with repository-native commands, classify failures, and report exact evidence. Use after tests are written or whenever a test selection, project, tag, or environment must be run reliably.
disable-model-invocation: true
---

# Test Executor

Execute tests and preserve trustworthy evidence. This is the fourth TestFlow stage. It runs tests; it does not rewrite expectations to obtain a green result.

## Inputs

Accept test files, `file:line` locations, titles, tags, projects, `TST-*` case mappings, or a changed-file set from `writer`. If no selection is provided, derive the narrowest relevant selection from the repository and explain it.

## Process

1. **Discover the runner contract**
   - Read `package.json` scripts, `playwright.config.ts` (projects, `testDir`, `retries`, `workers`, `fullyParallel`, reporters, `webServer`, `globalSetup`), `tsconfig.json`, the lockfile, and the fixture modules.
   - Determine the package manager from the lockfile (`package-lock.json`: npm, `pnpm-lock.yaml`: pnpm, `yarn.lock`: Yarn). Prefer the repository's scripts, such as `npm test` or `npm run test:unit`, over ad hoc commands.
   - Identify the projects, tags, retries, parallelism, timeouts, reporters, and required environment.
   - Use the locked dependency path (`npm ci`). Do not install ad hoc packages unless the repository contract requires it.

2. **Check prerequisites without exposing secrets**
   - Verify required variables by name and presence only.
   - Verify files, Playwright browsers, local services, databases, and credentials required by the selected layer. Install a missing browser (`npx playwright install chromium`) only when the user agrees.
   - In a project that uses cellenium YAML locators, `npx cellenium doctor` checks the settings, the YAML locator files, and that Chromium launches. Inside the cellenium repository itself, run `node dist/bin.js doctor` after `npm run build`.
   - Distinguish a missing prerequisite from a product failure.
   - For headed runs on Linux CI, use the repository's Xvfb convention when present.

3. **Execute from narrow to broad**
   - Listing: run `npx playwright test --list` for new or structurally changed tests, and `npx tsc --noEmit` when the repository type-checks its tests.
   - Targeted: run exact files, `file:line` locations, or `-g "<title>"`, with `--project` when the test belongs to one project.
   - Related suite: run the owning project or directory.
   - Full suite: run only after targeted tests produce valid evidence, unless the user asks for a narrow run.
   - Preserve repository settings such as projects, workers, retries, reporters, and `forbidOnly`.

4. **Capture evidence**
   - Record the exact command, working directory, Node version, Playwright version (`npx playwright --version`), exit code, duration, and the passed, failed, flaky, and skipped counts.
   - Keep the first actionable error with its `file:line`, and the trace and screenshot paths in `test-results/` for each failure.
   - Never report GREEN from listing output.
   - A test that passed only on retry is reported as `flaky` by Playwright. Report it as FLAKY, not GREEN.

5. **Classify every non-zero result**
   - `TEST`: assertion proves the implementation violates the specified behavior.
   - `TEST-DEFECT`: incorrect expectation, brittle setup, leaking fixture, order dependency, or test bug.
   - `COLLECTION`: import, syntax, type, discovery, fixture, duplicate-title, or case-table failure.
   - `ENVIRONMENT`: missing dependency, secret, browser, service, permissions, or incompatible runtime.
   - `PRODUCT-ERROR`: unhandled application exception encountered before the intended assertion.
   - `FLAKY`: result changes under identical controlled reruns; include evidence, not suspicion.
   - `UNRELATED`: outside the changed test/behavior scope and independently attributable.

6. **Rerun only for a reason**
   - Rerun a failure to test a concrete hypothesis: `--repeat-each=<n> --retries=0` for a flake, `--workers=1` for an order or isolation dependency.
   - Do not repeatedly rerun until green.
   - Do not add retries, skips, `test.fixme`, `test.fail`, or relaxed assertions.

## Result format

### Environment

State the package manager, Node, Playwright, browsers, and prerequisite status.

### Execution table

| Scope | Command | Listed | Passed | Failed | Flaky | Skipped | Exit | Duration |
|---|---|---:|---:|---:|---:|---:|---:|---:|

### Failure analysis

For each failure, provide:

- classification;
- test ID (`<file>:<line> › <title>` and project);
- related `TST-*` and `PRD-*` IDs when available;
- first actionable error location, and the trace path;
- expected versus observed behavior;
- whether the next action belongs to `writer`, production implementation, or environment setup.

### Verdict

Use exactly one:

- `GREEN`: selected tests passed and prove the requested scope.
- `EXPECTED RED`: a new test fails on the intended missing behavior.
- `INVALID RUN`: listing or environment prevented behavioral evidence.
- `REGRESSION`: existing required behavior failed.
- `MIXED`: multiple classifications require separate actions.

## Quality gate

Execution is complete only when:

- commands are repository-native and reproducible;
- listing and execution are not conflated;
- every failure has a classification;
- exact counts and exit codes are reported;
- secrets are not printed;
- no result is hidden, weakened, or retried into a misleading verdict;
- `evaluator` receives the tests, specification, and execution evidence.
