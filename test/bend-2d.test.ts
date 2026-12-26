// In 2D, a ball that goes along a curved wall touches nothing else: there is no floor below it. So the wall is one long touch, and the game hears no hit.
// The same goes for a bent channel that is hardly wider than the ball, and for two balls that touch while they roll along the bend.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, type NewBall2D, type Solid2D, type World2D } from '../src/index.ts'
import { R } from './support.ts'

const [THICK, STEPS] = [10, 400]
type Bend = { readonly radius: number; readonly speed: number; readonly grip: number; readonly rolls: boolean }
const BENDS: Bend[] = [60, 120, 300, 900].flatMap((radius) =>
  [0.3, 1.5, 3, 8].flatMap((speed) =>
    [0, 0.2, 1].flatMap((grip) => [true, false].map((rolls) => ({ radius, speed, grip, rolls }))),
  ),
)
/** A `kick` makes each false hit loud. */
const ring = ({ radius, grip }: Bend): Solid2D =>
  ({ id: 'bend', shapes: [{ is: 'arc', at: [0, 0], radius, start: 0, sweep: 360, thick: THICK }], bounce: 0.5, grip, kick: 2 }) // prettier-ignore
/** From the lowest point on, to the right. */
const ballOn = ({ radius, speed, rolls }: Bend): NewBall2D => ({
  at: [0, R + THICK / 2 - radius],
  velocity: [speed, 0],
  spin: rolls ? (-speed / R) * 1000 * (180 / Math.PI) : 0,
})

const LOOKS: readonly [name: string, gravity: readonly [number, number]][] = [['from above', [0, 0]], ['from the side', [0, -9.81]]] // prettier-ignore
/** From the side, a ball falls off a high bend if it comes with less than for the whole loop. Then it has real hits. */
function staysOn({ radius, speed }: Bend, gravity: readonly [number, number]): 'swings' | 'loops' | 'falls' {
  if (gravity[1] === 0) return 'loops'
  const high = ((speed ** 2 / 2 / 9.81) * 1000) / (radius - THICK / 2 - R)
  // A ball that slides first loses up to half of its energy.
  return high < 0.9 ? 'swings' : high > 5.5 ? 'loops' : 'falls'
}

function isSilent(world: World2D, bend: Bend, ball: NewBall2D, what: string): void {
  world.put(ring(bend))
  const id = world.add(ball)
  const far = Math.abs(ball.at[1])
  for (let step = 0; step < STEPS; step++) {
    world.step()
    const told = `${what}, ${JSON.stringify(bend)}, step ${step}`
    assert.deepEqual(world.hits, [], told)
    const { x, y } = world.ball(id)!
    // It follows the bend in short straight pieces: at 8 m/s, it is up to 0.4 mm away between two of them.
    assert.ok(Math.abs(Math.hypot(x, y) - far) < 0.5, `${told}: it is not at the wall any more`)
  }
}

test('seen from above, a ball rolls or slides along a bend without a hit', () => {
  for (const bend of BENDS) {
    isSilent(createWorld({ is2D: true }), bend, ballOn(bend), 'free')
    const inAir = createWorld({ is2D: true })
    inAir.drag = 0.6
    isSilent(inAir, bend, ballOn(bend), 'with drag')
    // The ground that nobody sees brakes the ball, and it changes nothing at the wall.
    const onGround = createWorld({ is2D: true })
    onGround.force = ({ vx, vy }) => {
      const speed = Math.hypot(vx, vy)
      return speed > 0.02 ? [(-0.4 * vx) / speed, (-0.4 * vy) / speed] : null
    }
    isSilent(onGround, bend, ballOn(bend), 'on a ground that brakes')
  }
})

test('seen from the side, a ball swings in a bowl and goes around a loop without a hit', () => {
  let [swings, loops] = [0, 0]
  for (const bend of BENDS) {
    const what = staysOn(bend, [0, -9.81])
    if (what === 'falls') continue
    if (what === 'swings') swings++
    else loops++
    isSilent(createWorld({ gravity: [0, -9.81] }), bend, ballOn(bend), 'from the side')
  }
  assert.ok(swings >= 20 && loops >= 20, `${swings} swings and ${loops} loops`)
})

for (const [name, gravity] of LOOKS) {
  test(`${name}, a ball in a bent channel that is hardly wider hits nothing`, () => {
    let games = 0
    for (const bend of BENDS.filter((one) => one.speed > 1 && staysOn(one, gravity) !== 'falls'))
      for (const room of [0.01, 0.1, 0.5]) {
        const world = createWorld({ gravity })
        const inner = bend.radius - THICK - 2 * R - room
        const wall = ring(bend)
        world.put({
          ...wall,
          id: 'inner',
          shapes: [{ is: 'arc', at: [0, 0], radius: inner, start: 0, sweep: 360, thick: THICK }],
        })
        isSilent(world, bend, ballOn(bend), `${name}, ${room} mm of room`)
        games++
      }
    assert.ok(games > 80, `${games} games`)
  })

  test(`${name}, two balls that touch while they roll along a bend hit nothing`, () => {
    let games = 0
    for (const bend of BENDS) {
      if (staysOn(bend, gravity) === 'falls') continue
      const world = createWorld({ gravity })
      world.put(ring(bend))
      const { at, velocity, spin } = ballOn(bend)
      const turn = 2 * Math.asin((R + 0.0005) / -at[1])
      for (const angle of [0, turn]) {
        const [x, y] = [Math.sin(angle), -Math.cos(angle)]
        world.add({ at: [-at[1] * x, -at[1] * y], velocity: [-velocity![0] * y, velocity![0] * x], spin: spin! })
      }
      games++
      // Rounding adds up: after twelve rounds and more of a loop of 60 mm, the two can tap each other.
      const rounds = (10 * 2 * Math.PI * -at[1]) / ((bend.speed * 1000) / 240)
      for (let step = 0; step < Math.min(STEPS, rounds); step++) {
        world.step()
        assert.deepEqual(world.events, [], `${name}, ${JSON.stringify(bend)}, step ${step}`)
      }
    }
    assert.ok(games > 40, `${games} games`)
  })
}

test('a ball that rolls through a bent channel keeps its speed, because it only presses on the outer wall', () => {
  for (const [radius, speed] of [
    [60, 8],
    [60, 1.5],
    [120, 8],
    [300, 8],
  ] as const)
    // prettier-ignore
    for (const room of [0.01, 0.05, 0.3])
      for (const grip of [0.2, 1]) {
        const world = createWorld({ is2D: true })
        const both = [radius, radius - THICK - 2 * R - room]
        world.put({ id: 'channel', shapes: both.map((one) => ({ is: 'arc', at: [0, 0], radius: one, start: 0, sweep: 360, thick: THICK })), bounce: 0.3, grip }) // prettier-ignore
        const id = world.add(ballOn({ radius, speed, grip, rolls: true }))
        // Half a circle.
        for (let way = 0; way < Math.PI * radius; way += (speed * 1000) / 240) world.step()
        const { vx, vy } = world.ball(id)!
        const left = Math.hypot(vx, vy) / speed
        assert.ok(left > (room > 0.01 ? 0.995 : grip < 1 ? 0.9 : 0.7), `${radius} mm, ${speed} m/s, ${room} mm of room, grip ${grip}: ${left}`)
      }
})
