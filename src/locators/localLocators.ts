/**
 * Read Page Object Model locators from a YAML file per screen: `<LOCATORS_DIR>/<screen>.yaml`.
 *
 * The file maps element names to their locator fields:
 *
 *     username:
 *       strategy: ID
 *       value: username
 *       actions: fill          # optional
 *       comments: login field  # optional
 */

import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { getConfig } from '../settings.js';

export function localLocatorsPath(screen: string, directory: string = getConfig().LOCATORS_DIR): string {
  return path.join(directory, `${screen}.yaml`);
}

/** Read the raw locator entries of one screen; validation happens in locators.ts. */
export function fetchLocalLocators(screen: string | undefined, directory?: string): Record<string, unknown> {
  if (!screen) {
    throw new Error('screen is required to select a locators/<screen>.yaml file');
  }

  const file = localLocatorsPath(screen, directory);
  // Compare against the directory listing, not existsSync: Windows and macOS match file names
  // case-insensitively, so `login.yaml` would load locally for screen 'Login' and fail on Linux CI.
  const folder = path.dirname(file);
  const listing = fs.existsSync(folder) && fs.statSync(folder).isDirectory() ? fs.readdirSync(folder) : [];
  const base = path.basename(file);
  if (!listing.includes(base) || !fs.statSync(file).isFile()) {
    const wanted = [base, `${path.basename(file, '.yaml')}.yml`].map((name) => name.toLowerCase());
    const near = listing.find((name) => name !== base && wanted.includes(name.toLowerCase()));
    const hint = near ? ` (found ${near}: the file name must match the screen exactly and end in .yaml)` : '';
    throw new Error(`No locator file for screen '${screen}': ${file} does not exist${hint}`);
  }

  // The core schema builds only plain data. Unknown tags such as !!python/object are
  // reported as warnings, which are treated as errors so no value is silently reinterpreted.
  const document = YAML.parseDocument(fs.readFileSync(file, 'utf8'));
  const problem = document.errors[0] ?? document.warnings[0];
  if (problem) {
    throw new Error(`${file} is not valid YAML: ${problem.message}`);
  }

  const data: unknown = document.toJS();
  if (data === null || data === undefined) {
    return {}; // empty file
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${file} must map element names to {strategy, value}`);
  }
  return data as Record<string, unknown>;
}
