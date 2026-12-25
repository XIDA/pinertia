// The promise of a 2D world: the same table plays the same game as in 3D, where a game writes each height and each 0 by hand. To the last digit, on
// each layer, and with everything that a 2D world has.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, slope } from '../src/index.ts'
import type { Ball, Ball2D, Motion2D, Shape2D, Solid2D, World, World2D, XY } from '../src/index.ts'
import { box } from './pushed-shapes.ts'
import { ALL, playTwins, Twins } from './twin-worlds.ts'

const GAMES = process.env['LONG'] ? 1200 : 60

for (const other of [1, -1, 99, -99])
  test(`random games on the layers 0 and ${other} are the same in 2D as in 3D by hand`, () => {
    const met = new Map<string, number>()
    for (let i = 0; i < GAMES / 4; i++) playTwins(1000 * other + i, 240, other, met)
    if (process.env['LONG']) for (const what of ALL) assert.ok((met.get(what) ?? 0) >= 15, `'${what}' happened only ${met.get(what) ?? 0} times`)
  }) // prettier-ignore

const SHAPES: Record<string, readonly Shape2D[]> = {
  post: [{ is: 'wall', path: [[0, 0]], thick: 60 }],
  line: [{ is: 'wall', path: [[-60, 0], [0, 20], [60, 0]], thick: 10 }],
  taper: [{ is: 'wall', path: [[-60, 0], [60, 0]], thick: 30, thickEnd: 8 }],
  arc: [{ is: 'arc', at: [10, 0], radius: 50, start: 20, sweep: 230, thick: 6 }],
  ring: [{ is: 'arc', at: [0, 0], radius: 50, start: 0, sweep: 360, thick: 6 }],
  block: [{ is: 'block', corners: box(-50, -30, 50, 30), round: 3 }],
  dent: [{ is: 'block', corners: [[-60, -60], [60, -60], [60, 60], [30, 60], [30, 0], [-30, 0], [-30, 60], [-60, 60]], round: 2 }],
  'line and arc': [{ is: 'wall', path: [[-60, 0], [60, 0]], thick: 10 }, { is: 'arc', at: [0, 0], radius: 60, start: 0, sweep: 90, thick: 5 }],
} // prettier-ignore
const MOTIONS: Record<string, Motion2D | null> = {
  none: null,
  turn: { is: 'turn', at: [5, 0] },
  slide: { is: 'slide', along: [0.6, 0.8] },
  hinge: { is: 'hinge', at: [-60, 0], stops: [-30, 30], tipSpeed: { up: 5 } },
  spinner: { is: 'hinge', at: [0, 0], tipMass: 0.5 },
  carried: { is: 'carried', at: [0, 0] },
  pushed: { is: 'pushed', at: [0, 0], mass: 1, within: box(-300, -300, 300, 300) },
}

test('each shape with each motion is the same on six layers, or refused in both kinds of world', () => {
  let games = 0
  for (const [shape, shapes] of Object.entries(SHAPES))
    for (const [name, motion] of Object.entries(MOTIONS))
      for (const isSensor of [false, true]) {
        const own = isSensor ? { sensor: true } : { bounce: 0.7, grip: 0.4 }
        const it = { id: 'it', shapes, ...own, ...(motion && { motion }) } as unknown as Solid2D
        for (const layer of [0, 1, -1, 50, 99, -99]) {
          const twins = new Twins([0.3, -0.5])
          // By hand, a filled solid is a wall along its outline, and that could turn.
          if (shapes[0]!.is === 'block' && !isSensor && !['none', 'slide', 'pushed'].includes(name)) {
            assert.throws(() => twins.flat.put({ ...it, layer }), { code: 'bad-input' }, `${shape}, ${name}`)
            continue
          }
          const isTaken = twins.put({ ...it, layer })
          if (!isTaken) continue
          if (layer === 0) games++
          twins.put({ id: 'room', shapes: [{ is: 'wall', path: [...box(-280, -280, 280, 280), [-280, -280]], thick: 10 }], bounce: 0.9, grip: 0.4 }) // prettier-ignore
          for (let i = 0; i < 6; i++) {
            const at: XY = [Math.cos(i) * 180, Math.sin(i) * 180]
            twins.add({ at, layer, velocity: [-at[0] / 50 + 0.3, -at[1] / 50], spin: 400 * i })
          }
          for (let step = 0; step < 150; step++) {
            for (const world of [twins.flat, twins.hand]) {
              if (name === 'turn' || name === 'slide') world.aim('it', 20 * Math.sin(step / 20))
              if (name === 'hinge' && step % 25 === 0) world.power('it', step % 50 === 0)
              if (name === 'carried') world.carry('it', { at: [Math.sin(step / 20) * 30, 0], angle: world.where('it').angle + 1 })
              world.step()
            }
            twins.compare(`${shape}, ${name}${isSensor ? ', sensor' : ''}, layer ${layer}, step ${step}`)
          }
        }
      }
  assert.ok(games >= 44, `${games} pairs`)
})

const spinOf = (ball: Ball | Ball2D): number => ('spin' in ball ? ball.spin : ball.sz)

test('a view from the side falls down with y up and with y down, as a 3D world does that stands upright', () => {
  const play = (world: World | World2D, down: 1 | -1): number[] => {
    const at = (x: number, y: number): never => (world.is2D ? [x, y * down] : [x, y * down, 0]) as never
    const height = world.is2D ? {} : { bottom: -50, top: 50 }
    const pegs = Array.from({ length: 30 }, (_, i) => ({ is: 'wall', path: [[(i % 6) * 60 - 150 + (i % 12 > 5 ? 30 : 0), 60 * down * Math.floor(i / 6)]], thick: 8, ...height })) // prettier-ignore
    world.put({ id: 'pegs', shapes: pegs, bounce: 0.5, grip: 0.3 } as never)
    world.put({ id: 'ground', shapes: [{ is: 'wall', path: [[-300, -60 * down], [300, -60 * down]], thick: 20, ...height }], bounce: 0.3, grip: 0.3, brake: 0.05 } as never) // prettier-ignore
    for (let i = 0; i < 5; i++) world.add({ at: at(i * 50 - 97, 400 + 40 * i), radius: 8 })
    for (let step = 0; step < 720; step++) world.step()
    return world.balls.flatMap((ball) => [ball.x, ball.y * down, ball.vx, ball.vy * down, spinOf(ball) * down])
  }
  assert.deepEqual([...slope(90)].map((x) => x + 0), [0, -9.81, 0]) // prettier-ignore
  const up = play(createWorld({ gravity: [0, -9.81] }), 1)
  assert.deepEqual(play(createWorld({ gravity: slope(90) }), 1), up)
  assert.ok(
    up.filter((_, i) => i % 5 === 1).every((y) => y < 300),
    'all are down',
  )
  // The other way round, clockwise is to the left. Sums run in another order there, so last digits may differ.
  const down = play(createWorld({ gravity: [0, 9.81] }), -1)
  assert.deepEqual(play(createWorld({ gravity: [0, 9.81, 0] }), -1), down)
  assert.ok(
    down.filter((_, i) => i % 5 === 1).every((y) => y < 300),
    'all are down, too',
  )
})

test('one function plays the same game in both kinds of world', () => {
  // Every call is the same. Only the last number is missing in 2D.
  const play = (world: World | World2D): number[] => {
    const v = (...all: [number, number, number]): never => (world.is2D ? all.slice(0, 2) : all) as never
    world.gravity = v(0, -1, 0)
    world.put({ id: 'post', shapes: [{ is: 'wall', path: [[0, 0]], thick: 40, ...(world.is2D ? {} : { bottom: -20, top: 20 }) }], bounce: 0.8, grip: 0.3 } as never) // prettier-ignore
    const ball = world.add({ at: v(3, 200, 0), velocity: v(0, -2, 0), gravity: v(0, -2, 0) })
    const other = world.add({ at: v(80, 0, 0) })
    world.force = (({ vx }: { vx: number }) => v(-vx, 0.1, 0)) as never
    const all: number[] = []
    for (let step = 0; step < 400; step++) {
      if (step === 100) world.push(other, v(-1, 1, 0))
      if (step === 200 && world.isFree(v(100, 100, 0), 13.5, ball)) world.place(ball, { at: v(100, 100, 0), velocity: v(-2, -1, 0) }) // prettier-ignore
      world.step()
      const next = world.ahead(v(300, 1, 0), v(-600, 0, 0), 10)
      all.push(next!.share, next!.at[0], next!.away[1], world.room(v(90, 90, 0), 5))
      for (const ball of world.balls) all.push(ball.x, ball.y, ball.vx, ball.vy, spinOf(ball))
      for (const { after, speed, place, away } of world.hits) all.push(after, speed, place[0], place[1], away[0], away[1])
    }
    return all
  }
  const flat = play(createWorld({ is2D: true }))
  assert.ok(flat.length > 5000)
  assert.deepEqual(flat, play(createWorld()))
})
