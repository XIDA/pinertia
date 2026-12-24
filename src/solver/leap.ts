// The leap of a joint solve: where the rounds come closer to the answer only slowly, it goes there at once.

import { applyImpulse, impulse, speedAtTouch, touchSpeed } from './joint-push.ts'
import { dot } from './math.ts'
import type { SolverWorld } from './world.ts'

/**
 * So many rounds lie between two leaps, and after the last one. They bring back what the leap got wrong. A jam needs them most: it has
 * no answer, so the leap goes far in a wrong direction, and in the last round it would shoot the ball away.
 */
export const LEAP_EVERY = 10
/** Each round must leave at least this share of the way to the answer. If it leaves less, the rounds are fast enough. */
const SLOW = 0.5
/** A leap goes at most this many times as far as the last round. */
const LONGEST_LEAP = 1000

/**
 * A ball that is pinched between two nearly opposite sides, for example the tips of two raised flippers, comes closer to the answer by
 * less than 1% in each round. But each round then goes the same way, only a little shorter than the last one. So the sum of all rounds
 * to come is known, and the pushes can go there at once.
 *
 * If a heavy thing pinches a light one, the rounds only look like that, and the leap goes far past the answer. The rounds after it cannot
 * bring that back, and the light one is shot away with energy from nothing. The energy tells it: each round takes some away, so on the
 * way of the leap it falls until the best place and rises behind it. A leap that ends higher than it began goes back to the best place.
 * Returns true if it leapt, because then all speeds have changed.
 */
export function leapAhead(world: SolverWorld, roundsDone: number): boolean {
  const turn = roundsDone % LEAP_EVERY
  if (turn < LEAP_EVERY - 3) return false
  let both = 0
  let last = 0
  for (const contact of world.contacts) {
    if (!contact.live) continue
    const push = contact.push - contact.seenPush
    const rubX = contact.rubX - contact.seenRubX
    const rubY = contact.rubY - contact.seenRubY
    const rubZ = contact.rubZ - contact.seenRubZ
    both += push * contact.wayPush + rubX * contact.wayRubX + rubY * contact.wayRubY + rubZ * contact.wayRubZ
    last += contact.wayPush * contact.wayPush + contact.wayRubX * contact.wayRubX
    last += contact.wayRubY * contact.wayRubY + contact.wayRubZ * contact.wayRubZ
    contact.wayPush = push
    contact.wayRubX = rubX
    contact.wayRubY = rubY
    contact.wayRubZ = rubZ
    contact.seenPush = contact.push
    contact.seenRubX = contact.rubX
    contact.seenRubY = contact.rubY
    contact.seenRubZ = contact.rubZ
  }
  if (turn < LEAP_EVERY - 1 || !(both > SLOW * last) || both >= last) return false
  const share = Math.min(both / (last - both), LONGEST_LEAP)
  for (const contact of world.contacts) {
    if (!contact.live) continue
    // From here on, the way of a contact is its leap.
    contact.wayPush = Math.max(-contact.push, share * contact.wayPush)
    contact.wayRubX *= share
    contact.wayRubY *= share
    contact.wayRubZ *= share
  }
  const before = powerOfLeap(world)
  goOnByLeap(world, 1)
  const after = powerOfLeap(world)
  if (before + after > 0) goOnByLeap(world, before < 0 ? before / (before - after) - 1 : -1)
  return true
}

function goOnByLeap(world: SolverWorld, share: number): void {
  for (const contact of world.contacts) {
    if (!contact.live) continue
    impulse.push = share * contact.wayPush
    impulse.rubX = share * contact.wayRubX
    impulse.rubY = share * contact.wayRubY
    impulse.rubZ = share * contact.wayRubZ
    contact.push += impulse.push
    contact.rubX += impulse.rubX
    contact.rubY += impulse.rubY
    contact.rubZ += impulse.rubZ
    applyImpulse(world, contact)
  }
}

/** How much energy the leap adds at the speeds of now, for each share of it. Below 0, it takes energy away, as a push without bounce must. */
function powerOfLeap(world: SolverWorld): number {
  let sum = 0
  for (const contact of world.contacts) {
    if (!contact.live) continue
    speedAtTouch(world, contact)
    const { nx, ny, nz, wayPush, wayRubX, wayRubY, wayRubZ } = contact
    const { x, y, z } = touchSpeed
    sum += wayPush * (dot(x, y, z, nx, ny, nz) - contact.wantedSpeed) + dot(x, y, z, wayRubX, wayRubY, wayRubZ)
  }
  return sum
}
