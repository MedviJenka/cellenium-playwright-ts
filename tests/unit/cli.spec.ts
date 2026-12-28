import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { main, type CliContext } from '../../src/cli.js';
import { clearLocatorCache } from '../../src/locators/locators.js';
import { tempDir } from './helpers.js';

function project(testInfo: Parameters<typeof tempDir>[0]) {
  const cwd = tempDir(testInfo);
  const lines: string[] = [];
  const commands: string[][] = [];
  const ctx: Partial<CliContext> = {
    cwd,
    env: {},
    home: path.join(cwd, 'home'),
    out: (line) => lines.push(line),
    run: (command, args) => (commands.push([command, ...args]), 0),
  };
  return { cwd, ctx, output: () => lines.join('\n'), commands, file: (name: string) => path.join(cwd, name) };
}

test.beforeEach(() => clearLocatorCache());

test('init writes .env and protects it in .gitignore', async ({}, testInfo) => {
  const p = project(testInfo);
  fs.writeFileSync(p.file('.gitignore'), 'node_modules/');

  expect(await main(['init', '--skip-browser'], p.ctx)).toBe(0);

  expect(fs.readFileSync(p.file('.env'), 'utf8')).toContain('LOCATORS_DIR=locators');
  expect(fs.readFileSync(p.file('.gitignore'), 'utf8').split('\n')).toEqual(['node_modules/', '.env', '']);
});

test('init keeps an existing .env unless forced', async ({}, testInfo) => {
  const p = project(testInfo);
  fs.writeFileSync(p.file('.env'), 'OPENAI_MODEL=mine');

  await main(['init', '--skip-browser'], p.ctx);
  expect(fs.readFileSync(p.file('.env'), 'utf8')).toBe('OPENAI_MODEL=mine');

  await main(['init', '--skip-browser', '--force'], p.ctx);
  expect(fs.readFileSync(p.file('.env'), 'utf8')).not.toBe('OPENAI_MODEL=mine');
});

test('init installs Chromium with the current Node', async ({}, testInfo) => {
  const p = project(testInfo);

  expect(await main(['init', '--with-deps', '--skip-claude'], p.ctx)).toBe(0);

  expect(p.commands).toHaveLength(1);
  const [command, cli, ...args] = p.commands[0]!;
  expect(command).toBe(process.execPath);
  expect(cli).toMatch(/@playwright[\\/]test[\\/]cli\.js$/);
  expect(args).toEqual(['install', '--with-deps', 'chromium']);
});

test('init installs the Claude Code commands', async ({}, testInfo) => {
  const p = project(testInfo);

  expect(await main(['init', '--skip-browser'], p.ctx)).toBe(0);

  for (const file of [
    'commands/cellenium/artifact.md',
    'commands/cellenium/takeoff.md',
    'skills/cellenium/artifact/SKILL.md',
    'skills/cellenium/takeoff/SKILL.md',
    'skills/cellenium/plan/template.html',
  ]) {
    expect(fs.existsSync(path.join(p.cwd, '.claude', file)), file).toBe(true);
  }
});

test('claude keeps modified files unless forced', async ({}, testInfo) => {
  const p = project(testInfo);
  await main(['claude'], p.ctx);
  const command = path.join(p.cwd, '.claude/commands/cellenium/web.md');
  fs.writeFileSync(command, 'mine');

  expect(await main(['claude'], p.ctx)).toBe(1);
  expect(fs.readFileSync(command, 'utf8')).toBe('mine');

  expect(await main(['claude', '--force'], p.ctx)).toBe(0);
  expect(fs.readFileSync(command, 'utf8')).not.toBe('mine');
});

test('claude --global installs into the home directory', async ({}, testInfo) => {
  const p = project(testInfo);

  expect(await main(['claude', '--global'], p.ctx)).toBe(0);

  expect(fs.existsSync(path.join(p.cwd, 'home/.claude/commands/cellenium/web.md'))).toBe(true);
});

test('doctor lists valid locator screens', async ({}, testInfo) => {
  const p = project(testInfo);
  fs.mkdirSync(p.file('locators'));
  fs.writeFileSync(p.file('locators/Home.yaml'), 'search:\n  strategy: NAME\n  value: q\n');

  expect(await main(['doctor', '--skip-browser'], p.ctx)).toBe(0);

  expect(p.output()).toContain('screens: Home');
  expect(p.output()).toContain('OPENAI_MODEL is not set');
});

test('doctor fails without a locators directory', async ({}, testInfo) => {
  const p = project(testInfo);

  expect(await main(['doctor', '--skip-browser'], p.ctx)).toBe(1);

  expect(p.output()).toContain('locators/ not found');
});

test('doctor reports an invalid locator', async ({}, testInfo) => {
  const p = project(testInfo);
  fs.mkdirSync(p.file('locators'));
  fs.writeFileSync(p.file('locators/Home.yaml'), 'search:\n  strategy: SHADOW\n  value: q\n');

  expect(await main(['doctor', '--skip-browser'], p.ctx)).toBe(1);

  expect(p.output()).toContain("Invalid locator 'search' on screen 'Home'");
});

test('unknown commands and flags print usage', async ({}, testInfo) => {
  const p = project(testInfo);

  expect(await main(['deploy'], p.ctx)).toBe(2);
  expect(await main(['toString'], p.ctx)).toBe(2);
  expect(await main(['doctor', '--offline'], p.ctx)).toBe(2);
  expect(await main([], p.ctx)).toBe(2);
  expect(p.output()).toContain('usage: cellenium');
});

test('help exits successfully', async ({}, testInfo) => {
  const p = project(testInfo);

  expect(await main(['--help'], p.ctx)).toBe(0);
  expect(await main(['doctor', '--help'], p.ctx)).toBe(0);
  expect(p.output()).toContain('usage: cellenium');
  expect(p.output()).not.toContain('cellenium doctor');
});

test('doctor fails on .yml locator files', async ({}, testInfo) => {
  const p = project(testInfo);
  fs.mkdirSync(p.file('locators'));
  fs.writeFileSync(p.file('locators/Home.yaml'), 'search:\n  strategy: NAME\n  value: q\n');
  fs.writeFileSync(p.file('locators/Login.yml'), 'user:\n  strategy: ID\n  value: u\n');

  expect(await main(['doctor', '--skip-browser'], p.ctx)).toBe(1);

  expect(p.output()).toContain('ignored Login.yml');
});

test('doctor reports invalid settings by name', async ({}, testInfo) => {
  const p = project(testInfo);
  fs.writeFileSync(p.file('.env'), 'TEST_HEADLESS=maybe\n');

  expect(await main(['doctor', '--skip-browser'], p.ctx)).toBe(1);

  expect(p.output()).toContain('Invalid settings - TEST_HEADLESS');
});
