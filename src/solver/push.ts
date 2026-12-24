// The push between a ball and a part that gives way, solved as one.
// Bounce and friction change each other there: friction turns a flipper, and that changes the speed across its surface. Solving
// the bounce first and the friction after it would give a wrong speed after a slanted hit. Fixed parts do not need this file.

import { lengthOf } from './math.ts'
import type { Ball } from './world.ts'

/**
 * How the speed of the ball against the part answers to a push at the contact, in the directions n (across), a and b (along).
 * nn: speed along n from a push along n, na: speed along a from a push along n, and so on.
 */
export const answerTo = { nn: 0, na: 0, nb: 0, aa: 0, ab: 0, bb: 0 }

/** Result of solvePush(): the impulse on the ball. */
export const push = { n: 0, a: 0, b: 0 }

const ROUNDS = 100
/** The direction of the friction has settled when it changes less than this in one round (squared). */
const SETTLED = 1e-12 * 1e-12
/** Halving the grip so often leaves almost none. */
const FEWER_GRIP = 6

/**
 * vn, va, vb: speed of the ball against the part now, with its spin. out: wanted speed across after the hit.
 * Either the ball does not slide afterwards, or friction works fully against the sliding that is left.
 */
export function solvePush(vn: number, va: number, vb: number, out: number, grip: number): void {
  // Friction may not bring more energy than the hit without it. On a very light part, strong friction could: then there is less grip.
  const most = Math.max(0, energyOf((out - vn) / answerTo.nn, 0, 0, vn, va, vb))
  if (stick(vn, va, vb, out, grip) && energyOf(push.n, push.a, push.b, vn, va, vb) <= most) return
  for (let i = 0; i < FEWER_GRIP; i++) {
    if (slide(vn, va, vb, out, grip) && energyOf(push.n, push.a, push.b, vn, va, vb) <= most) return
    grip *= 0.5
  }
  push.n = (out - vn) / answerTo.nn
  push.a = push.b = 0
}

/** Tries the push after which the ball does not slide. False if that needs more friction than there is. */
function stick(vn: number, va: number, vb: number, out: number, grip: number): boolean {
  const { nn, na, nb, aa, ab, bb } = answerTo
  const change = out - vn
  const cn = aa * bb - ab * ab
  const ca = nb * ab - na * bb
  const cb = na * ab - nb * aa
  const all = nn * cn + na * ca + nb * cb
  push.n = (cn * change - ca * va - cb * vb) / all
  push.a = (ca * change - (nn * bb - nb * nb) * va - (na * nb - nn * ab) * vb) / all
  push.b = (cb * change - (na * nb - nn * ab) * va - (nn * aa - na * na) * vb) / all
  const most = grip * push.n
  return push.n >= 0 && push.a * push.a + push.b * push.b <= most * most
}

/** Tries the push with full friction. Its direction (da, db) must be against the sliding after the hit, so it is found in rounds. */
function slide(vn: number, va: number, vb: number, out: number, grip: number): boolean {
  const { nn, na, nb, aa, ab, bb } = answerTo
  const change = out - vn
  // Good first guess: against the sliding after a push without friction.
  const slidingA = va + (na * change) / nn
  const slidingB = vb + (nb * change) / nn
  const sliding = Math.sqrt(slidingA * slidingA + slidingB * slidingB)
  if (sliding === 0) return false
  let da = -slidingA / sliding
  let db = -slidingB / sliding
  for (let round = 1; ; round++) {
    const across = nn + grip * (na * da + nb * db)
    if (across < nn * 0.05) return false
    push.n = change / across
    push.a = grip * push.n * da
    push.b = grip * push.n * db
    const restA = va + na * push.n + aa * push.a + ab * push.b
    const restB = vb + nb * push.n + ab * push.a + bb * push.b
    const ea = push.a - restA / (aa + bb)
    const eb = push.b - restB / (aa + bb)
    const length = Math.sqrt(ea * ea + eb * eb)
    if (length === 0) return false
    const movedA = ea / length - da
    const movedB = eb / length - db
    da = ea / length
    db = eb / length
    // If the ball then slides the way that friction pushes it, there was too much grip.
    if (round === ROUNDS || movedA * movedA + movedB * movedB < SETTLED) return restA * push.a + restB * push.b <= 0
  }
}

/** Twice the energy that this push adds to the ball and the part together. */
function energyOf(n: number, a: number, b: number, vn: number, va: number, vb: number): number {
  const { nn, na, nb, aa, ab, bb } = answerTo
  const afterN = vn + nn * n + na * a + nb * b
  const afterA = va + na * n + aa * a + ab * b
  const afterB = vb + nb * n + ab * a + bb * b
  return n * (vn + afterN) + a * (va + afterA) + b * (vb + afterB)
}

/** Two directions along the surface, at right angles to the normal and to each other. */
export const along = { ax: 1, ay: 0, az: 0, bx: 0, by: 1, bz: 0 }

export function chooseAlong(nx: number, ny: number, nz: number): void {
  // Start from the axis that is farthest away from the normal.
  let x = 0
  let y = -nz
  let z = ny
  if (Math.abs(nx) > 0.7) {
    x = nz
    y = 0
    z = -nx
  }
  const length = lengthOf(x, y, z)
  along.ax = x / length
  along.ay = y / length
  along.az = z / length
  along.bx = ny * along.az - nz * along.ay
  along.by = nz * along.ax - nx * along.az
  along.bz = nx * along.ay - ny * along.ax
}

/** The push along the surface also spins the ball. radius: of the ball, or 0 if it acts at the middle of the ball. */
export function spinBall(ball: Ball, radius: number): void {
  const twist = radius * ball.inverseInertia
  ball.wx += twist * (push.b * along.ax - push.a * along.bx)
  ball.wy += twist * (push.b * along.ay - push.a * along.by)
  ball.wz += twist * (push.b * along.az - push.a * along.bz)
}
