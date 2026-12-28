---
name: locator-writer
description: Discover stable Playwright element locators, validate them against the live page, and write them to the repository's page-object classes (`src/pages`, `src/components`) or YAML Page Object Model (`locators/<Screen>.yaml`), following the pattern the screen already uses. Use when UI test cases need missing or corrected screen elements.
disable-model-invocation: true
---

# Locator and Element Writer

Create reliable Page Object Model entries for UI tests and write them where the screen's elements already live. Use this stage after `test-spec` identifies required UI interactions and before `writer` implements tests that depend on those elements.

## Inputs

Require:

- the target page or route;
- the screen name: the page-object class (`LoginPage` in `src/pages/LoginPage.ts`) or the YAML file name without `.yaml` (`Login` for `locators/Login.yaml`);
- the `TST-*` cases or interaction list;
- an available browser session or reproducible navigation path.

If the actual page cannot be inspected, do not guess selectors from prose or screenshots. Return the unresolved elements as blocked.

## Choose the target

The repository supports two element sources. Use the one the screen already uses; do not mix them for one screen or migrate a screen unless asked.

- **Page-object class:** the screen has a class in `src/pages/` or a shared component in `src/components/` that the fixture module (for example `src/fixtures/test.fixture.ts`) exposes. Follow the page-object contract below.
- **YAML POM:** the screen is used through the cellenium `engine` fixture with `test.use({ screenName })`. Follow the YAML file contract below.
- **New screen:** follow the pattern of the neighboring screens in the same test area. If there is none, ask.

## Page-object contract

- Add each element as a `readonly` `Locator` field, built in the constructor from the `page` (or a component's root `Locator`), next to the existing fields.
- Prefer, in order: `getByRole(role, { name })`, `getByLabel`, `getByTestId` (the repository's test-id attribute is configured in `playwright.config.ts`), `getByText` for stable product copy, then `locator()` with a stable CSS attribute. Avoid XPath.
- Name fields in camelCase by purpose (`usernameInput`, `loginButton`, `errorMessage`). Add a one-line comment only when the choice of locator is not obvious.
- Keep Playwright's strict mode: do not add `.first()` or `.nth()` to hide multiple matches. Scope to a container instead.
- Put interactions used by several tests in methods on the class (for example `login(credentials)`), not in specs.

## YAML file contract

The locator directory is the `LOCATORS_DIR` setting from `.env` or the environment. The default is `locators/`.

Each screen is one file, `<LOCATORS_DIR>/<Screen>.yaml`. The file name must match the screen name exactly, including case, and must end in `.yaml`. A `.yml` file is not read. The file maps logical element names to these fields:

| Field | Value |
|---|---|
| `strategy` | `NAME`, `XPATH`, `ID`, `CSS`, `CLASS_NAME`, `LINK_TEXT`, `TAG_NAME`, or `TEST_ID` (case-insensitive) |
| `value` | Selector value for the strategy. It must be a string: quote it when YAML would read it as a number, boolean, or null, or when it contains `:`, `#`, quotes, or a leading `[`, `{`, `*`, `&`, or `!` |
| `actions` | Optional: intended interactions such as `fill`, `click`, `selectOption`, or `assertVisible` |
| `comments` | Optional: purpose, state constraints, or selector rationale |

```yaml
# locators/Login.yaml
email_input:
  strategy: TEST_ID
  value: login-email
  actions: fill
  comments: account email field

submit_button:
  strategy: CSS
  value: "form#login button[type='submit']"
  actions: click
```

How each strategy resolves (the `LOCATOR_MAP` in cellenium's `src/locators/locators.ts`). Every strategy then takes the **first** match:

| Strategy | Playwright locator |
|---|---|
| `NAME` | `page.locator('[name="<value>"]')` |
| `ID` | `page.locator('[id="<value>"]')` |
| `CSS` | `page.locator('<value>')` |
| `CLASS_NAME` | `page.locator('.<value>')` (one class name) |
| `LINK_TEXT` | `page.getByText('<value>', { exact: true })` (any element, not only links) |
| `TAG_NAME` | `page.locator('<value>')` (one tag name; use `CSS` for anything more) |
| `TEST_ID` | `page.getByTestId('<value>')` |
| `XPATH` | `page.locator('xpath=<value>')` |

Because every strategy takes the first match, a selector that matches several elements does not fail at runtime. Prove uniqueness in this stage.

## Process

1. **Read before writing**
   - Open the screen's page-object class or YAML file when it exists, and index its elements by name.
   - In a YAML file, detect unsupported strategies, empty or non-string values, and a file name whose case differs from the screen name. A duplicate key makes the whole file invalid YAML.
   - Never regenerate, sort, or reformat a whole file or class.

2. **Inspect the real UI**
   - Navigate through the same state and permissions required by the test case.
   - Inspect each required interactive or asserted element in its relevant state.
   - Record elements only when a planned test action or assertion requires them.

3. **Choose stable locators**
   - For page-object classes, use the preference order in the page-object contract.
   - For YAML entries, prefer an application-owned `data-testid` (`TEST_ID`), or a unique stable `ID` or `NAME`.
   - Next prefer `CSS` that uses a semantic attribute or another application-owned identifier.
   - Use exact `LINK_TEXT` only when the visible text is a stable product contract.
   - Use `CLASS_NAME` or `TAG_NAME` only when they are unique and semantically stable.
   - Use `XPATH` last, and keep it relative to stable attributes rather than DOM position.
   - Reject generated IDs, hashed classes (for example `getStarted_Sjon`), index-based selectors, deep CSS chains, and selectors tied to presentation.

4. **Validate every locator**
   - Build the raw Playwright locator: the page-object expression itself, or for YAML the locator from the strategy table without `.first()`.
   - Require a count of exactly one in the relevant state: `await locator.count()` must be `1`.
   - Verify the element is attached and supports the planned action.
   - Recheck after a page reload or repeated navigation when the application is dynamic.
   - A locator that merely finds "something" is invalid.

5. **Prepare a diff**
   - `ADD`: new field or logical name.
   - `UPDATE`: existing entry whose strategy, value, actions, or comments must change.
   - `UNCHANGED`: existing entry already satisfies the test.
   - `CONFLICT`: the name already describes a different element, ownership changed, or the replacement is uncertain.
   - Show old and new values for updates. Get user approval before you overwrite an existing non-empty value or resolve a conflict.

6. **Write the file safely**
   - Page object: add or change only the approved `Locator` fields (and methods, when needed) in the existing class. Create a class only when the screen has none and creation is authorized, and expose it through the fixture module the way the other page objects are.
   - YAML: edit `<LOCATORS_DIR>/<Screen>.yaml` in place. Create the file only when the screen has none and creation is authorized; name it with the exact screen name.
   - Change only the approved entries. Keep comments, entry order, and unrelated entries. Append new entries at the end.
   - Page objects and locator files are source code: the change goes through the repository's normal review and commit flow.

7. **Verify**
   - Page object: run `npm run typecheck` and use each new field on the live page through the page fixture.
   - YAML: run `npx cellenium doctor --skip-browser` (inside the cellenium repository itself: `npm run build` and then `node dist/bin.js doctor --skip-browser`). It must report every locator file as valid and list the screen.
   - YAML: resolve each written name through the engine, for example `await engine.getElement('<name>')` with `test.use({ screenName: '<Screen>' })`, on the live page.
   - Hand the verified fields or logical names to `writer`.

## Naming rules

Name elements by purpose, not markup: camelCase fields in page objects (`emailInput`, `submitButton`, `validationError`), snake_case keys in YAML files (`email_input`, `submit_button`, `validation_error`).

Avoid `div_3`, `blue_button`, `left_panel_item`, and selector text in the name.

## Output contract

### Element plan

| Test IDs | Screen | Target file | Name | Action/assertion | Locator (expression, or strategy and value) |
|---|---|---|---|---|---|

### Locator file diff

| Operation | File | Name | Previous entry | New entry | Validation |
|---|---|---|---|---|---|

### Verification

Report the files changed, the type-check result for page objects, the `cellenium doctor` result for YAML files, and the live Playwright match counts.

### Blockers

List pages that could not be reached, states that could not be reproduced, ambiguous selectors, and conflicts that need a product decision.

## Quality gate

The locator stage is complete only when:

- every UI interaction in the approved test specification has a page-object field or logical element entry;
- each new or updated locator matches exactly the intended element, with a raw count of one;
- no selector depends on generated or positional markup when a stable attribute exists;
- file changes are limited to the approved entries;
- page objects type-check and `cellenium doctor` reports any YAML locator files valid;
- `writer` can use page-object fields or logical names without embedding raw selectors in tests.
