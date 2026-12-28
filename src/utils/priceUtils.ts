const PRICE_PATTERN = /\$(\d+)\.(\d{2})\b/;

/**
 * The first "$12.34" amount in a text, in integer cents.
 * Works for bare prices ("$29.99") and labels ("Item total: $39.98").
 */
export function parsePriceToCents(text: string): number {
  const match = PRICE_PATTERN.exec(text);
  if (!match?.[1] || !match[2]) {
    throw new Error(`No price in the form $0.00 found in "${text}"`);
  }
  return Number.parseInt(match[1], 10) * 100 + Number.parseInt(match[2], 10);
}

export function sumCents(amounts: readonly number[]): number {
  return amounts.reduce((total, amount) => total + amount, 0);
}

/** Ascending copy; the input is left untouched so it can still be compared against. */
export function sortedAscending(amounts: readonly number[]): number[] {
  return [...amounts].sort((a, b) => a - b);
}
