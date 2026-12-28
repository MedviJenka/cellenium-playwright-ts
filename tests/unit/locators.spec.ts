import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { clearLocatorCache, cssString, fetchLocators, getEntry, getLocator } from '../../src/locators/locators.js';
import { tempDir, writeScreen } from './helpers.js';

type Call = unknown[];

/** Records which Playwright locator method each strategy calls. */
function fakePage() {
  const calls: Call[] = [];
  let firstTaken = false;
  const record = (...call: Call) => {
    calls.push(call);
    return { first: () => ((firstTaken = true), { call }) };
  };
  const page = {
    locator: (selector: string) => record('locator', selector),
    getByText: (text: string, options: { exact?: boolean }) => record('getByText', text, options.exact),
    getByTestId: (id: string) => record('getByTestId', id),
  };
  return { page: page as unknown as Page, calls, firstTaken: () => firstTaken };
}

test.beforeEach(() => clearLocatorCache());

const CASES: [string, string, Call][] = [
  ['NAME', 'q', ['locator', '[name="q"]']],
  ['XPATH', '//input', ['locator', 'xpath=//input']],
  ['ID', 'main', ['locator', '[id="main"]']],
  ['CSS', 'form > input', ['locator', 'form > input']],
  ['CLASS_NAME', 'error', ['locator', '.error']],
  ['LINK_TEXT', 'About', ['getByText', 'About', true]],
  ['TAG_NAME', 'h1', ['locator', 'h1']],
  ['TEST_ID', 'submit', ['getByTestId', 'submit']],
];

for (const [strategy, value, expected] of CASES) {
  test(`${strategy} resolves to the first match`, ({}, testInfo) => {
    const directory = tempDir(testInfo);
    writeScreen(directory, 'Home', { element: { strategy, value } });
    const fake = fakePage();

    getLocator(fake.page, 'Home', 'element', directory);

    expect(fake.calls).toEqual([expected]);
    expect(fake.firstTaken()).toBe(true);
  });
}

test('NAME and ID escape quotes and backslashes in the value', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  writeScreen(directory, 'Home', { name: { strategy: 'NAME', value: 'say "hi"' }, id: { strategy: 'ID', value: 'a\\b' } });
  const fake = fakePage();

  getLocator(fake.page, 'Home', 'name', directory);
  getLocator(fake.page, 'Home', 'id', directory);

  expect(fake.calls).toEqual([
    ['locator', '[name="say \\"hi\\""]'],
    ['locator', '[id="a\\\\b"]'],
  ]);
});

test('cssString escapes newlines as CSS escapes', () => {
  expect(cssString('a\nb')).toBe('"a\\a b"');
});

test('cached entries cannot be modified by callers', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  writeScreen(directory, 'Home', { search: { strategy: 'NAME', value: 'q' } });

  const entries = fetchLocators('Home', directory);

  expect(Object.isFrozen(entries)).toBe(true);
  expect(Object.isFrozen(entries.search)).toBe(true);
});

test('strategy is case-insensitive and optional fields default to empty', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  writeScreen(directory, 'Home', { search: { strategy: ' name ', value: 'q' } });

  expect(getEntry('Home', 'search', directory)).toEqual({ strategy: 'NAME', value: 'q', actions: '', comments: '' });
});

test('unknown strategy is rejected', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  writeScreen(directory, 'Home', { search: { strategy: 'SHADOW', value: 'q' } });

  expect(() => fetchLocators('Home', directory)).toThrow("Invalid locator 'search' on screen 'Home' (strategy)");
});

test('value must be a string', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  writeScreen(directory, 'Home', { search: { strategy: 'ID', value: 42 } });

  expect(() => fetchLocators('Home', directory)).toThrow("Invalid locator 'search' on screen 'Home' (value)");
});

test('missing element name', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  writeScreen(directory, 'Home', { search: { strategy: 'NAME', value: 'q' } });

  expect(() => getEntry('Home', 'missing', directory)).toThrow("No locator named 'missing' on screen 'Home'");
});

test('screen is required', () => {
  expect(() => fetchLocators(undefined)).toThrow('screen is required');
});

test('each screen is read once until the cache is cleared', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  writeScreen(directory, 'Home', { search: { strategy: 'NAME', value: 'q' } });
  expect(getEntry('Home', 'search', directory).value).toBe('q');

  writeScreen(directory, 'Home', { search: { strategy: 'NAME', value: 'changed' } });
  expect(getEntry('Home', 'search', directory).value).toBe('q');

  clearLocatorCache();
  expect(getEntry('Home', 'search', directory).value).toBe('changed');
});
