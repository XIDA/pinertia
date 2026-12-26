// The world's own copy of a solid, so that a game may change or use again the objects that it gave. And a frozen one for a game that reads it back.
import type { Sensor, Solid } from '../base/api.ts'
import type { Sensor2D, Solid2D } from '../base/api-2d.ts'
import { exactly } from '../base/vectors.ts'

/** What is done with each new object and list. */
type Finish = <T extends object>(made: T) => T

function copyOf<T>(value: T, finish: Finish): T {
  if (Array.isArray(value)) return finish(value.map((one) => copyOf(one, finish))) as T
  if (typeof value !== 'object' || value === null) return value
  return finish(Object.fromEntries(Object.entries(value).map(([name, inside]) => [name, copyOf(inside, finish)]))) as T
}

/**
 * `checkSolid` takes a direction with three digits. The solver counts with it as an axis, and on one that is not exactly 1 long, a ball gets faster or
 * slower at each bounce. So it is made exact here, once, for the solver and for all questions.
 */
export function withExactDirection<T extends Solid | Sensor>(solid: T): T {
  const { motion } = solid
  if (motion?.is === 'slide') return { ...solid, motion: { ...motion, along: exactly(motion.along) } }
  if ((motion?.is !== 'turn' && motion?.is !== 'hinge') || !motion.axis) return solid
  return { ...solid, motion: { ...motion, axis: exactly(motion.axis) } }
}

/** After `checkSolid`, which looks at the same fields. `decide` may also be a method of a class, and then it is no entry. */
export const copyOfSolid = <T extends Solid | Sensor | Solid2D | Sensor2D>(solid: T, finish: Finish = (made) => made): T =>
  finish({ ...copyOf(solid, finish), ...(!solid.sensor && solid.decide && { decide: solid.decide }) })
