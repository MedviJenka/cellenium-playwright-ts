# Cellenium Playwright

Cellenium Playwright is an experimental TypeScript browser-automation toolkit built on [Playwright Test](https://playwright.dev/). It provides a YAML Page Object Model (POM), a `PageEngine` that resolves element names through it, a Playwright Test `engine` fixture, screenshot capture, and a structured vision helper backed by an OpenAI model.

The repository also contains **TestFlow**, a set of Claude Code skills that turns product requirements and technical specifications into traceable tests, validated UI locators, execution evidence, and a test-quality verdict.

> **Status:** active development. The browser and locator layers are usable. Configuration (`.env`, `locators/`) is read from your project's working directory.

## Features

- Playwright Test with an `engine` fixture: `test.use({ screenName: 'Login' })` selects `locators/Login.yaml`.
- Page Object Model data in one YAML file per screen, validated with Zod when first read.
- Locator strategies for name, XPath, ID, CSS, class name, link text, tag name, and test ID.
- `BrowserManager` for scripts that run outside Playwright Test.
- `runVisionAgent` for structured image analysis with an OpenAI vision model.
- A `cellenium` CLI that scaffolds a project and checks its configuration.

## Requirements

- Node.js 22 or later
- A Playwright-supported browser (`npx playwright install chromium`)
- An OpenAI model and API key, only when you use `runVisionAgent`

## Quick start

```sh
git clone https://github.com/MedviJenka/cellenium-playwright.git
cd cellenium-playwright
npm ci
npx playwright install chromium      # add --with-deps on Debian/Ubuntu CI runners
npm test                              # unit tests plus the playwright.dev POC
```

## Configuration

In the project where you use cellenium, run:

```sh
npx cellenium init     # writes a .env template, adds .env to .gitignore, installs Chromium and the Claude Code commands
npx cellenium claude   # (re)installs the /cellenium:* Claude Code commands and skills into .claude/
npx cellenium doctor   # checks settings, validates every locators/*.yaml file, and checks that Chromium launches
```

`cellenium init --with-deps` also installs Chromium's system libraries (Linux/CI). `cellenium doctor` exits non-zero when a check fails, so it can gate CI. `cellenium --help` lists every command and option. `cellenium claude --global` installs the commands into `~/.claude`; locally modified files are kept unless you pass `--force`. `cellenium init --skip-claude` skips that step.

Settings are read from `.env` in the working directory or from environment variables (environment variables win; empty values count as unset):

```dotenv
APP_ENV=dev                      # free-form environment name, available as getConfig().APP_ENV
LOCATORS_DIR=locators            # directory of <screen>.yaml files
SCREENSHOTS_DIR=data/screenshots # where engine.getScreenshot() saves images
TEST_HEADLESS=true
OPENAI_MODEL=openai/gpt-5.5      # only for runVisionAgent; an "openai/" prefix is dropped
OPENAI_API_KEY=
```

Never commit `.env`.

## YAML Page Object Model

Each screen has one file, `locators/<screen>.yaml`, that maps element names to locators:

```yaml
# locators/PlaywrightHome.yaml
hero_title:
  strategy: CSS
  value: h1.hero__title
  comments: main tagline

get_started:
  strategy: LINK_TEXT
  value: Get started
  actions: click
```

| Field | Purpose |
|---|---|
| `strategy` | `NAME`, `XPATH`, `ID`, `CSS`, `CLASS_NAME`, `LINK_TEXT`, `TAG_NAME`, or `TEST_ID` (case-insensitive) |
| `value` | Locator value for that strategy (a string; quotes and backslashes are escaped for you) |
| `actions` | Optional metadata |
| `comments` | Optional notes |

The file name must match the screen name exactly, including case, and end in `.yaml`. This is checked on every OS, so a `login.yaml` for screen `Login` fails on Windows too, not only on Linux CI.

Each strategy resolves to the first match, so duplicate matches do not trip Playwright's strict mode. A screen file is read once per worker process. A missing file, invalid YAML (including duplicate keys and custom tags), an unknown strategy, or a missing element name throws an error that names the screen and element.

## Writing tests

Import `test` and `expect` from the fixtures module, and pick the screen with `test.use`:

```ts
import { expect, test } from 'cellenium/fixtures';

test.use({ screenName: 'PlaywrightHome' });

test('Get started opens the installation docs', async ({ engine }) => {
  await engine.getWeb('https://playwright.dev/');
  await (await engine.getElement('get_started')).click();

  engine.screen = 'PlaywrightDocs'; // switch screens after a navigation
  await expect(await engine.getElement('title')).toHaveText('Installation');
});
```

The fixture option is called `screenName` because Playwright already has a `screen` option for the emulated screen size.

## Scripts outside Playwright Test

```ts
import { BrowserManager } from 'cellenium';

const browser = await BrowserManager.launch({ screen: 'PlaywrightHome', headless: true });
try {
  await browser.engine.getWeb('https://playwright.dev/');
  console.log(await (await browser.engine.getElement('hero_title')).textContent());
  console.log(await browser.engine.getScreenshot('playwright-home'));
} finally {
  await browser.teardown();
}
```

`browser.page` is always the engine's current page, including after `engine.switchToNewTab()`.

## Tests and type checking

```sh
npm test                 # every project
npm run test:unit        # no browser, no network
npm run test:e2e         # browser tests: local DOM checks plus the live playwright.dev POC
npm run typecheck
npm run report           # open the last HTML report
```

`tests/e2e/locatorStrategies.spec.ts` runs every locator strategy, quoted values, and `BrowserManager` against a real Chromium page built with `page.setContent`, with no network. `tests/e2e/playwrightDev.spec.ts` is a proof of concept for the YAML POM: it checks the playwright.dev home page, follows **Get started** to the installation docs, and uses the navbar **Docs** link. It needs network access. On failure, Playwright keeps a screenshot and a trace in `test-results/`.

The GitHub Actions workflow in `.github/workflows/tests.yml` installs locked dependencies, installs Chromium, type-checks, runs every test on Node 22, 24, and 26, and uploads the HTML report as the `playwright-report-node<version>` artifact.

## TestFlow Claude Code skills

TestFlow separates Playwright Test creation into focused stages:

```text
PRD → test specification → UI locators → test writer → executor → evaluator
```

| Order | Skill | Purpose |
|---:|---|---|
| Optional | `web` | Explore a live application in a real browser and produce reproducible bug evidence |
| 1 | `prd-reader` | Extract explicit, derived, and unknown test requirements from the PRD |
| 2 | `test-spec` | Design traceable test cases, boundaries, fixtures, and execution prerequisites |
| 3 | `locator-writer` | For UI cases, validate stable Playwright selectors and write them to `locators/<Screen>.yaml` |
| 4 | `writer` | Implement deterministic, behavior-focused Playwright Test tests in TypeScript |
| 5 | `executor` | List tests, run targeted and related tests, and classify failures |
| 6 | `evaluator` | Evaluate traceability, regression sensitivity, coverage quality, and execution evidence |

`artifact` orchestrates the complete pipeline and repeats only the affected downstream stages when evaluation finds a defect.

`web` is a report-only exploratory entry point. Verified findings become regression candidates for `test-spec`; it does not modify application code.

Run Claude Code from the repository and invoke either the complete pipeline or an individual stage:

```text
/cellenium:web
/cellenium:artifact
/cellenium:prd-reader
/cellenium:test-spec
/cellenium:locator-writer
/cellenium:writer
/cellenium:executor
/cellenium:evaluator
```

The skills are manual-only. The locator writer previews changes before replacing existing locator entries, verifies selectors against the live UI, and validates the files with `cellenium doctor`.

`/cellenium:plan <feature>` writes an implementation plan as one interactive HTML page in `.plans/` instead of a `plan.md`. The page is a three-level tree (outcome → how it works → where in code) of claims you can disagree with. Each claim has a visual (screen mockup, code snippet, flow, or table), and open questions appear as inline decisions with a recommended option. The text is in Simplified Technical English. Mark claims, answer decisions, click **Respond**, and paste the copied text back into Claude. Claude treats it as feedback, writes the next revision, and implements only after you approve.

The separate checklist skills live under `.claude/skills/checklist/`: `before-startup` (system ready to build tests), `cruising` (everything in place, critical errors and potential bugs), `landing` (final production readiness), and the standalone `fordec` emergency decision skill. `node .claude/bin/checklist.js` installs them into a project (`--global` for `~/.claude`). That installer is CommonJS; `.claude/package.json` keeps it CommonJS under the root `"type": "module"`.

## Project layout

```text
.github/workflows/               GitHub Actions CI
.claude/skills/cellenium/        TestFlow skill definitions
.claude/skills/checklist/        Checklist skills (before-startup, cruising, landing, fordec)
.claude/commands/cellenium/      TestFlow slash-command entries
.claude/bin/, .claude/test/      Checklist-skill installer and its node:test suite
docs/PLAYWRIGHT_GUIDE.md         Hands-on Playwright Test guide with Google practice exercises
src/settings.ts                  Environment-backed runtime configuration
src/locators/                    YAML loading, validation, and Playwright locator resolution
src/engine/                      PageEngine and BrowserManager
src/fixtures.ts                  Playwright Test `engine` fixture
src/vision.ts                    OpenAI vision helper
src/cli.ts, src/bin.ts           `cellenium` command line and its executable entry
templates/env.template           .env written by `cellenium init`
tests/unit/                      Unit tests (no browser)
playwright.config.ts             Test projects, reporters, and browser options
```

## Known limitations

- The playwright.dev POC depends on a live third-party site and is not hermetic.
- `runVisionAgent` is covered by offline unit tests only; no test calls the OpenAI API.

## License

Licensed under the [ISC License](LICENSE). Copyright © 2026 Jenia Petrusenko.
