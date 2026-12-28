// Stands in for `isDeepStrictEqual` of Node in a page: for numbers, texts, lists, and plain objects, which is all that a world answers.
export function isDeepStrictEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false
  const names = Object.keys(a)
  const of = (one: object, name: string): unknown => (one as Record<string, unknown>)[name]
  return names.length === Object.keys(b).length && names.every((name) => name in b && isDeepStrictEqual(of(a, name), of(b, name)))
}
