/**
 * cellenium command line.
 *
 *     cellenium init     scaffold .env, protect secrets in .gitignore, install Chromium and Claude Code commands
 *     cellenium claude   install the Claude Code commands and skills into .claude/ (or ~/.claude with --global)
 *     cellenium doctor   verify configuration, YAML locator files, and the browser
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { fetchLocators } from './locators/locators.js';
import { loadSettings, type Settings } from './settings.js';

/** Repository root in a checkout, package root when installed: the parent of src/ and dist/. */
const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SECRETS = ['.env'];

const CLAUDE_DIRS = ['commands/cellenium', 'skills/cellenium'];

export interface CliContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  home: string;
  /** Runs a command and returns its exit code; replaced in tests. */
  run: (command: string, args: string[]) => number;
  out: (line: string) => void;
}

const defaults = (): CliContext => ({
  cwd: process.cwd(),
  env: process.env,
  home: os.homedir(),
  run: (command, args) => spawnSync(command, args, { stdio: 'inherit' }).status ?? 1,
  out: (line) => console.log(line),
});

const ok = (ctx: CliContext, message: string) => ctx.out(`  [ok]   ${message}`);

function fail(ctx: CliContext, message: string, hint?: string): void {
  ctx.out(`  [fail] ${message}`);
  if (hint) ctx.out(`         -> ${hint}`);
}

// ------------------------------ //
//              init              //
// ------------------------------ //

function writeEnv(ctx: CliContext, force: boolean): void {
  const file = path.join(ctx.cwd, '.env');
  if (fs.existsSync(file) && !force) {
    ok(ctx, '.env already exists (use --force to overwrite)');
    return;
  }
  fs.copyFileSync(path.join(PACKAGE_ROOT, 'templates', 'env.template'), file);
  ok(ctx, 'wrote .env');
}

function protectSecrets(ctx: CliContext): void {
  const file = path.join(ctx.cwd, '.gitignore');
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [];
  const missing = SECRETS.filter((entry) => !existing.includes(entry));
  if (missing.length === 0) {
    ok(ctx, `.gitignore already ignores ${SECRETS.join(', ')}`);
    return;
  }
  const last = existing.at(-1);
  const separator = last !== undefined && last.trim() !== '' ? '\n' : '';
  fs.appendFileSync(file, `${separator}${missing.join('\n')}\n`);
  ok(ctx, `added ${missing.join(', ')} to .gitignore`);
}

const MISSING_PLAYWRIGHT = '@playwright/test is not installed';
const INSTALL_PLAYWRIGHT = 'run `npm install --save-dev @playwright/test` (cellenium needs it as a peer dependency)';

function installBrowser(ctx: CliContext, withDeps: boolean): boolean {
  let playwrightCli: string;
  try {
    playwrightCli = createRequire(import.meta.url).resolve('@playwright/test/cli');
  } catch {
    fail(ctx, MISSING_PLAYWRIGHT, INSTALL_PLAYWRIGHT);
    return false;
  }
  const args = [playwrightCli, 'install', ...(withDeps ? ['--with-deps'] : []), 'chromium'];
  ctx.out(`  installing Chromium: playwright ${args.slice(1).join(' ')}`);
  if (ctx.run(process.execPath, args) !== 0) {
    fail(ctx, 'Chromium install failed', 'rerun the command above to see the error');
    return false;
  }
  ok(ctx, 'Chromium installed');
  return true;
}

function init(ctx: CliContext, flags: Record<string, boolean | undefined>): number {
  ctx.out('cellenium init');
  writeEnv(ctx, Boolean(flags.force));
  protectSecrets(ctx);
  if (!flags['skip-claude']) installClaude(ctx, path.join(ctx.cwd, '.claude'), false);
  if (!flags['skip-browser'] && !installBrowser(ctx, Boolean(flags['with-deps']))) return 1;
  ctx.out(
    '\nnext steps:\n' +
      '  1. fill in .env\n' +
      '  2. add one locators/<Screen>.yaml file per screen (see the README)\n' +
      '  3. run `npx cellenium doctor`',
  );
  return 0;
}

// ------------------------------ //
//             claude             //
// ------------------------------ //

function filesUnder(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

function installClaude(ctx: CliContext, target: string, force: boolean): boolean {
  const source = path.join(PACKAGE_ROOT, '.claude');
  let copied = 0;
  let unchanged = 0;
  const modified: string[] = [];
  for (const folder of CLAUDE_DIRS) {
    for (const file of filesUnder(path.join(source, folder))) {
      const destination = path.join(target, path.relative(source, file));
      const content = fs.readFileSync(file);
      if (fs.existsSync(destination)) {
        if (fs.readFileSync(destination).equals(content)) {
          unchanged += 1;
          continue;
        }
        if (!force) {
          modified.push(destination);
          continue;
        }
      }
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, content);
      copied += 1;
    }
  }
  ok(ctx, `Claude Code commands in ${target}: ${copied} installed, ${unchanged} up to date`);
  if (modified.length > 0) {
    fail(ctx, `kept ${modified.length} locally modified file(s): ${modified.join(', ')}`, 'rerun `cellenium claude --force` to replace them');
  }
  return modified.length === 0;
}

function claude(ctx: CliContext, flags: Record<string, boolean | undefined>): number {
  ctx.out('cellenium claude');
  const target = flags.global ? path.join(ctx.home, '.claude') : path.join(ctx.cwd, '.claude');
  if (!installClaude(ctx, target, Boolean(flags.force))) return 1;
  ctx.out('\nrestart Claude Code, then run /cellenium:artifact (or any /cellenium:* command)');
  return 0;
}

// ------------------------------ //
//             doctor             //
// ------------------------------ //

function checkConfig(ctx: CliContext): Settings | undefined {
  if (!fs.existsSync(path.join(ctx.cwd, '.env'))) {
    ctx.out(`  [info] no .env in ${ctx.cwd} - reading environment variables only`);
  }
  try {
    const config = loadSettings({ cwd: ctx.cwd, env: ctx.env });
    ok(ctx, 'settings loaded');
    if (!config.OPENAI_MODEL) ctx.out('  [info] OPENAI_MODEL is not set - only runVisionAgent needs it');
    return config;
  } catch (error) {
    fail(ctx, (error as Error).message, 'fix them in .env or the environment (`cellenium init` writes a template)');
    return undefined;
  }
}

function checkLocators(ctx: CliContext, config: Settings): boolean {
  const directory = config.LOCATORS_DIR;
  const shown = path.relative(ctx.cwd, directory) || directory;
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) {
    fail(ctx, `${shown}/ not found`, 'create it with one <Screen>.yaml file per screen, or set LOCATORS_DIR');
    return false;
  }
  const files = fs.readdirSync(directory);
  const screens = files
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => file.slice(0, -'.yaml'.length))
    .sort();
  const misnamed = files.filter((file) => file.endsWith('.yml'));
  if (misnamed.length > 0) {
    fail(ctx, `ignored ${misnamed.join(', ')} in ${shown}/`, 'locator files must end in .yaml');
  }
  if (screens.length === 0) {
    fail(ctx, `no .yaml locator files in ${shown}/`, 'add one <Screen>.yaml file per screen');
    return false;
  }
  let healthy = true;
  for (const screen of screens) {
    try {
      fetchLocators(screen, directory);
    } catch (error) {
      fail(ctx, (error as Error).message);
      healthy = false;
    }
  }
  if (healthy) ok(ctx, `locators valid in ${shown}/ - screens: ${screens.join(', ')}`);
  return healthy && misnamed.length === 0;
}

async function checkBrowser(ctx: CliContext): Promise<boolean> {
  let chromium: typeof import('@playwright/test').chromium;
  try {
    ({ chromium } = await import('@playwright/test'));
  } catch {
    fail(ctx, MISSING_PLAYWRIGHT, INSTALL_PLAYWRIGHT);
    return false;
  }
  try {
    await (await chromium.launch({ headless: true })).close();
  } catch (error) {
    fail(ctx, `Chromium does not launch: ${(error as Error).message.split('\n')[0]}`, 'run `cellenium init` or `npx playwright install chromium`');
    return false;
  }
  ok(ctx, 'Chromium launches');
  return true;
}

async function doctor(ctx: CliContext, flags: Record<string, boolean | undefined>): Promise<number> {
  ctx.out('cellenium doctor');
  const config = checkConfig(ctx);
  const results = [config !== undefined];
  if (config) results.push(checkLocators(ctx, config));
  if (!flags['skip-browser']) results.push(await checkBrowser(ctx));
  const healthy = results.every(Boolean);
  ctx.out(healthy ? '\nall checks passed' : '\nsome checks failed');
  return healthy ? 0 : 1;
}

// ------------------------------ //
//           entry point          //
// ------------------------------ //

const USAGE = `usage: cellenium <command> [options]

commands:
  init     scaffold .env, protect secrets, install Chromium     [--force] [--skip-browser] [--with-deps] [--skip-claude]
  claude   install the Claude Code commands and skills          [--global] [--force]
  doctor   verify configuration, locator files, and the browser [--skip-browser]`;

const OPTIONS = {
  init: ['force', 'skip-browser', 'with-deps', 'skip-claude'],
  claude: ['global', 'force'],
  doctor: ['skip-browser'],
} as const;

export async function main(argv: string[] = process.argv.slice(2), overrides: Partial<CliContext> = {}): Promise<number> {
  const ctx = { ...defaults(), ...overrides };
  const [command, ...rest] = argv;
  if (command === 'help' || command === '--help' || command === '-h') {
    ctx.out(USAGE);
    return 0;
  }
  // Object.hasOwn, not `in`: `in` also accepts inherited names such as "toString".
  if (!command || !Object.hasOwn(OPTIONS, command)) {
    ctx.out(USAGE);
    return 2;
  }
  const names = [...OPTIONS[command as keyof typeof OPTIONS], 'help'];
  let flags: Record<string, boolean | undefined>;
  try {
    flags = parseArgs({
      args: rest,
      options: Object.fromEntries(names.map((name) => [name, { type: 'boolean' as const }])),
    }).values;
  } catch (error) {
    ctx.out(`${(error as Error).message}\n\n${USAGE}`);
    return 2;
  }
  if (flags.help) {
    ctx.out(USAGE);
    return 0;
  }
  switch (command) {
    case 'init':
      return init(ctx, flags);
    case 'claude':
      return claude(ctx, flags);
    default:
      return doctor(ctx, flags);
  }
}
