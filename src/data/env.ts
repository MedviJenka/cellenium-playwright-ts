import dotenv from 'dotenv';

dotenv.config({ quiet: true });

/** An environment variable, or the fallback when it is unset or empty. */
export function envOrDefault(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}
