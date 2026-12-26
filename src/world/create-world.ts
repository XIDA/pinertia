// Opens a world. `is2D` or two numbers of gravity make a 2D world, and all else one with heights.
import type { World2D, WorldOptions2D } from '../base/api-2d.ts'
import type { World, WorldOptions } from '../base/api.ts'
import { checkObject } from './check.ts'
import { RunningWorld } from './running-world.ts'
import { RunningWorld2D } from './running-world-2d.ts'

/**
 * Opens an empty world. With `is2D: true` or a gravity of two numbers, it is a 2D world, and else a 3D world. It stays what it is.
 * A wrong name such as `world.ballbounce = 0.9` is an error, and no new field that nobody reads.
 * @example
 * ```js
 * const table = createWorld({ gravity: slope(6.5) }) // 3D: a table that leans
 * const side = createWorld({ gravity: [0, -9.81] }) // 2D: seen from the side
 * const above = createWorld({ is2D: true }) // 2D: seen from above, without gravity
 * ```
 */
export function createWorld(options: WorldOptions2D): World2D
// The last one, because `ReturnType<typeof createWorld>` takes it.
/** Opens an empty 3D world. With two numbers of gravity or `is2D: true`, it is a 2D world. */
export function createWorld(options?: WorldOptions): World
export function createWorld(options: WorldOptions | WorldOptions2D = {}): World | World2D {
  checkObject('A world', '"createWorld"', options)
  // What disagrees is told by the world that it opens.
  const is2D = ({ is2D, gravity }: WorldOptions | WorldOptions2D): boolean =>
    is2D === undefined ? Array.isArray(gravity) && gravity.length === 2 : is2D
  return Object.preventExtensions(
    is2D(options) === true ? new RunningWorld2D(options as WorldOptions2D) : new RunningWorld(options as WorldOptions),
  )
}
