// The world's own copy of a solid, so that a game may change or use again the objects that it gave.
import type { Solid } from '../base/api.ts'

function copyOf<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copyOf) as T
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([name, inside]) => [name, copyOf(inside)])) as T
}

/** After `checkSolid`, which looks at the same fields. `decide` may also be a method of a class, and then it is no entry. */
export const copyOfSolid = (solid: Solid): Solid => ({ ...copyOf(solid), ...(solid.decide && { decide: solid.decide }) })
