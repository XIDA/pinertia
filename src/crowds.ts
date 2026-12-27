// The fifth entry of the package, for a game with large piles of balls: a way to solve them that costs less. Only a world that gets `crowds` uses it.
import type { CrowdWay } from './base/api.ts'
import { version } from './base/version.ts'
import { Crowds } from './solver/crowd.ts'
import type { CrowdMaker } from './solver/world.ts'

/**
 * Gives a world crowds: `createWorld({ crowds })`. A pile of more than 20 balls that moves is then solved four times in a step, and not at the exact
 * moment of each touch. Leave crowds off in narrow tubes. Balls can pass each other or escape through a wall.
 */
export const crowds: CrowdWay = Object.freeze<CrowdMaker>({ version, make: () => new Crowds() })
