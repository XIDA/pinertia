// Screw lines and screw surfaces: a wire or a flat ring that also goes along its axis, evenly with the angle, by `rise` for each radian.
// The nearest angle has no formula. It is where the squared distance stops shrinking. It needs a piece of at most half a turn, so that the
// angle of a point has only one meaning.

import { angle, angleOf, clamp, sinCos } from './math.ts'
import type { Part } from './world.ts'

/**
 * Result of toTwisted(), in the frame of the part: the nearest place, and if it really lies on the part. If not, it is where the part would go
 * on, or with `isEnd` the nearest place at the end or edge.
 */
export const twist = { x: 0, y: 0, z: 0, onPart: true, isEnd: false }

/** Chosen, in radians. Two pieces of one screw meet at the same angle, and rounding may not leave a hole between them. */
const HAIR = 1e-9
/** Chosen: Newton's method doubles the right digits in each round, and random screws took 1 to 4. */
const ROUNDS = 12
/** Chosen: so many tries along the angle. They only have to find the right valley. */
const TRIES = 24
/** Halving two tries of a half turn so often leaves less than HAIR / 1000. */
const HALVINGS = 38

/** Sets `twist` for a point in the frame of the part. Leaves `angle` as it was, because the mover of the part may still need it. */
export function toTwisted(part: Part, x: number, y: number, z: number): void {
  const { rise, halfAngle } = part
  const { sin: sinBefore, cos: cosBefore } = angle
  const isRing = part.kind === 'ring'
  const squared = x * x + y * y
  // How strongly the point holds the nearest place at its own angle.
  const hold = isRing ? squared : part.radius * Math.sqrt(squared)
  // The angle of the nearest place is off by a sine of (this way along the axis) * rise / hold. Up to a half, there is only one such place, and
  // Newton's method is sure to find it from the angle of the point.
  if (2 * Math.abs(rise) * (Math.abs(z) + Math.abs(rise) * halfAngle) >= hold) toTwistedNearAxis(part, x, y, z)
  else {
    const start = angleOf(y, x)
    let at = start
    for (let i = 0; i < ROUNDS; i++) {
      sinCos(start - at)
      const { sin, cos } = angle
      const wrong = (isRing ? hold * sin * cos : hold * sin) + rise * (z - rise * at)
      const bend = (isRing ? hold * (cos * cos - sin * sin) : hold * cos) + rise * rise
      if (!(bend > 0)) break
      const next = at + wrong / bend
      if (next === at) break
      at = next
    }
    sinCos(at)
    const out = isRing ? x * angle.cos + y * angle.sin : part.radius
    setTwist(at, out, rise)
    twist.onPart = Math.abs(at) <= halfAngle + HAIR && (!isRing || (out >= part.innerRadius && out <= part.outerRadius))
    twist.isEnd = false
  }
  angle.sin = sinBefore
  angle.cos = cosBefore
}

function setTwist(at: number, out: number, rise: number): void {
  twist.x = out * angle.cos
  twist.y = out * angle.sin
  twist.z = rise * at
}

/**
 * Close to the axis, the way along it counts more than the angle of the point. So the nearest place can have any angle, and there can be two that
 * are almost as near. Only a bend that is hardly wider than the ball lets it come there. Look everywhere, then halve the way around the best.
 */
function toTwistedNearAxis(part: Part, x: number, y: number, z: number): void {
  const { rise, halfAngle } = part
  const inner = part.kind === 'ring' ? part.innerRadius : part.radius
  const outer = part.kind === 'ring' ? part.outerRadius : part.radius
  const between = (2 * halfAngle) / TRIES
  let best = Infinity
  let low = 0
  for (let i = 0; i <= TRIES; i++) {
    const at = i * between - halfAngle
    sinCos(at)
    const along = x * angle.cos + y * angle.sin
    const out = clamp(along, inner, outer)
    const up = z - rise * at
    const squared = out * out - 2 * out * along + up * up
    if (squared >= best) continue
    best = squared
    low = at - between
  }
  let high = low + 2 * between
  let at = low
  for (let i = 0; i < HALVINGS; i++) {
    at = (low + high) / 2
    sinCos(at)
    const out = clamp(x * angle.cos + y * angle.sin, inner, outer)
    if (out * (y * angle.cos - x * angle.sin) + rise * (z - rise * at) > 0) low = at
    else high = at
  }
  const isPast = Math.abs(at) > halfAngle + HAIR
  if (isPast) at = clamp(at, -halfAngle, halfAngle)
  sinCos(at)
  const along = x * angle.cos + y * angle.sin
  const out = clamp(along, inner, outer)
  setTwist(at, out, rise)
  twist.isEnd = isPast || (part.kind === 'ring' && out !== along)
  twist.onPart = !twist.isEnd
}

/** toTwisted() found no place on the part, but one in this distance. At least so far must a ball of this radius go before it can touch the part. */
export function wayOntoTwisted(part: Part, x: number, y: number, radius: number, distance: number): number {
  if (twist.isEnd) return distance - radius
  const r = Math.sqrt(x * x + y * y)
  const inner = part.kind === 'ring' ? part.innerRadius : part.radius
  // How far the point is beyond the end of the angle.
  let way = Math.abs(y) * part.cosHalfAngle - x * Math.sqrt(1 - part.cosHalfAngle * part.cosHalfAngle)
  if (part.kind === 'ring') way = Math.max(way, inner - r, r - part.outerRadius)
  // The normal of a screw leans by rise / inner at most, so a ball that touches it can be so far beside the place.
  return way - (Math.abs(part.rise) * radius) / Math.sqrt(inner * inner + part.rise * part.rise)
}
