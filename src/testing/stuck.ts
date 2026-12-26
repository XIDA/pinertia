// Finds balls that got stuck, for tests of games. A table can be right for the judge of watch.ts, and still have a hole in which a ball stays.
import type { World2D } from '../base/api-2d.ts'
import type { Ball, World } from '../base/api.ts'
import type { Seconds } from '../base/units.ts'
import { STEP } from '../base/limits.ts'
import { checkWorld } from '../base/world.ts'
import { checkOptions } from './options.ts'

/** For `Stuck`. For a 2D world, its type is `StuckOptions<World2D>`. */
export interface StuckOptions<W extends World | World2D = World> {
  /** For how long a ball must stay at one place. Normally 10. */
  readonly seconds?: Seconds
  /** Is this ball right where it is now, for example because it waits on the plunger? A held one always is. */
  readonly mayRest?: (ball: W['balls'][number]) => boolean
}

/**
 * Finds a ball that got stuck: for 10 s, its middle went nowhere farther than its own radius away. It only reads where the balls are, so it can look at hundreds of
 * games. Use one for the whole game.
 */
export class Stuck<W extends World | World2D = World> {
  private readonly world: W
  private readonly seconds: Seconds
  private readonly mayRest: (ball: W['balls'][number]) => boolean
  private readonly stays = new Map<number, { readonly at: readonly number[]; readonly layer: number; steps: number }>()

  /** Without options, no ball may stay at one place for 10 s. */
  constructor(world: W, options: StuckOptions<W> = {}) {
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
    for (const ball of world.balls as readonly W['balls'][number][]) {
      const { id, x, y } = ball
      const layer = 'layer' in ball ? ball.layer : 0
      const at = 'layer' in ball ? [x, y] : [x, y, (ball as Ball).z]
      const stay = stays.get(id)
      const way = stay?.layer === layer ? Math.hypot(...at.map((side, i) => side - stay.at[i]!)) : Infinity
      if (!stay || way > ball.radius || ball.held || this.mayRest(ball)) stays.set(id, { at, layer, steps: 0 })
      else if (++stay.steps * STEP >= this.seconds) {
        const place = at.map((side) => side.toFixed(1)).join(', ') + (layer === 0 ? '' : ` on layer ${layer}`)
        return `ball ${id} has been at ${place} for ${(stay.steps * STEP).toFixed(1)} s, and touches ${world.touching(id).join(', ') || 'no solid'}`
      }
    }
    return undefined
  }
}
