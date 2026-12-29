// Jams that went better with version 0.18.0 than now. Of thousands of random ones, these got worst while the others got better. Each is a known limit: its gate
// stops or creeps, and nothing worse may come of it. If one goes better one day, raise its number. The guide says how to avoid them. known-jams.json holds the
// others that go less far now.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { createWorld, type Solid2D, type XY } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { floor, open, R, solid, state, wall as wallOf } from './support.ts'

interface Jam {
  /** So far the gate leans over the balls, and so steep it comes down on them, in degrees. */
  readonly lean: number
  readonly down?: number
  readonly balls: number
  readonly grip: number
  readonly ballGrip?: number
  /** Of the solids, and of the balls if it is 0. */
  readonly bounce?: number
  readonly ballBounce?: number
  /** In m/s². `side` pulls the balls back to the gate. */
  readonly gravity?: number
  readonly side?: number
  /** The gate turns around a point far away in place of sliding. */
  readonly turns?: true
  /** Millimeters in each step, while the post stands there and after it. */
  readonly press: number
  readonly pace: number
  readonly post: number
  /** The share of its full way that it goes at least in the 400 steps after the post is gone, and what it was with 0.18.0. */
  readonly goes: number
  readonly before: number
}

// prettier-ignore
const JAMS: readonly Jam[] = [
  // These went on, and stop now.
  { lean: 68, down: 10, balls: 4, grip: 0.5, press: 0.5, pace: 1, post: 36, bounce: 0, goes: 0.018, before: 0.048 },
  { lean: 10, down: 50, balls: 3, grip: 0.95, side: -5, press: 0.5, pace: 1, post: 35.4, goes: 0.015, before: 0.034 },
  // Here a millionth of a millimeter decides, now as before.
  { lean: 85, balls: 6, grip: 0.95, gravity: 2, press: 0.5, pace: 0.05, post: 35.4, goes: 0, before: 0.033 },
  { lean: 85, balls: 3, grip: 1, ballGrip: 0.5, gravity: 2, press: 0.2, pace: 0.05, post: 35.8, bounce: 0, goes: 0, before: 0.031 },
  { lean: 81.68163456209004, balls: 3, grip: 0.5, ballGrip: 0.5, gravity: 2, press: 0.1, pace: 0.3, post: 35.4, goes: 0, before: 0.465 },
  { lean: 85.0620459637139, balls: 6, grip: 0.2, gravity: 9.81, press: 0.3, pace: 0.05, post: 35.4, bounce: 0, goes: 0, before: 0.104 },
  // This one meets no post at all.
  { lean: 65, balls: 2, grip: 1, bounce: 0.3, ballBounce: 0, gravity: 1.11, press: 0, pace: 1, post: 2000, goes: 0.4, before: 0.988 },
  // These creep.
  { lean: 55, down: 20, balls: 2, grip: 0.99, gravity: 1, side: -5, press: 1, pace: 0.3, post: 35.8, goes: 0.03, before: 0.986 },
  { lean: 52, down: 10, balls: 2, grip: 0.85, gravity: 1, side: -1, press: 0.5, pace: 0.05, post: 36, goes: 0.06, before: 0.984 },
  { lean: 30, down: 10, balls: 2, grip: 0.95, gravity: 0.1, side: -1, press: 0.2, pace: 0.1, post: 35.8, goes: 0.07, before: 0.991 },
  { lean: 48, down: 10, balls: 4, grip: 0.95, gravity: 2, side: -5, press: 1, pace: 0.2, post: 36, goes: 0.04, before: 0.934 },
  { lean: 55, down: 10, balls: 4, grip: 0.95, gravity: 0.25, press: 0.2, pace: 0.05, post: 36, goes: 0.17, before: 0.866 },
  { lean: 48, balls: 2, grip: 0.85, gravity: 5, press: 1, pace: 1, post: 36, goes: 0.02, before: 0.691 },
  { lean: 40, balls: 3, grip: 0.75, ballBounce: 0.4, gravity: 0.5, turns: true, press: 1, pace: 0.1, post: 35.8, goes: 0.08, before: 0.446 },
]

/** The share of its way that the gate goes. `isJudged`: the judge looks into each step. */
function goes(jam: Jam, isJudged: boolean): number {
  const {
    lean,
    down = 0,
    balls,
    grip,
    ballGrip = 1,
    bounce = 0.4,
    gravity = 0,
    side = 0,
    press,
    pace,
    post,
    turns,
    ballBounce,
  } = jam
  const radians = Math.PI / 180
  const [sin, cos] = [Math.sin(lean * radians), Math.cos(lean * radians)]
  const face = (way: number): XY => [17.5 * (1 - cos) + way * sin, 17.5 * sin + way * cos]
  const wall = (id: string, path: XY[], more: Partial<Solid2D> = {}): Solid2D => ({
    id,
    shapes: [{ is: 'wall', thick: 8, path }],
    grip,
    bounce,
    ...more,
  })
  const world = createWorld({ gravity: [side, -gravity] })
  const along: XY = [Math.cos(down * radians), -Math.sin(down * radians)]
  const motion: Solid2D['motion'] = turns ? { is: 'turn', at: [240, 300] } : { is: 'slide', along }
  world.put(wall('gate', [face(-150), face(250)], { motion }))
  world.put(wall('rail', [[-100, -17.5], [1600, -17.5]])) // prettier-ignore
  const x = post + (balls - 1) * 27.02
  world.put(wall('post', [[x, -10], [x, 40]], { grip: 0.2 })) // prettier-ignore
  world.ballGrip = ballGrip
  if (bounce === 0) world.ballBounce = 0
  if (ballBounce !== undefined) world.ballBounce = ballBounce
  for (let i = 0; i < balls; i++) world.add({ at: [17.65 + 27.02 * i, 0.01] })
  const watch = isJudged && new Watch(world)
  // In degrees, if it turns.
  const each = turns ? 0.19 : 1
  const go = (by: number): void => {
    world.aim('gate', world.moved('gate') + by * each)
    if (watch) assert.equal(watch.step(), undefined)
    else world.step()
  }
  for (let i = 0; i < 24; i++) go(press)
  world.remove('post')
  const from = world.moved('gate')
  for (let i = 0; i < 400; i++) go(pace)
  assert.equal(world.balls.length, balls)
  return (world.moved('gate') - from) / (400 * pace * each)
}

test('a fast gate that runs into eight balls lets one of them wait for the rest of one step, and not more', () => {
  // The worst kind of 15,000 random ones: 1.9 m/s, no grip, and balls that bounce. With 0.18.0, none has to wait here.
  const [sin, cos] = [Math.sin(Math.PI / 3), Math.cos(Math.PI / 3)]
  const face = (way: number): XY => [17.5 * (1 - cos) + way * sin, 17.5 * sin + way * cos]
  const world = createWorld({ gravity: [0, 0] })
  const put = (id: string, path: XY[], motion?: Solid2D['motion']): void =>
    world.put({ id, shapes: [{ is: 'wall', thick: 8, path }], grip: 0, bounce: 0.8, ...(motion && { motion }) })
  // The last digits decide.
  const post = 17.65 + 27.02 * 7 + 17.5 + 0.1
  put('gate', [face(-60), face(200)], { is: 'turn', at: [240, 300] })
  put('rail', [[-300, -17.5], [1500, -17.5]]) // prettier-ignore
  put('post', [[post, -10], [post, 60]]) // prettier-ignore
  for (let i = 0; i < 8; i++) world.add({ at: [17.65 + 27.02 * i, 0.01] })
  const watch = new Watch(world)
  let strained = 0
  for (let i = 0; i < 40; i++) {
    world.aim('gate', world.moved('gate') + 8 * 0.19)
    assert.equal(watch.step(), undefined)
    if (world.strained) strained++
  }
  assert.ok(strained <= 1, `in ${strained} steps`)
  assert.equal(world.balls.length, 8)
})

for (const jam of JAMS)
  test(`a gate with grip ${jam.grip} that leans ${jam.lean.toFixed(0)} degrees over ${jam.balls} balls does nothing worse than to stop`, () => {
    const share = goes(jam, true)
    assert.ok(share >= jam.goes, `it goes ${share} of its way, and ${jam.before} with 0.18.0`)
  })

test('each of the other jams that go less far than with 0.18.0 goes as far as it did', () => {
  const jams = JSON.parse(readFileSync(join(import.meta.dirname, 'known-jams.json'), 'utf8')) as Jam[]
  const less = jams.map((jam) => ({ ...jam, now: goes(jam, false) })).filter((jam) => jam.now < jam.goes)
  assert.deepEqual(less, [])
})

// Some on a table in 3D, whose gate slides, or turns around a point far away. `goes` and `before` as above.
for (const { lean, grip, balls, pace, slope, goes, before, slides, isTurned, isBack } of [
  {
    lean: 0.11101241547269781,
    grip: 0.99,
    balls: 4,
    pace: 0.044697739109396936,
    slope: 0.9044707615859806,
    goes: 0.24,
    before: 1,
    isTurned: false,
  },
  {
    lean: 1.4518345547773686,
    grip: 0.8,
    balls: 1,
    pace: 0.41591040810570123,
    slope: 0.9653652552980929,
    goes: 0.002,
    before: 0.704,
    isTurned: true,
  },
  {
    lean: 0.9836227450418492,
    grip: 0.9,
    balls: 2,
    pace: 0.3848856629058719,
    slope: 0.5937683508731424,
    goes: 0.12,
    before: 0.681,
    isTurned: true,
  },
  {
    lean: 0.7790396294647016,
    grip: 0.99,
    balls: 2,
    pace: 0.4131659816205502,
    slope: 0.07267922833561896,
    goes: 0.54,
    before: 0.888,
    slides: true,
    isTurned: true,
  },
  {
    lean: 1.2114391963298918,
    grip: 0.9,
    balls: 3,
    pace: 0.17591565942391754,
    slope: 0.6284436604008078,
    goes: 0.32,
    before: 0.541,
    isTurned: false,
    isBack: true,
  },
])
  test(`a gate that ${slides ? 'slides' : 'turns'} on a table, with grip ${grip}, does nothing worse over ${balls} balls than to stop`, () => {
    const face = (way: number): [number, number] => [
      17.5 * (1 - Math.cos(lean)) + way * Math.sin(lean),
      -7.5 + 17.5 * Math.sin(lean) + way * Math.cos(lean),
    ]
    const x = 9 + 27 * balls
    const solids = [
      { ...floor(), grip },
      solid('gate', wallOf([face(-40), face(75)], 4), {
        grip,
        motion: slides ? { is: 'slide', along: [1, 0, 0] } : { is: 'turn', at: [0, 300, 0] },
      }),
      solid(
        'rail',
        wallOf(
          [
            [-100, -25],
            [600, -25],
          ],
          4,
        ),
        { grip },
      ),
      solid(
        'post',
        wallOf(
          [
            [x, -8],
            [x, 40],
          ],
          4,
        ),
      ),
    ]
    const world = open(isTurned ? solids.reverse() : solids, [0, -9.81 * Math.sin(slope), -9.81 * Math.cos(slope)], 4)
    world.ballGrip = 1
    const places = Array.from({ length: balls }, (_, i) => 17.65 + 27.02 * i)
    for (const x of isBack ? places.toReversed() : places) world.add(state([x, -7.49, R]))
    const each = slides ? pace : pace / 5
    const watch = new Watch(world)
    const go = (steps: number): number => {
      const from = world.moved('gate')
      for (let i = 0; i < steps; i++) {
        world.aim('gate', world.moved('gate') + each)
        assert.equal(watch.step(), undefined)
      }
      return (world.moved('gate') - from) / steps / each
    }
    go(24)
    world.remove('post')
    const share = go(400)
    assert.ok(share >= goes, `it goes ${share} of its way, and ${before} with 0.18.0`)
    assert.equal(world.balls.length, balls)
  })
