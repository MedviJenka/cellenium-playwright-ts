import type { Credentials } from '../models/Credentials.js';
import { envOrDefault } from './env.js';

const password = envOrDefault('LOGIN_PASSWORD', 'secret_sauce');

/** SauceDemo's public demo accounts; override them through .env when the target environment differs. */
export const users = {
  standard: { username: envOrDefault('STANDARD_USER', 'standard_user'), password },
  lockedOut: { username: envOrDefault('LOCKED_OUT_USER', 'locked_out_user'), password },
  problem: { username: envOrDefault('PROBLEM_USER', 'problem_user'), password },
  visual: { username: envOrDefault('VISUAL_USER', 'visual_user'), password },
  performanceGlitch: { username: envOrDefault('PERFORMANCE_GLITCH_USER', 'performance_glitch_user'), password },
  error: { username: envOrDefault('ERROR_USER', 'error_user'), password },
} as const satisfies Record<string, Credentials>;

/** Users whose authenticated browser state is prepared by `auth.setup.ts`. */
export const authenticatedRoles = ['standard', 'problem', 'visual'] as const;
export type AuthenticatedRole = (typeof authenticatedRoles)[number];
