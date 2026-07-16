import { describe, expect, it } from 'vitest';
import { amountToMinor, formatPrice, minorUnitDigits, normalizeCurrency, parsePrice } from '../src/money';

describe('minorUnitDigits', () => {
  it('is 0 for JPY/KRW and 2 otherwise', () => {
    expect(minorUnitDigits('JPY')).toBe(0);
    expect(minorUnitDigits('KRW')).toBe(0);
    expect(minorUnitDigits('USD')).toBe(2);
    expect(minorUnitDigits('EUR')).toBe(2);
  });
});

describe('amountToMinor', () => {
  it('converts decimal strings with a currency', () => {
    expect(amountToMinor('59.99', 'USD')).toEqual({ price: 5999, currency: 'USD' });
  });
  it('handles zero-decimal currencies', () => {
    expect(amountToMinor('12800', 'JPY')).toEqual({ price: 12800, currency: 'JPY' });
  });
  it('accepts numbers, thousands separators, and symbols', () => {
    expect(amountToMinor(1234.5, 'USD')).toEqual({ price: 123450, currency: 'USD' });
    expect(amountToMinor('$1,234.56', 'USD')).toEqual({ price: 123456, currency: 'USD' });
  });
  it('assumes 2 digits when currency is unknown', () => {
    expect(amountToMinor('12.99', undefined)).toEqual({ price: 1299, currency: undefined });
  });
  it('returns null for garbage', () => {
    expect(amountToMinor('free!', 'USD')).toBeNull();
  });
});

describe('parsePrice (free text)', () => {
  it('parses symbol prices', () => {
    expect(parsePrice('Now only $49.99!')).toEqual({ price: 4999, currency: 'USD' });
    expect(parsePrice('価格: ¥12,800（税込）')).toEqual({ price: 12800, currency: 'JPY' });
    expect(parsePrice('12 800 円')).toEqual({ price: 12800, currency: 'JPY' });
  });
  it('parses currency codes', () => {
    expect(parsePrice('Price: 49.99 EUR')).toEqual({ price: 4999, currency: 'EUR' });
  });
  it('refuses text without a currency marker', () => {
    expect(parsePrice('Model 3080, item 12345')).toBeNull();
  });
  it('refuses text without a number', () => {
    expect(parsePrice('$ TBA')).toBeNull();
  });
});

describe('normalizeCurrency', () => {
  it('uppercases valid 3-letter codes', () => {
    expect(normalizeCurrency('usd')).toBe('USD');
    expect(normalizeCurrency(' JPY ')).toBe('JPY');
  });
  it('returns undefined for invalid codes', () => {
    expect(normalizeCurrency('US$')).toBeUndefined();
    expect(normalizeCurrency('')).toBeUndefined();
    expect(normalizeCurrency(undefined)).toBeUndefined();
  });
});

describe('formatPrice', () => {
  it('formats known currencies', () => {
    expect(formatPrice(5999, 'USD')).toBe('$59.99');
    expect(formatPrice(12800, 'JPY')).toBe('¥12,800');
  });
  it('falls back to a bare number for unknown currency', () => {
    expect(formatPrice(1299, null)).toBe('12.99');
  });
  it('does not throw for invalid currency codes and contains the amount', () => {
    const result = formatPrice(1000, 'US$');
    expect(result).toContain('10');
  });
});
