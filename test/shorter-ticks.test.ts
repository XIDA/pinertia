// The motor of a flipper works in ticks. With shorter ticks, each game must come nearer to one answer, or there is a fault in the way that a tick is calculated.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createWorld, type World, type XYZ } from '../src/index.ts'
import type * as Engine from '../src/index.ts'
import { FINEST_MOTOR_TICK } from '../src/solver/constants.ts'
import { flipper, floor, R, STEP } from './support.ts'

const REAL = Math.round(1 / FINEST_MOTOR_TICK)
const SHORT = 4 * REAL
/** Its answers count as right. */
const SHORTEST = 16 * REAL

const ticksOf = (url = ''): string | undefined => /\?ticks=\d+$/.exec(url)?.[0]
registerHooks({
  resolve(name, context, next) {
    const found = next(name, context)
    const ticks = ticksOf(context.parentURL)
    return ticks && found.url.includes('/src/') ? { ...found, url: found.url + ticks } : found
  },
  load(url, context, next) {
    const loaded = next(url, context)
    const ticks = ticksOf(url)
    if (!ticks || !url.includes('/solver/constants.ts')) return loaded
    const source = String(loaded.source)
    const own = `FINEST_MOTOR_TICK = 1 / ${REAL}`
    assert.ok(source.includes(own), 'the length of a tick has another form now. Fix: change this test')
    return { ...loaded, source: source.replace(own, own.replace(`${REAL}`, ticks.slice('?ticks='.length))) }
  },
})
/** The engine with so many ticks in a second. */
const engineWith = async (ticks: number): Promise<typeof Engine> => import(`../src/index.ts?ticks=${ticks}`)
type Run = (along: number, speed: number, tipMass: number, moment: number) => XYZ
const engines = await Promise.all([REAL, SHORT, SHORTEST].map(engineWith))

interface Scene {
  readonly balls: number
  /** Speed of the tip while it falls, m/s. */
  readonly down: number
  /** Is the flipper up when the game begins? */
  readonly isUp: boolean
  /** When the button changes, in s. */
  readonly changes: readonly number[]
}
const STEPS = 16

/** Balls lie on a flipper, on a slope. Returns the world after some steps, and how many hits the game heard. */
function play({ createWorld, slope }: typeof Engine, { balls, down, isUp, changes }: Scene, moment: number): [World, number] {
  const world = createWorld()
  world.gravity = slope(6.5)
  world.put(floor())
  const angle = isUp ? 25 : -25
  world.put({ ...flipper('bat', 0, 0, 1, { tipSpeed: { up: 9, down }, tipMass: 0.2 }), bounce: 0.5, grip: 0.4 })
  world.power('bat', isUp)
  for (let step = 0; step < 40; step++) world.step()
  const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
  for (let i = 0; i < balls; i++) {
    const [along, off] = [20 + i * (2 * R + 0.001), 9 + R + 0.001]
    world.add({ at: [along * cos - off * sin, along * sin + off * cos, R] })
  }
  let [hits, on] = [0, isUp]
  for (let step = 0; step < STEPS; step++) {
    for (const change of changes) {
      const after = moment + change - step * STEP
      if (after >= 0 && after < STEP) world.power('bat', (on = !on), after)
    }
    world.step()
    hits += world.hits.filter(({ solid }) => solid === 'bat').length
  }
  return [world, hits]
}

/** The largest error of the speed of a ball in this scene, as a share of it, with real ticks and with short ones. */
function errorsOf(scene: Scene): [real: number, short: number] {
  const errors: [number, number] = [0, 0]
  for (let i = 0; i < 9; i++) {
    const [real, short, right] = engines.map((engine) => play(engine, scene, ((i + 0.4) / 9) * STEP)[0].balls) as [World['balls'], World['balls'], World['balls']] // prettier-ignore
    right.forEach(({ vx, vy }, k) =>
      [real, short].forEach((balls, one) => {
        const { vx: x, vy: y } = balls[k]!
        errors[one] = Math.max(errors[one]!, Math.hypot(x - vx, y - vy) / Math.hypot(vx, vy))
      }),
    )
  }
  return errors
}

const SCENES: Record<string, Omit<Scene, 'balls' | 'down'>> = {
  'a flipper that is let go': { isUp: true, changes: [0] },
  'a press': { isUp: false, changes: [0] },
  'a tap of 4 ms': { isUp: false, changes: [0, 0.004] },
}
/** Below this share, rounding and the moment of the press decide more than the ticks. */
const EXACT = 0.008
/** In 18 scenes, the most was 5.6% with real ticks: of 0.15 m/s, after a tap. */
const MOST = 0.07

for (const [name, scene] of Object.entries(SCENES))
  for (const balls of [1, 2])
    test(`shorter ticks make ${name} under ${balls === 1 ? 'one ball' : 'two balls'} more exact`, () => {
      for (const down of [1, 1.4, 3]) {
        const [real, short] = errorsOf({ ...scene, balls, down })
        const say = `falls with ${down} m/s: ${(100 * real).toFixed(2)}% wrong, and ${(100 * short).toFixed(2)}% with ticks of 1/${SHORT} s`
        assert.ok(real < MOST, say)
        assert.ok(short < Math.max(EXACT, real / 1.5), say)
      }
    })

/** Its speed after it left, when it starts `along` mm from the axle with this speed toward the tip. */
function runOffTip({ createWorld }: typeof Engine, along: number, speed: number, tipMass: number, moment: number): XYZ {
  const world = createWorld()
  world.gravity = [0, 0, 0]
  world.put({ ...flipper('bat', 0, 0, 1, { tipMass }), bounce: 0, grip: 0 })
  const [cos, sin, off] = [Math.cos((-25 * Math.PI) / 180), Math.sin((-25 * Math.PI) / 180), 9 + R + 0.001]
  const id = world.add({ at: [along * cos - off * sin, along * sin + off * cos, R], velocity: [speed * cos, speed * sin, 0] })
  world.power('bat', true, moment)
  for (let step = 0; step < 8; step++) world.step()
  const { vx, vy, vz } = world.ball(id)!
  return [vx, vy, vz]
}

test('a ball that runs off the tip of a flipper while it swings gets the push until it leaves the straight side', () => {
  // The edge to the round tip comes at any moment of a tick. Before, the ball got the speed that it had when that tick began, 0.4 to 0.6% wrong here.
  const [real, , right] = engines.map((engine) => runOffTip.bind(null, engine)) as [Run, Run, Run]
  for (const [along, speed, tipMass] of [
    [20, 3, 5],
    [20, 5, 5],
    [40, 5, 1],
    [40, 5, 5],
  ] as const) {
    // prettier-ignore
    let sum = 0
    for (let i = 0; i < 12; i++) {
      const [x, y] = real(along, speed, tipMass, (i / 12) * STEP)
      const [vx, vy] = right(along, speed, tipMass, (i / 12) * STEP)
      sum += Math.hypot(x - vx, y - vy) / Math.hypot(vx, vy) / 12
    }
    assert.ok(sum < 0.002, `${along} mm, ${speed} m/s, tip ${tipMass}: ${(100 * sum).toFixed(2)}% wrong`)
  }
})

/** Gravity in m/s², speed of the tip in m/s, place of the first ball in mm, and the moment in s. The first four find a wrong hit in hitPart(), and the last one finds one in a joint solve. */
const LET_GO: [gravity: number, down: number, along: number, moment: number][] = [
  [9.8, 0.5, 35, 0.0013],
  [9.8, 0.8, 35, 0],
  [20, 0.3, 15, 0],
  [20, 0.8, 35, 0.0004],
  [20, 1.2, 15, 0],
]

test('a flipper that sinks away under two balls hits none of them', () => {
  for (const [gravity, down, along, moment] of LET_GO) {
    const world = createWorld()
    world.gravity = [0, -gravity, 0]
    world.put(flipper('bat', 0, 0, 1, { stops: [-25, 0], tipSpeed: { up: 9, down } }))
    world.power('bat', true)
    for (let step = 0; step < 40; step++) world.step()
    for (const x of [along, along + 2 * R + 0.001]) world.add({ at: [x, 9 + R + 1e-4, R] })
    for (let step = 0; step < 4; step++) world.step()
    world.power('bat', false, moment)
    for (let step = 0; step < 12 && world.moved('bat') > -25; step++) {
      world.step()
      if (world.moved('bat') > -25) assert.deepEqual(world.hits, [], `gravity ${gravity}, tip ${down} m/s, step ${step}`)
    }
  }
})
