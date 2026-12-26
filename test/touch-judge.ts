// The judge of first touches: does a hard touch, which the exact way tells in this step, get lost? A step may end a hair before it. Then the next one must
// tell it, with the same speed and at the same side.
import type { World, XYZ } from '../src/index.ts'
import { WIDE } from './exact-piles.ts'

/** In mm: nearer than this, two touch. */
const NEAR = 0.02
/** In m/s: slower than this, two that touch come no closer. */
const RESTS = 0.05
/**
 * In m/s: so much may a touch that the next step tells differ from the speed that these two had. Gravity gives a ball 0.041 in a step, and the rest is for what
 * the balls beside it do in this hair.
 */
const SAME_SPEED = 0.05
/** The cosine of 25 degrees: a hit away from this direction is one at another part. */
const SAME_SIDE = 0.9
/** In mm and m/s: so near to the exact way, a ball has made the same hits. */
const SAME_WAY = [1e-3, 1e-3] as const

export interface Touch {
  readonly who: string
  readonly speed: number
  /** From the second one, or from the box, to the first ball. */
  readonly away: XYZ
}
export const touchesOf = (world: Pick<World, 'hits' | 'ballHits'>): Touch[] => [
  ...world.ballHits.map(({ ball, other, speed, away }): Touch => ({ who: `${ball}+${other}`, speed, away })),
  ...world.hits.map(({ ball, speed, away }): Touch => ({ who: `${ball}+box`, speed, away })),
]

/** All that touches now, and how fast it comes closer. A ball in a corner touches two sides. */
export function touchingNow({ balls }: Pick<World, 'balls'>): Touch[] {
  const found: Touch[] = []
  for (const a of balls) {
    const sides: [gap: number, away: XYZ][] = [
      [a.x - 2, [1, 0, 0]],
      [WIDE - 2 - a.x, [-1, 0, 0]],
      [a.y - 2, [0, 1, 0]],
    ]
    for (const [gap, away] of sides)
      if (gap - a.radius < NEAR) found.push({ who: `${a.id}+box`, speed: -(a.vx * away[0] + a.vy * away[1]), away })
    for (const b of balls) {
      if (a.id >= b.id) continue
      const [x, y, z] = [a.x - b.x, a.y - b.y, a.z - b.z]
      const far = Math.hypot(x, y, z)
      if (far - a.radius - b.radius >= NEAR) continue
      const speed = -((a.vx - b.vx) * x + (a.vy - b.vy) * y + (a.vz - b.vz) * z) / far
      found.push({ who: `${a.id}+${b.id}`, speed, away: [x / far, y / far, z / far] })
    }
  }
  return found
}

type State = Pick<World, 'balls' | 'hits' | 'ballHits'>
const dot = (a: XYZ, b: XYZ): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Is it told here, at this side and with nearly this speed? */
const isTold = (world: State, { who, speed, away }: Touch): boolean =>
  touchesOf(world).some((one) => one.who === who && Math.abs(one.speed - speed) <= SAME_SPEED && dot(one.away, away) >= SAME_SIDE)

/** Do all balls of this touch go on as in the exact way? Then they have made the same hits. */
function wentTheSameWay(world: State, exact: State, who: string): boolean {
  const [place, speed] = SAME_WAY
  return who.split('+').every((id) => {
    const [a, b] = [world, exact].map(({ balls }) => balls.find((ball) => String(ball.id) === id))
    if (!a || !b) return true
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < place && Math.hypot(a.vx - b.vx, a.vy - b.vy, a.vz - b.vz) < speed
  })
}

/**
 * What became of a touch that the exact way tells in this step, and this world does not? `silent`: it came about, and nobody hears it. `due`: it is about
 * to come, and the next step must tell these. `other`: these balls went another way.
 */
export function judge(world: State, exact: State, { who }: Touch): 'silent' | 'other' | { due: Touch[] } {
  const touching = touchingNow(world).filter((one) => one.who === who)
  const due = touching.filter(({ speed }) => speed > RESTS)
  if (due.length > 0) return { due }
  return touching.length > 0 || wentTheSameWay(world, exact, who) ? 'silent' : 'other'
}

/** Do these two touch now, and come no closer? */
export function lies(world: State, { who }: Touch): boolean {
  const touching = touchingNow(world).filter((one) => one.who === who)
  return touching.length > 0 && touching.every(({ speed }) => speed <= RESTS)
}

/** The ones of the last step that this step does not tell, or at another side, or with another speed. */
export const lost = (world: State, due: readonly Touch[]): Touch[] => due.filter((touch) => !isTold(world, touch))
