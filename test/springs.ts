// Another way to move balls, to judge the engine by: stiff springs in steps of a microsecond. It knows nothing of the solver, and solves nothing: all balls that touch
// press each other at the same time, as steel does. Slow, only for equal balls in an upright tray, and only for a few hundredths of a second.

/** Meters, seconds, m/s, and rad/s. Changed by springs(). */
export interface Moving {
  x: number
  y: number
  vx: number
  vy: number
  spin: number
}
export interface Tray {
  readonly radius: number
  /** Where the sides and the bottom begin. */
  readonly left: number
  readonly right: number
  readonly bottom: number
  readonly gravity: number
  /** Which share of the speed two balls give back, and a ball and a wall. Below 1. */
  readonly bounce: number
  readonly wallBounce: number
  readonly friction: number
  readonly wallFriction: number
}

/**
 * So long two balls touch in a hit, in s. Calculated with the formula of H. Hertz (1882) for steel balls of 27 mm and 0.08 kg that meet with 10 m/s: 51 millionths.
 * A shorter one leaves more energy in a pile: with 15 millionths, 22% of a shot and not 17%.
 */
const TOUCH_TIME = 50e-6
/** Chosen: with twice as many, two balls give back the same share to 0.001. */
const STEPS_IN_A_TOUCH = 50
/** Below this speed along the surface, in m/s, friction gets weaker. Chosen: dry friction at rest has no formula. */
const SOFT = 0.002
/** Balls nearer than this can meet before the pairs are listed again, in m. */
const NEAR = 0.004

/** A spring and a damper, so that two things give back this share of their speed at any speed. `mass`: 1/2 for two balls of 1, and 1 for a ball and a wall. */
function springFor(bounce: number, mass: number): readonly [spring: number, damper: number] {
  const lost = -Math.log(bounce)
  const damping = lost / Math.hypot(Math.PI, lost)
  const pace = Math.PI / TOUCH_TIME / Math.sqrt(1 - damping * damping)
  return [mass * pace * pace, 2 * mass * damping * pace]
}

/** Moves them for `time` seconds. Each has the mass 1. */
export function springs(balls: readonly Moving[], tray: Tray, time: number): void {
  const { radius, left, right, bottom, gravity, friction, wallFriction } = tray
  const steps = Math.ceil((time / TOUCH_TIME) * STEPS_IN_A_TOUCH)
  const step = time / steps
  const pair = springFor(tray.bounce, 0.5)
  const wall = springFor(tray.wallBounce, 1)
  const push = balls.map(() => ({ x: 0, y: 0, turn: 0 }))
  let pairs: (readonly [number, number])[] = []
  /** (nx, ny) points to ball `a`. `b` below 0: a wall. */
  function touch(a: number, b: number, gap: number, nx: number, ny: number): void {
    const [spring, damper] = b < 0 ? wall : pair
    const one = balls[a]!
    const { vx, vy, spin } = b < 0 ? { vx: 0, vy: 0, spin: 0 } : balls[b]!
    const [x, y] = [one.vx - vx, one.vy - vy]
    const normal = Math.max(0, -spring * gap - damper * (x * nx + y * ny))
    const slip = y * nx - x * ny - (one.spin + spin) * radius
    const rub = -(b < 0 ? wallFriction : friction) * normal * Math.max(-1, Math.min(1, slip / SOFT))
    for (const [id, side] of [
      [a, 1],
      [b, -1],
    ] as const) {
      if (id < 0) continue
      push[id]!.x += side * (normal * nx - rub * ny)
      push[id]!.y += side * (normal * ny + rub * nx)
      push[id]!.turn -= rub * radius
    }
  }
  for (let i = 0; i < steps; i++) {
    if (i % 20 === 0) {
      pairs = []
      for (let a = 0; a < balls.length; a++)
        for (let b = 0; b < a; b++)
          if (Math.hypot(balls[a]!.x - balls[b]!.x, balls[a]!.y - balls[b]!.y) < 2 * radius + NEAR) pairs.push([a, b])
    }
    for (const one of push) {
      one.x = one.turn = 0
      one.y = -gravity
    }
    for (const [a, b] of pairs) {
      const x = balls[a]!.x - balls[b]!.x
      const y = balls[a]!.y - balls[b]!.y
      const far = x * x + y * y
      if (far >= 4 * radius * radius) continue
      const d = Math.sqrt(far)
      touch(a, b, d - 2 * radius, x / d, y / d)
    }
    balls.forEach(({ x, y }, a) => {
      if (x - radius < left) touch(a, -1, x - radius - left, 1, 0)
      if (x + radius > right) touch(a, -1, right - x - radius, -1, 0)
      if (y - radius < bottom) touch(a, -1, y - radius - bottom, 0, 1)
    })
    balls.forEach((ball, a) => {
      ball.vx += step * push[a]!.x
      ball.vy += step * push[a]!.y
      ball.spin += (step * push[a]!.turn) / (0.4 * radius * radius)
      ball.x += step * ball.vx
      ball.y += step * ball.vy
    })
  }
}
