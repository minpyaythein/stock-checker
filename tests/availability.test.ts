import { describe, expect, it } from 'vitest';
import { mapAvailability } from '../src/extract/availability';

describe('mapAvailability', () => {
  it('maps schema.org URIs', () => {
    expect(mapAvailability('https://schema.org/InStock')).toBe(true);
    expect(mapAvailability('http://schema.org/OutOfStock')).toBe(false);
    expect(mapAvailability('https://schema.org/SoldOut')).toBe(false);
    expect(mapAvailability('https://schema.org/LimitedAvailability')).toBe(true);
    expect(mapAvailability('https://schema.org/PreOrder')).toBe(false);
  });
  it('maps OG-style words case/space-insensitively', () => {
    expect(mapAvailability('instock')).toBe(true);
    expect(mapAvailability('In Stock')).toBe(true);
    expect(mapAvailability('out of stock')).toBe(false);
    expect(mapAvailability('oos')).toBe(false);
  });
  it('returns undefined for unknown or empty values', () => {
    expect(mapAvailability('https://schema.org/SomethingNew')).toBeUndefined();
    expect(mapAvailability('')).toBeUndefined();
    expect(mapAvailability(undefined)).toBeUndefined();
    expect(mapAvailability(null)).toBeUndefined();
  });
});
