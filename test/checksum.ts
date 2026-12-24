// A checksum of many numbers.

/** Changes when a single bit of a single number changes (FNV-1a, 32 bits). */
export function checksum(numbers: readonly number[]): string {
  let hash = 0x811c9dc5
  for (const byte of new Uint8Array(new Float64Array(numbers).buffer)) hash = Math.imul(hash ^ byte, 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}
