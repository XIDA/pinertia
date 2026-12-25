// Finds balls that got stuck, for tests of games. A table can be right for the judge of watch.ts, and still have a hole in which a ball stays.
import type { Ball, World } from '../base/api.ts'
import type { Seconds, XYZ } from '../base/units.ts'
import { STEP } from '../base/limits.ts'
import { checkWorld } from '../base/world.ts'
import { checkOptions } from './options.ts'

/** For `Stuck`. */
export interface StuckOptions {
  /** For how long a ball must stay at one place. Normally 10. */
  readonly seconds?: Seconds
  /** Is this ball right where it is now, for example because it waits on the plunger? A held one always is. */
  readonly mayRest?: (ball: Ball) => boolean
}

/**
 * Finds a ball that got stuck: for 10 s, its middle went nowhere farther than its own radius away. It only reads where the balls are, so it can look at hundreds of
 * games. Use one for the whole game.
 */
export class Stuck {
  private readonly world: World
  private readonly seconds: Seconds
  private readonly mayRest: (ball: Ball) => boolean
  private readonly stays = new Map<number, { readonly at: XYZ; steps: number }>()

  /** Without options, no ball may stay at one place for 10 s. */
  constructor(world: World, options: StuckOptions = {}) {
    checkWorld('Stuck', world)
    checkOptions('Stuck', options, ['seconds', 'mayRest'])
    const { seconds = 10, mayRest = () => false } = options
    this.world = world
    this.seconds = seconds
    this.mayRest = mayRest
  }

  /** Call it after each step. Returns a text with the first ball that is stuck, where, and for how long, or undefined. */
  look(): string | undefined {
    const { world, stays } = this
    for (const id of stays.keys()) if (!world.ball(id)) stays.delete(id)
    for (const ball of world.balls) {
      const { id, x, y, z } = ball
      const stay = stays.get(id)
      const way = stay ? Math.hypot(x - stay.at[0], y - stay.at[1], z - stay.at[2]) : Infinity
      if (!stay || way > ball.radius || ball.held || this.mayRest(ball)) stays.set(id, { at: [x, y, z], steps: 0 })
      else if (++stay.steps * STEP >= this.seconds) {
        const place = [x, y, z].map((side) => side.toFixed(1)).join(', ')
        return `ball ${id} has been at ${place} for ${(stay.steps * STEP).toFixed(1)} s, and touches ${world.touching(id).join(', ') || 'no solid'}`
      }
    }
    return undefined
  }
}
