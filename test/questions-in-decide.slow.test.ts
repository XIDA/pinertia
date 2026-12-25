// What a game asks inside of `decide` changes no bit of the game: each question of the interface, at each hit, in rooms with everything that
// can decide. The solver keeps the place of a hit in shared objects, and a question, or a step of another table, writes there, too.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { World, Ball, Solid, XYZ } from '../src/index.ts'
import { box, LEVEL, MANY, pushed, randomOutline, round } from './pushed-shapes.ts'
import { ballOf, dice, flipper, floor, open, R, solid, state, wall } from './support.ts'

type Ask = (physics: World, ball: Ball) => unknown

test('a question about the way ahead does not change the bounce of a pushed solid', () => {
  const play = (asks: boolean): readonly number[] => {
    const decide = (_hit: unknown, { x, y, z, radius, id }: Ball): 'bounce' => {
      // The way leads to the other crate, so the search looks at a second pair of shapes.
      if (asks) physics.ahead([x, y, z], [300, 200, 0], radius, id)
      return 'bounce'
    }
    const physics: World = open(
      [
        floor(-1000, -1000, 1000, 1000),
        pushed('crate', [0, 0], box(-20, -20, 20, 20), { more: { decide } }),
        pushed('other', [150, 100], box(-20, -20, 20, 20)),
      ],
      LEVEL,
      1,
    )
    physics.add(state([-60, 5, R], [3, 0, 0]))
    for (let i = 0; i < 30; i++) physics.step()
    const { vx, vy } = ballOf(physics)
    return [vx, vy, ...physics.where('crate').velocity]
  }
  assert.deepEqual(play(true), play(false))
})

const ROOM = box(-200, -200, 200, 200)
const CRATES = ['c0', 'c1', 'c2']

/** Everything here asks the game at each hit: a floor, walls, a hole, a bat, a carried star, a slide, and crates. */
function room(seed: number, ask: Ask): World {
  const d = dice(seed)
  let asked = 0
  const decide: Solid['decide'] = (_hit, ball) => {
    ask(physics, ball)
    return asked++ % 7 === 6 ? 2 : 'bounce'
  }
  const deciding = (one: Solid): Solid => ({ ...one, decide })
  const star = round(5, 30)
  const physics: World = open(
    [
      solid('floor', { is: 'floor', z: 0, outline: box(-300, -300, 300, 300) }, { brake: 0.01 }),
      deciding(solid('room', wall([...ROOM, ROOM[0]!], 5, 0, 60), { bounce: 0.8 })),
      deciding(solid('ramp', { is: 'floor', z: 6, outline: box(100, 100, 180, 180) })),
      deciding(solid('cup', { is: 'arc', at: [-150, 150], radius: 15, start: 0, sweep: 360, thick: 6, bottom: 0, top: 20 })),
      deciding(flipper('bat', -40, -150, 1)),
      deciding(solid('star', wall([...star, star[0]!], 4), { motion: { is: 'carried', at: [0, 0, 0] } })),
      deciding(solid('gate', wall([[-60, -100], [60, -100]], 6), { motion: { is: 'slide', along: [0, 1, 0] } })), // prettier-ignore
    ],
    d.pick([LEVEL, [0, -1.11, -9.74] as XYZ]),
    8,
  )
  for (const id of CRATES) {
    const { corners, r } = randomOutline(d)
    const at = [d.between(-140, 140), d.between(-140, 140)] as const
    const crate = pushed(id, at, corners, { r, mass: d.pick([0.2, 1, 10]), more: { decide, grip: 0.4 } })
    tryTo(() => physics.put(crate))
  }
  // One lies on the whole rim of the cup at once, where the solver keeps more of the hit.
  physics.add(state([-150, 150, 26.2]))
  for (let i = 0; i < 6; i++) {
    const at: XYZ = [d.between(-180, 180), d.between(-180, 180), R]
    tryTo(() => physics.add(state(at, [d.between(-6, 6), d.between(-6, 6), 0], [d.between(-3000, 3000), 0, 0])))
  }
  return physics
}

/** Something can stand there already. */
function tryTo(call: () => unknown): void {
  try {
    call()
  } catch (error) {
    if (!/starts inside of|is there/.test((error as Error).message)) throw error
  }
}

function drive(physics: World, step: number): void {
  physics.power('bat', step % 40 < 15)
  // From where they are, because they wait for a ball in their way.
  const forth = Math.sin(step / 20)
  physics.aim('gate', physics.moved('gate') + 2 * forth)
  const { at: [x, y], angle } = physics.where('star') // prettier-ignore
  physics.carry('star', { at: [x + 2 * forth, y + forth], angle: angle + 1 })
}

/** Another table of the same game, for example one that plays the shot in advance. */
const twin = room(77, () => {})
let twinSteps = 0

const questions: Record<string, Ask> = {
  ahead: (physics, { x, y, z, vx, vy, radius, id }) => {
    physics.ahead([x, y, z], [120, 80, 0], radius, id)
    physics.ahead([x, y, z], [vx * -40, vy * -40, 5], radius, id)
  },
  isFree: (physics, { x, y, z, radius, id }) => physics.isFree([x + 5, y, z], radius, id),
  room: (physics, { x, y, z }) => physics.room([x + 30, y, z], 5),
  fit: (physics, { x, y, z, radius }) => physics.fit([x, y + 3, z], radius + 2, radius),
  touching: (physics) => physics.balls.map(({ id }) => physics.touching(id)),
  where: (physics) => [physics.where('star'), physics.moved('bat'), physics.blocked('gate')],
  'a step of another table': () => {
    drive(twin, twinSteps++)
    twin.step()
  },
}

for (const [name, ask] of Object.entries(questions)) {
  test(`asked at each hit, it changes no bit: ${name}`, () => {
    let count = 0
    for (let seed = 0; seed < 40 * MANY; seed++) {
      const asks = room(seed, (physics, ball) => (count++, ask(physics, ball)))
      const plain = room(seed, () => {})
      const see = (physics: World): string =>
        JSON.stringify([physics.balls, physics.hits, physics.pushedHits, physics.where('star'), physics.moved('bat')])
      for (let step = 0; step < 150; step++) {
        for (const physics of [asks, plain]) {
          drive(physics, step)
          physics.step()
        }
        assert.ok(see(asks) === see(plain), `seed ${seed}, step ${step}: another game`)
      }
    }
    assert.ok(count > 900, `the game was asked only ${count} times`)
  })
}
