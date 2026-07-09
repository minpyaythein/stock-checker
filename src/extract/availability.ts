const IN_VALUES = new Set(['instock', 'instoreonly', 'onlineonly', 'limitedavailability', 'available']);
const OUT_VALUES = new Set(['outofstock', 'soldout', 'discontinued', 'preorder', 'backorder', 'oos', 'unavailable']);

/**
 * Map a schema.org availability URI or an OG-style word to a stock flag.
 * PreOrder/BackOrder count as NOT in stock (not buyable right now).
 * Unknown values return undefined — never guess.
 */
export function mapAvailability(value: string | undefined | null): boolean | undefined {
  if (!value) return undefined;
  const v = value.toLowerCase().replace(/^https?:\/\/schema\.org\//, '').replace(/[\s_-]/g, '');
  if (IN_VALUES.has(v)) return true;
  if (OUT_VALUES.has(v)) return false;
  return undefined;
}
