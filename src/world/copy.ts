// The world's own copy of a solid, so that a game may change or use again the objects that it gave. And a frozen one for a game that reads it back.
import type { Sensor, Solid } from '../base/api.ts'

/** What is done with each new object and list. */
type Finish = <T extends object>(made: T) => T

function copyOf<T>(value: T, finish: Finish): T {
  if (Array.isArray(value)) return finish(value.map((one) => copyOf(one, finish))) as T
  if (typeof value !== 'object' || value === null) return value
  return finish(Object.fromEntries(Object.entries(value).map(([name, inside]) => [name, copyOf(inside, finish)]))) as T
}

/** After `checkSolid`, which looks at the same fields. `decide` may also be a method of a class, and then it is no entry. */
export const copyOfSolid = <T extends Solid | Sensor>(solid: T, finish: Finish = (made) => made): T =>
  finish({ ...copyOf(solid, finish), ...(!solid.sensor && solid.decide && { decide: solid.decide }) })
