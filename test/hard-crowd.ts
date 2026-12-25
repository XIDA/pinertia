// A small room full of balls, strong flippers, presses, and crates, whose solids often let a ball pass. So jams, piles, and passages meet each other
// all the time.
import { createWorld, type Solid, type World } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, floor, isPut, R, solid, SLOPE, state, wall } from './support.ts'

const STEPS = 120

/** Plays one of them. `look` sees the world before its first step. */
export function hardCrowd(seed: number, look: (world: World) => void): World {
  const d = dice(seed)
  const world = createWorld({ maxBalls: 40 })
  look(world)
  world.gravity = SLOPE
  // Its answers depend only on the order of the questions, so two worlds hear the same.
  const answers = dice(seed + 1_000_000)
  const decide: Solid['decide'] = () => (answers.next() < 0.4 ? 'pass' : 'bounce')
  const sometimes = (): Partial<Solid> => (d.next() < 0.7 ? { decide } : {})
  world.put(floor())
  world.put(solid('room', wall([...box(-110, -110, 110, 110), [-110, -110]], 5, 0, 200)))
  world.put(flipper('left', -80, -60, 1, { tipSpeed: { up: 12 }, tipMass: 2 }))
  world.put({ ...flipper('right', 80, -60, -1, { tipSpeed: { up: 12 }, tipMass: 2 }), ...sometimes() })
  const add = (it: Solid): void => void isPut(world, it)
  for (let i = 0; i < 3; i++) {
    const [x, y] = [d.between(-70, 70), d.between(-20, 80)]
    add(
      pushed(`crate${i}`, [x, y], box(-14, -9, 14, 9), {
        mass: d.pick([0.3, 3]),
        within: box(-100, -100, 100, 100),
        more: sometimes(),
      }),
    )
    // Several thin walls with gaps that are hardly wider than a ball.
    const gate = [0, 1, 2].map((k) => wall([[x + k * d.between(28, 34), y], [x + k * 31, y + 40]], 1)) // prettier-ignore
    add(solid(`gate${i}`, gate, sometimes()))
  }
  const hasPress = isPut(world, solid('press', wall([[-60, 100], [60, 100]], 4), { motion: { is: 'slide', along: [0, 1, 0] }, ...sometimes() })) // prettier-ignore
  for (let i = 0; i < 200 && world.balls.length < 9; i++) {
    const at = [d.between(-100, 100), d.between(-100, 100), d.pick([R + 0.01, 60])] as const
    if (world.isFree(at, R)) world.add(state(at, [d.between(-6, 6), d.between(-6, 6), 0]))
  }
  for (let step = 0; step < STEPS; step++) {
    if (step % 10 === 0) for (const side of ['left', 'right']) world.power(side, d.next() < 0.5)
    if (hasPress) world.aim('press', Math.max(-150, Math.min(0, world.moved('press') + (step % 80 < 40 ? -8 : 8))))
    world.step()
  }
  return world
}
