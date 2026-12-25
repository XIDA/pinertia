// Opens a world: two numbers of gravity make a 2D world, and all else one with heights.
import type { World2D, WorldOptions2D } from '../base/api-2d.ts'
import type { World, WorldOptions } from '../base/api.ts'
import { checkObject } from './check.ts'
import { RunningWorld } from './running-world.ts'
import { RunningWorld2D } from './running-world-2d.ts'

/**
 * Opens an empty world. Its gravity decides once: with three numbers or none, it is a 3D world, and with two, it is a 2D world.
 * A wrong name such as `world.ballbounce = 0.9` is an error, and no new field that nobody reads.
 * @example
 * ```js
 * const world = createWorld({ gravity: [0, -1.11, -9.75] }) // 3D: a table that leans by 6.5 degrees, as `slope(6.5)`
 * const flat = createWorld({ gravity: [0, -1.11] }) // the same in 2D, seen from above: no z anywhere
 * ```
 */
export function createWorld(options: WorldOptions2D): World2D
// The last one, because `ReturnType<typeof createWorld>` takes it.
export function createWorld(options?: WorldOptions): World
export function createWorld(options: WorldOptions | WorldOptions2D = {}): World | World2D {
  checkObject('A world', '"createWorld"', options)
  const is2D = (given: WorldOptions | WorldOptions2D): given is WorldOptions2D =>
    Array.isArray(given.gravity) && given.gravity.length === 2
  return Object.preventExtensions(is2D(options) ? new RunningWorld2D(options) : new RunningWorld(options))
}
