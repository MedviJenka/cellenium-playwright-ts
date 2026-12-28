import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { fetchLocalLocators, localLocatorsPath } from '../../src/locators/localLocators.js';
import { tempDir } from './helpers.js';

const write = (directory: string, text: string) => fs.writeFileSync(path.join(directory, 'Login.yaml'), text);

test('reads the screen file', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  write(directory, 'user:\n  strategy: ID\n  value: username\n');

  expect(fetchLocalLocators('Login', directory)).toEqual({ user: { strategy: 'ID', value: 'username' } });
});

test('path is <screen>.yaml in the directory', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  expect(localLocatorsPath('Login', directory)).toBe(path.join(directory, 'Login.yaml'));
});

test('missing file', ({}, testInfo) => {
  expect(() => fetchLocalLocators('Login', tempDir(testInfo))).toThrow("No locator file for screen 'Login'");
});

test('file name must match the screen exactly, on every OS', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  fs.writeFileSync(path.join(directory, 'login.yaml'), 'user:\n  strategy: ID\n  value: username\n');

  expect(() => fetchLocalLocators('Login', directory)).toThrow('found login.yaml: the file name must match the screen exactly');
});

test('a .yml file is reported instead of silently ignored', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  fs.writeFileSync(path.join(directory, 'Login.yml'), 'user:\n  strategy: ID\n  value: username\n');

  expect(() => fetchLocalLocators('Login', directory)).toThrow('found Login.yml');
});

test('invalid YAML', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  write(directory, 'user: [unclosed');

  expect(() => fetchLocalLocators('Login', directory)).toThrow('not valid YAML');
});

test('top level must be a mapping', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  write(directory, '- user\n- password\n');

  expect(() => fetchLocalLocators('Login', directory)).toThrow('must map element names');
});

test('empty file has no locators', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  write(directory, '# nothing yet\n');

  expect(fetchLocalLocators('Login', directory)).toEqual({});
});

test('YAML tags cannot build objects', ({}, testInfo) => {
  const directory = tempDir(testInfo);
  write(directory, 'user: !!python/object/apply:os.system [echo hi]\n');

  expect(() => fetchLocalLocators('Login', directory)).toThrow('not valid YAML');
});

test('screen is required', ({}, testInfo) => {
  expect(() => fetchLocalLocators('', tempDir(testInfo))).toThrow('screen is required');
});
