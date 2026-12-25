// In 2D, a ball that goes along a curved wall touches nothing else: there is no floor below it. So the wall is one long touch, and the game hears no hit.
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
    const high = ((bend.speed ** 2 / 2 / 9.81) * 1000) / (bend.radius - THICK / 2 - R)
    // Between the two it falls off. A ball that slides first loses up to half of its energy.
    if (high > 0.9 && high < 5.5) continue
    if (high < 1) swings++
    else loops++
    isSilent(createWorld({ gravity: [0, -9.81] }), bend, ballOn(bend), 'from the side')
  }
  assert.ok(swings >= 20 && loops >= 20, `${swings} swings and ${loops} loops`)
})
