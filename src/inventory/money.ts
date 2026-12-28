/**
 * Money that is held, charged or paid is always a whole number of cents, so
 * that no sum of prices is ever out by a hair. Prices are written in dollars
 * where people set them, and turned to cents as they are read.
 */
export const cents = (dollars: number): number => Math.round(dollars * 100);

/** An amount in cents, as people write it. */
export const dollars = (amount: number): string =>
  (amount / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** The same, as short as a price tag has it. */
export const priceTag = (amount: number): string => (amount < 100 ? `${amount}¢` : dollars(amount));
