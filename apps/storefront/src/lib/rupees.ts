export function rupeesToMinor(value: string): number | null {
  const normalized = value.trim();
  if (!/^[0-9]{1,11}(?:\.[0-9]{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  if (!whole) return null;
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return minor <= 1_000_000_000_000n ? Number(minor) : null;
}
