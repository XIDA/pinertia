// Plays the first table while nobody else does. It has one finger for each flipper, and sees only where the ball is and how fast it comes, as a visitor does.
import { STEPS_PER_SECOND } from 'pinertia'
import type { Side } from './hero.ts'

/* All of these numbers are chosen, and test/bot.test.ts measures how it plays with them. */
/** Where on a flipper it wants to meet the ball, as a share of the length: at least so far from the pivot, and by chance up to so much more. So each shot goes another way. */
const AIM = [0.45, 0.5] as const
/** The same for its first shot with a ball. From here, nearly each one meets a letter in all windows, also on a phone. With the whole range, it was one ball in six that met none. */
const FIRST = [0.5, 0.2] as const
/** So often, its finger comes too late, as that of anybody. Then it aims behind the tip. After so many seconds, it lets a ball go, because the next one shows the way through the logo again. */
const [MISS, LATE, TIRED] = [0.12, 1.12, 30] as const
/** It presses when there is so little between the ball and the flipper, in mm, and earlier by so much for each m/s of the ball. A ball that comes from the rails hops over the flipper at 12 mm. */
const [NEAR, SOONER] = [18, 14] as const
/** It holds a flipper up for so many seconds, and by chance up to so much longer. */
const HOLD = [0.12, 0.12] as const

/** A ball as a flipper at rest sees it. */
export interface Seen {
  /** How far it is from the pivot, as a share of the length of the flipper. */
  readonly along: number
  /** What is between the two, in mm. */
  readonly gap: number
  /** How fast it comes nearer, in m/s. */
  readonly falls: number
}

export class Bot {
  private readonly chance: () => number
  private readonly aims = { left: AIM[0], right: AIM[0] } as Record<Side, number>
  /** So many steps, each finger still stays down. */
  private readonly holds = { left: 0, right: 0 } as Record<Side, number>
  /** It has hit this ball before. The first time, it takes care, or some balls would be gone after two seconds. */
  private isWarm = false

  constructor(chance: () => number) {
    this.chance = chance
  }

  /** Takes both fingers away. The next ball that it plays is a new one for it. */
  rest(): void {
    this.holds.left = this.holds.right = 0
    this.isWarm = false
  }

  /** Does this finger hold its button in the next step? Ask once for each step, with the ball that is in play for so many seconds. */
  holdsNow(side: Side, ball: Seen | undefined, seconds: number): boolean {
    if (this.holds[side] > 0) return --this.holds[side] > 0
    if (!ball) {
      this.isWarm = false
      return false
    }
    const { along, gap, falls } = ball
    // While the ball is far away, it thinks of the next shot.
    if (gap > 60) {
      const [least, more] = this.isWarm ? AIM : FIRST
      this.aims[side] = this.isWarm && this.chance() < MISS ? LATE : least + more * this.chance()
    }
    if (seconds > TIRED || along < this.aims[side] || along > 1.4 || gap < -15 || gap > NEAR + SOONER * falls) return false
    this.holds[side] = Math.ceil((HOLD[0] + HOLD[1] * this.chance()) * STEPS_PER_SECOND)
    this.isWarm = true
    return true
  }
}
