// A joint solve has no bounce. So in the middle of a step, what still closes fast in its group bounces before it, one contact after the other, as when each hit
// comes alone. The solve gets only the rest. Without this, one solve took up to three quarters of the energy of a ball that hits a pile.

import { stops } from './ask-game.ts'
import { gapOfPart } from './contacts.ts'
import { hitBalls } from './hit-balls.ts'
import { hitPart } from './hit-part.ts'
import { lengthOf } from './math.ts'
import { surface } from './shapes.ts'
import type { Contact, SolverWorld } from './world.ts'

/** As in joint-prepare.ts: what is further apart does not touch now, in m. */
const TOUCHES_NOW = 1e-7
/** So many bounces for each contact. Then the solve takes what is left, or two walls could throw a row of balls to and fro without end. */
const MOST_BOUNCES = 8

/** A contact that may bounce, with its direction toward the first ball. */
class Fast {
  first = 0
  /** -1: it is a part. */
  second = -1
  part = -1
  nx = 0
  ny = 0
  nz = 0
  /** It has thrown the ball away faster than it came, or let it pass. So it would do again and again at this moment: the solve asks once more. */
  isSpent = false
}
const fast: Fast[] = []

/** Only if two balls touch in it: one ball between solids has the solve for its corner. */
export function bounceInTurn(world: SolverWorld, group: readonly Contact[]): void {
  const count = listFast(world, group)
  for (let left = MOST_BOUNCES * count; left > 0; left--) {
    const next = fastest(world, count)
    if (!next) return
    const before = closingOf(world, next)
    world.balls[next.first]!.search = true
    if (next.second < 0) hitPart(world, next.first, next.part, -1)
    else {
      world.balls[next.second]!.search = true
      hitBalls(world, next.first, next.second)
    }
    const after = closingOf(world, next)
    next.isSpent = -after > before || after > world.noBounceSpeed
  }
}

function listFast(world: SolverWorld, group: readonly Contact[]): number {
  const { balls, parts } = world
  let count = 0
  let haveTwo = false
  for (const contact of group) {
    const ball = balls[contact.ball]!
    if (ball.outline || ball.held || !ball.active) continue
    const one = (fast[count] ??= new Fast())
    if (contact.other >= 0) {
      const other = balls[contact.other]!
      if (other.outline || other.held || !other.active) continue
      const isFirst = contact.ball > contact.other
      const [a, b] = isFirst ? [ball, other] : [other, ball]
      const [x, y, z] = [a.x - b.x, a.y - b.y, a.z - b.z]
      const d = lengthOf(x, y, z)
      if (d - a.radius - b.radius > TOUCHES_NOW || d < 1e-14) continue
      one.first = Math.max(contact.ball, contact.other)
      one.second = Math.min(contact.ball, contact.other)
      one.part = -1
      one.nx = x / d
      one.ny = y / d
      one.nz = z / d
      haveTwo = true
    } else {
      const part = parts[contact.part]!
      // A mover pushes in the solve.
      if (part.mover >= 0 || !stops(ball, part)) continue
      if (gapOfPart(world, ball, contact) > TOUCHES_NOW) continue
      one.first = contact.ball
      one.second = -1
      one.part = contact.part
      one.nx = surface.nx
      one.ny = surface.ny
      one.nz = surface.nz
    }
    one.isSpent = false
    count++
  }
  return haveTwo ? count : 0
}

/** The one that closes fastest, and of two that are equal the one with the lower numbers. So the order of the lists does not count. */
function fastest(world: SolverWorld, count: number): Fast | null {
  const { noBounceSpeed } = world
  let best: Fast | null = null
  let speed = noBounceSpeed
  for (let i = 0; i < count; i++) {
    const one = fast[i]!
    if (one.isSpent) continue
    const closing = closingOf(world, one)
    if (closing < speed || closing <= noBounceSpeed || (closing === speed && best && !isBefore(one, best))) continue
    best = one
    speed = closing
  }
  return best
}

/** How fast the two come closer, in m/s. */
function closingOf({ balls }: SolverWorld, { first, second, nx, ny, nz }: Fast): number {
  const { vx, vy, vz } = balls[first]!
  const own = -vx * nx - vy * ny - vz * nz
  if (second < 0) return own
  const other = balls[second]!
  return own + other.vx * nx + other.vy * ny + other.vz * nz
}

const isBefore = (a: Fast, b: Fast): boolean =>
  a.first !== b.first ? a.first < b.first : a.second !== b.second ? a.second < b.second : a.part < b.part
