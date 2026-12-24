// The world's own copy of a solid, so that a game may change or use again the objects that it gave. It is frozen, because a game may read it in `solids`.
import type { Solid } from '../base/api.ts'

function copyOf<T>(value: T): T {
  if (Array.isArray(value)) return Object.freeze(value.map(copyOf)) as T
  if (typeof value !== 'object' || value === null) return value
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([name, inside]) => [name, copyOf(inside)]))) as T
}

/** After `checkSolid`, which looks at the same fields. `decide` may also be a method of a class, and then it is no entry. */
export const copyOfSolid = (solid: Solid): Solid =>
  Object.freeze({ ...copyOf(solid), ...(solid.decide && { decide: solid.decide }) })
