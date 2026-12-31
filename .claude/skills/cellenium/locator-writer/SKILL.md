---
name: locator-writer
description: Discover stable Playwright element locators, validate them against the live page, and write them to the repository's page-object classes (`src/pages`, `src/components`). Use when UI test cases need missing or corrected screen elements.
disable-model-invocation: true
---

# Locator and Element Writer

Create reliable Page Object Model entries for UI tests and write them where the screen's elements already live. Use this stage after `test-spec` identifies required UI interactions and before `writer` implements tests that depend on those elements.

## Inputs

Require:

- the target page or route;
- the screen name: the page-object class (`LoginPage` in `src/pages/LoginPage.ts`);
- the `TST-*` cases or interaction list;
- an available browser session or reproducible navigation path.

If the actual page cannot be inspected, do not guess selectors from prose or screenshots. Return the unresolved elements as blocked.

## Choose the target

- **Existing screen:** the screen has a class in `src/pages/` or a shared component in `src/components/` that the fixture module (for example `src/fixtures/test.fixture.ts`) exposes. Follow the page-object contract below.
- **New screen:** follow the pattern of the neighboring page objects in the same test area. If there is none, ask.

## Page-object contract

- Add each element as a `readonly` `Locator` field, built in the constructor from the `page` (or a component's root `Locator`), next to the existing fields.
- Prefer, in order: `getByRole(role, { name })`, `getByLabel`, `getByTestId` (the repository's test-id attribute is configured in `playwright.config.ts`), `getByText` for stable product copy, then `locator()` with a stable CSS attribute. Avoid XPath.
- Name fields in camelCase by purpose (`usernameInput`, `loginButton`, `errorMessage`). Add a one-line comment only when the choice of locator is not obvious.
- Keep Playwright's strict mode: do not add `.first()` or `.nth()` to hide multiple matches. Scope to a container instead.
- Put interactions used by several tests in methods on the class (for example `login(credentials)`), not in specs.

## Process

1. **Read before writing**
   - Open the screen's page-object class when it exists, and index its elements by name.
   - Never regenerate, sort, or reformat a whole file or class.

2. **Inspect the real UI**
   - Navigate through the same state and permissions required by the test case.
   - Inspect each required interactive or asserted element in its relevant state.
   - Record elements only when a planned test action or assertion requires them.

3. **Choose stable locators**
   - Use the preference order in the page-object contract.
   - Use `getByText` only when the visible text is a stable product contract, and XPath never.
   - Reject generated IDs, hashed classes (for example `getStarted_Sjon`), index-based selectors, deep CSS chains, and selectors tied to presentation.

4. **Validate every locator**
   - Build the raw Playwright locator: the page-object expression itself.
   - Require a count of exactly one in the relevant state: `await locator.count()` must be `1`.
   - Verify the element is attached and supports the planned action.
   - Recheck after a page reload or repeated navigation when the application is dynamic.
   - A locator that merely finds "something" is invalid.

5. **Prepare a diff**
   - `ADD`: new field.
   - `UPDATE`: existing field whose locator must change.
   - `UNCHANGED`: existing entry already satisfies the test.
   - `CONFLICT`: the name already describes a different element, ownership changed, or the replacement is uncertain.
   - Show old and new values for updates. Get user approval before you overwrite an existing non-empty value or resolve a conflict.

6. **Write the file safely**
   - Page object: add or change only the approved `Locator` fields (and methods, when needed) in the existing class. Create a class only when the screen has none and creation is authorized, and expose it through the fixture module the way the other page objects are.
   - Change only the approved fields. Keep comments, field order, and unrelated fields.
   - Page objects are source code: the change goes through the repository's normal review and commit flow.

7. **Verify**
   - Run `npm run typecheck` and use each new field on the live page through the page fixture.
   - Hand the verified fields to `writer`.

## Naming rules

Name fields by purpose, not markup, in camelCase (`emailInput`, `submitButton`, `validationError`).

Avoid `div_3`, `blue_button`, `left_panel_item`, and selector text in the name.

## Output contract

### Element plan

| Test IDs | Screen | Target file | Name | Action/assertion | Locator expression |
|---|---|---|---|---|---|

### Page-object diff

| Operation | File | Name | Previous locator | New locator | Validation |
|---|---|---|---|---|---|

### Verification

Report the files changed, the type-check result, and the live Playwright match counts.

### Blockers

List pages that could not be reached, states that could not be reproduced, ambiguous selectors, and conflicts that need a product decision.

## Quality gate

The locator stage is complete only when:

- every UI interaction in the approved test specification has a page-object field;
- each new or updated locator matches exactly the intended element, with a raw count of one;
- no selector depends on generated or positional markup when a stable attribute exists;
- file changes are limited to the approved fields;
- page objects type-check;
- `writer` can use page-object fields without embedding raw selectors in tests.
