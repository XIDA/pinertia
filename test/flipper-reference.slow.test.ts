// A second solver, made only for this test, must agree with the engine about a ball that a flipper hits, carries, or lets roll along it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, STEPS_PER_SECOND } from '../src/index.ts'

const DEGREE = Math.PI / 180
/** Radius of the ball in m. The second solver works in m, radians, and the weight of one ball. */
const BALL = 0.0135
/** Chosen, close to the flippers of the guide. `half` is half of its thickness. */
const FLIPPER = { length: 0.07, half: 0.009, rest: -25 * DEGREE, end: 25 * DEGREE, tipSpeed: 8, tipWeight: 0.2, bounce: 0.5, grip: 0.4 } // prettier-ignore

/**
 * So far may both be apart: this share of the speed, and as much to a side, which is 0.29 degrees. Calculated: nothing else pulls here, so a flipper
 * that is 1% too fast makes a ball that lies on it 1% too fast. Half of that tells the right flipper from this wrong one.
 */
const TOLERANCE = 0.005
/** Length of a piece of time in the second solver, in s. Chosen: the test checks that half of it changes less than a tenth of the tolerance. */
const PIECE = 1e-6
/** In m/s. A slower touch does not bounce: `limits.restSpeed` of the engine is documented with this number. */
const REST_SPEED = 0.05
/** Both look at the ball after so many steps. Chosen: it has left the flipper long before. */
const STEPS = 14

/**
 * The start, seen from the resting flipper: m from the pivot, m above it, m/s toward the tip, m/s down to it. Then the ms until the press.
 * All are chosen with the second solver alone. Each flying ball has one clean hit: where one hit more or less decides, a small difference grows, and
 * the scene proves nothing. A gap of 0.001 mm is a touch.
 */
type Scene = readonly [along: number, gap: number, forward: number, down: number, press: number]
const SCENES: readonly (readonly [name: string, scenes: readonly Scene[]])[] = [
  ['flies onto it', [[0.03, 0.04, 0, 1, 6.7], [0.05, 0.066, -2, 4, 3.1], [0.063, 0.026, -4, 2, 4.9]]], // prettier-ignore
  ['hits its round end while it swings', [[0.022, 0.059, 2, 1, 5.8], [0.03, 0.055, 1.5, 1.5, 4.8]]], // prettier-ignore
  ['lies on it', [[0.025, 1e-6, 0, 0, 0.3], [0.04, 1e-6, 0, 0, 1.7], [0.055, 1e-6, 0, 0, 2.9], [0.065, 1e-6, 0, 0, 3.8]]], // prettier-ignore
  ['rolls along it', [[0.015, 1e-6, 0.6, 0, 0.5], [0.03, 1e-6, 1, 0, 4.3], [0.03, 1e-6, 0.4, 0, 9.8], [0.06, 1e-6, -0.8, 0, 6.1]]], // prettier-ignore
]

/** Place, speed, and spin of the ball at the start. Only a ball that touches the flipper rolls. */
function startOf([along, gap, forward, down]: Scene) {
  const [cos, sin, above] = [Math.cos(FLIPPER.rest), Math.sin(FLIPPER.rest), FLIPPER.half + BALL + gap]
  const [x, y, spin] = [along * cos - above * sin, along * sin + above * cos, down > 0 ? 0 : -forward / BALL]
  return { x, y, vx: forward * cos + down * sin, vy: forward * sin - down * cos, spin }
}

/** What the test compares: m/s, and radians. */
const shotOf = (vx: number, vy: number) => ({ speed: Math.hypot(vx, vy), direction: Math.atan2(vy, vx) })
type Shot = ReturnType<typeof shotOf>

/** The shot of the engine, only through its public interface. Nothing pulls, and the ball stays at half of the height of the flipper. */
function played(scene: Scene, { length, half, rest, end, tipSpeed, tipWeight, bounce, grip } = FLIPPER): Shot {
  const world = createWorld()
  world.gravity = [0, 0, 0]
  const shape = { is: 'wall', path: [[0, 0], [length * 1000, 0]], thick: half * 2000, top: BALL * 2000 } as const // prettier-ignore
  const stops = [rest / DEGREE, end / DEGREE] as const
  const motion = { is: 'hinge', at: [0, 0, 0], stops, tipSpeed: { up: tipSpeed }, tipWeight } as const
  world.put({ id: 'flipper', shapes: [shape], motion, bounce, grip })
  const { x, y, vx, vy, spin } = startOf(scene)
  const id = world.add({ at: [x * 1000, y * 1000, BALL * 1000], velocity: [vx, vy, 0], spin: [0, 0, spin / DEGREE] })
  world.power('flipper', true, scene[4] / 1000)
  for (let step = 0; step < STEPS; step++) world.step()
  const ball = world.ball(id)!
  return shotOf(ball.vx, ball.vy)
}

/** The shot of the second solver: very short pieces of time, each with at most one push between the ball and the flipper. */
function reckoned(scene: Scene, piece = PIECE): Shot {
  const { length, half, rest, end, tipSpeed, tipWeight, bounce, grip } = FLIPPER
  const reach = length + half
  // Its weight counts as if all of it were at its far end. Its coil pushes evenly, and its work on the whole way is the energy at the stop.
  const inertia = tipWeight * reach ** 2
  const speedUp = (tipSpeed / reach) ** 2 / (2 * (end - rest))
  let { x, y, vx, vy, spin } = startOf(scene)
  let [angle, turning] = [rest, 0]
  for (let time = 0; time < STEPS / STEPS_PER_SECOND; time += piece) {
    if (time >= scene[4] / 1000 && angle < end) turning += speedUp * piece
    x += vx * piece
    y += vy * piece
    angle += turning * piece
    if (angle >= end) [angle, turning] = [end, 0]

    // From the nearest point of its middle line to the ball. (nx, ny) is this direction, with length 1.
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const along = Math.min(length, Math.max(0, x * cos + y * sin))
    const [dx, dy] = [x - along * cos, y - along * sin]
    const distance = Math.hypot(dx, dy)
    if (distance > half + BALL) continue
    const [nx, ny] = [dx / distance, dy / distance]
    // So fast the touched point (px, py) goes toward the ball, and along the surface, for each radian per second of the flipper.
    const [px, py] = [along * cos + half * nx, along * sin + half * ny]
    const [leverAway, leverAlong] = [px * ny - py * nx, -py * ny - px * nx]
    const away = vx * nx + vy * ny - turning * leverAway
    if (away >= 0) continue
    const slides = vx * ny - vy * nx + spin * BALL - turning * leverAlong

    // Speed that a push of 1 gives, away and along. A solid sphere has the inertia 2/5 x radius², so a push along moves its surface by 1 + 2.5.
    const easyAway = 1 + leverAway ** 2 / inertia
    const easyBoth = (leverAway * leverAlong) / inertia
    const easyAlong = 3.5 + leverAlong ** 2 / inertia
    const wanted = -away * (1 + (-away > REST_SPEED ? bounce : 0))
    // Two equations: the bounce, and no more sliding. If friction would need more than `grip` x push (Coulomb), it gives that, and the ball slides on.
    const both = easyAway * easyAlong - easyBoth ** 2
    let push = (wanted * easyAlong + slides * easyBoth) / both
    let rub = -(slides * easyAway + wanted * easyBoth) / both
    if (Math.abs(rub) > grip * push) {
      const share = Math.sign(rub) * grip
      push = wanted / (easyAway + share * easyBoth)
      rub = share * push
    }
    vx += push * nx + rub * ny
    vy += push * ny - rub * nx
    spin += (2.5 * rub) / BALL
    turning -= (push * leverAway + rub * leverAlong) / inertia
  }
  return shotOf(vx, vy)
}

/** The larger one of both differences, as a share: of the speed, and to a side. */
const apart = (a: Shot, b: Shot): number => Math.max(Math.abs(a.speed / b.speed - 1), Math.abs(a.direction - b.direction))
const words = ({ speed, direction }: Shot): string => `${speed.toFixed(4)} m/s at ${(direction / DEGREE).toFixed(2)} degrees`

for (const [name, scenes] of SCENES)
  test(`a ball that ${name} leaves a flipper as the second solver says`, () => {
    for (const scene of scenes) {
      const [own, right] = [played(scene), reckoned(scene)]
      assert.ok(apart(reckoned(scene, PIECE / 2), right) < TOLERANCE / 10, `${scene}: the second solver needs shorter pieces`)
      assert.ok(apart(own, right) < TOLERANCE, `${scene}: ${words(own)}, not ${words(right)}`)
    }
  })

test('the moment of a hit inside of a motor tick does not count', () => {
  // The motor of the engine works 16 times in each step, and the true speed of a flipper lies between two of its speeds.
  const tick = 1000 / STEPS_PER_SECOND / 16
  for (const [along, gap, forward, down, press] of SCENES[1]![1])
    for (let k = 0; k < 8; k++) {
      const scene: Scene = [along, gap, forward, down, press + (k * tick) / 8]
      const [own, right] = [played(scene), reckoned(scene)]
      assert.ok(apart(own, right) < TOLERANCE / 5, `${scene}: ${words(own)}, not ${words(right)}`)
    }
})

test('a flipper that is a little wrong is found', () => {
  const all = SCENES.flatMap(([, scenes]) => scenes)
  for (const wrong of [{ tipSpeed: FLIPPER.tipSpeed * 1.01 }, { bounce: FLIPPER.bounce + 0.03 }, { grip: 0.3 }]) {
    const isFound = all.some((scene) => apart(played(scene, { ...FLIPPER, ...wrong }), reckoned(scene)) > TOLERANCE)
    assert.ok(isFound, JSON.stringify(wrong))
  }
})
