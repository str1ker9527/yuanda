/** Keep fractional digits exact. This function is also embedded in offline HTML. */
export function parseDecimal(input) {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  if (typeof input === 'number' && Math.abs(input) > Number.MAX_SAFE_INTEGER) return null;
  const text = String(input).trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  // Bound work before BigInt conversion or exponentiation, even for very long input.
  const digits = (whole + fraction).replace(/^-?0*/, '');
  if (digits.length > 64 || fraction.length > 64) return null;
  return { units: BigInt(digits || '0') * (text.startsWith('-') ? -1n : 1n), scale: fraction.length };
}

/** Aggregate original decimal digits without a binary floating-point round trip. */
export function decimalTotal(values, subtract = false) {
  let units = 0n, scale = 0;
  for (const [index, value] of values.entries()) {
    const part = parseDecimal(value);
    if (!part) return null;
    const precision = Math.max(scale, part.scale);
    units = units * 10n ** BigInt(precision - scale) + (subtract && index === 1 ? -part.units : part.units) * 10n ** BigInt(precision - part.scale);
    scale = precision;
  }
  if (!scale || units === 0n) return String(units);
  const digits = String(units < 0n ? -units : units).padStart(scale + 1, '0');
  const fraction = digits.slice(-scale).replace(/0+$/, '');
  return (units < 0n ? '-' : '') + digits.slice(0, -scale) + (fraction ? '.' + fraction : '');
}
