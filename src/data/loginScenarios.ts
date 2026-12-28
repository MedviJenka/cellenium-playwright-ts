import type { Credentials } from '../models/Credentials.js';
import { users } from './users.js';

export interface InvalidLoginScenario {
  /** Becomes part of the test title, so it must be unique and descriptive. */
  description: string;
  credentials: Credentials;
  expectedError: string;
}

const CREDENTIALS_MISMATCH = 'Epic sadface: Username and password do not match any user in this service';

export const invalidLoginScenarios: readonly InvalidLoginScenario[] = [
  {
    description: 'locked-out user is refused',
    credentials: users.lockedOut,
    expectedError: 'Epic sadface: Sorry, this user has been locked out.',
  },
  {
    description: 'valid username with an incorrect password',
    credentials: { username: users.standard.username, password: 'wrong_password' },
    expectedError: CREDENTIALS_MISMATCH,
  },
  {
    description: 'empty username and password',
    credentials: { username: '', password: '' },
    expectedError: 'Epic sadface: Username is required',
  },
  {
    description: 'valid username with an empty password',
    credentials: { username: users.standard.username, password: '' },
    expectedError: 'Epic sadface: Password is required',
  },
  {
    description: 'unknown username',
    credentials: { username: 'unknown_user', password: users.standard.password },
    expectedError: CREDENTIALS_MISMATCH,
  },
];
