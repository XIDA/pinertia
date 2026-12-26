// A small room full of balls, strong flippers, presses, and crates, whose solids often let a ball pass. So jams, piles, and passages meet each other
// all the time.
import { createWorld, type Solid, type World, type WorldOptions, type XYZ } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, floor, isPut, R, solid, SLOPE, state, wall } from './support.ts'

const STEPS = 120

export interface HardCrowd {
  /** A test may put another one here, with the same solids. */
  world: World
  readonly solids: readonly Solid[]
  /** The next step. */
  step(): void
}

/** One of them. With `everything`, there are more balls, and also solids that turn, slide, hang, and are carried around between them. */
export function hardCrowdOf(seed: number, options: WorldOptions = {}, everything = false): HardCrowd {
  const d = dice(seed)
  const world = createWorld({ maxBalls: 60, ...options })
  world.gravity = SLOPE
  // Its answers depend only on the order of the questions, so two worlds hear the same.
  const answers = dice(seed + 1_000_000)
  const decide: Solid['decide'] = () => (answers.next() < 0.4 ? 'pass' : 'bounce')
  const sometimes = (): Partial<Solid> => (d.next() < 0.7 ? { decide } : {})
  world.put(floor())
  world.put(solid('room', wall([...box(-110, -110, 110, 110), [-110, -110]], 5, 0, 200)))
  world.put(flipper('left', -80, -60, 1, { tipSpeed: { up: 12 }, tipMass: 2 }))
  world.put({ ...flipper('right', 80, -60, -1, { tipSpeed: { up: 12 }, tipMass: 2 }), ...sometimes() })
  const add = (it: Solid): boolean => isPut(world, it)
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
  const extra = everything ? moreThatMoves(d).filter(add) : []
  const most = everything ? d.pick([9, 14, 30, 55]) : 9
  for (let i = 0; i < (everything ? 3000 : 200) && world.balls.length < most; i++) {
    const at = [d.between(-100, 100), d.between(-100, 100), d.pick([R + 0.01, 60])] as const
    if (world.isFree(at, R)) world.add(state(at, [d.between(-6, 6), d.between(-6, 6), 0]))
  }
  let step = 0
  return {
    world,
    solids: world.solids as readonly Solid[],
    step() {
      const { world } = this
      if (step % 10 === 0) for (const side of ['left', 'right']) world.power(side, d.next() < 0.5)
      if (hasPress) world.aim('press', Math.max(-150, Math.min(0, world.moved('press') + (step % 80 < 40 ? -8 : 8))))
      for (const { id, motion } of extra) {
        const by = d.between(-4, 4)
        if (motion!.is === 'carried') {
          const { at, angle } = world.where(id)
          world.carry(id, { at: [at[0] + by, at[1] + d.between(-4, 4)], angle: angle + by })
        } else if (motion!.is !== 'hinge') world.aim(id, Math.max(-60, Math.min(60, world.moved(id) + by)))
      }
      world.step()
      step++
    },
  }
}

function moreThatMoves(d: ReturnType<typeof dice>): Solid[] {
  const kinds: [string, (at: XYZ) => Solid['motion']][] = [
    ['turns', (at) => ({ is: 'turn', at })],
    ['slides', () => ({ is: 'slide', along: d.pick<XYZ>([[1, 0, 0], [0, 0, 1]]) })], // prettier-ignore
    ['carried', (at) => ({ is: 'carried', at })],
    ['hangs', (at) => ({ is: 'hinge', at: [at[0], at[1], 45], axis: [1, 0, 0], hang: 0.6, tipMass: 0.1, tipBrake: 0.05 })],
    ['falls', (at) => ({ is: 'hinge', at, stops: [-40, 40], tipMass: 0.2 })],
  ]
  return kinds.map(([id, motion]) => {
    const [x, y] = [d.between(-80, 80), d.between(-80, 80)]
    return solid(id, wall([[x, y], [x + d.between(8, 30), y]], 2), { motion: motion([x, y, 0])! }) // prettier-ignore
  })
}

/** Plays one of them. `look` sees the world before its first step. */
export function hardCrowd(seed: number, look: (world: World) => void): World {
  const game = hardCrowdOf(seed)
  look(game.world)
  for (let step = 0; step < STEPS; step++) game.step()
  return game.world
}
