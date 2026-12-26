// How far is a ball along a curve from the same engine with steps 16 times as short? Rides off the end of an arc, along it, and through a bent
// channel. A fault that costs or gives a little speed is no hit and no overlap, so only this shows it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSync } from 'esbuild'
import * as engine from '../src/index.ts'
import type { Shape, World } from '../src/index.ts'
import { ballOf, dice, floor, R, solid } from './support.ts'

type Engine = typeof engine
type Dice = ReturnType<typeof dice>

/** Shorter steps, shorter pieces along a curve, and finer ticks of the motors. */
const FINER = {
  'STEPS_PER_SECOND = 240': 'STEPS_PER_SECOND = 240 * 16',
  'LONGEST_BEND_ANGLE = 0.2': 'LONGEST_BEND_ANGLE = 0.2 / 16',
  'LONGEST_BEND_TIME = 1 / 480': 'LONGEST_BEND_TIME = 1 / 480 / 16',
  'FINEST_MOTOR_TICK = 1 / 1920': 'FINEST_MOTOR_TICK = 1 / 1920 / 64',
  'maxEvents = 200': 'maxEvents = 200 * 100',
}

async function finer(): Promise<Engine> {
  const entry = new URL('../src/index.ts', import.meta.url).pathname.replace(/^\/(?=\w:)/, '')
  const built = buildSync({ entryPoints: [decodeURI(entry)], bundle: true, format: 'esm', write: false })
  let { text } = built.outputFiles[0]!
  for (const [now, then] of Object.entries(FINER)) {
    assert.equal(text.split(`${now};`).length, 2, `the engine has no "${now}" any more, so say here what makes it finer`)
    text = text.replace(`${now};`, `${then};`)
  }
  return import(`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`)
}

const RAD = Math.PI / 180
const SECONDS = 1 / 8
/** With fewer, the few rides that go wrong change nothing in 95 of 100. */
const RIDES = 600

interface Ride {
  readonly world: World
  /** In m/s. */
  readonly speed: number
}

/** A ball on a table, `gap` mm beside the arc, at this angle of it. */
function along(world: World, radius: number, angle: number, speed: number, gap: number): Ride {
  const far = radius - 3 - R - gap
  const [cos, sin] = [Math.cos(angle * RAD), Math.sin(angle * RAD)]
  world.add({ at: [far * cos, far * sin, R], velocity: [-speed * sin, speed * cos, 0] })
  return { world, speed }
}
const arc = (radius: number, start: number, sweep: number): Shape => ({ is: 'arc', at: [0, 0], radius, start, sweep, thick: 6, bottom: 0, top: 60 }) // prettier-ignore

function ride(by: Engine, d: Dice, kind: 'off' | 'along' | 'channel'): Ride {
  const world = by.createWorld({ maxBalls: 1 })
  world.gravity = by.slope(6.5)
  world.put(floor())
  const [radius, start] = [d.between(40, 200), d.between(0, 360)]
  // Not so fast that it gets to the open end of the long arc, where a hair decides what it hits.
  const fastest = kind === 'off' ? 5 : Math.min(5, (270 * RAD * (radius - 3 - R)) / 1000 / SECONDS)
  const speed = d.between(0.1, 1) * fastest
  const material = { bounce: d.between(0, 0.8), grip: d.between(0, 0.8) }
  const sweep = kind === 'off' ? 110 : 300
  world.put(solid('outer', arc(radius, start, sweep), material))
  const room = d.pick([0.05, 0.1, 0.3])
  const inner = radius - 6 - 2 * R - room
  if (kind === 'channel' && inner > 4) world.put(solid('inner', arc(inner, start, sweep), material))
  return along(world, radius, start + (kind === 'off' ? d.between(50, 105) : 5), speed, 0.01)
}

const parts = (sorted: readonly number[]) =>
  [0.5, 0.95, 1].map((share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]!)

/** The error of the speed in %, compared with the speed at the start: the middle one, 95 of 100, and the worst. A little more than what they are now. The worst
 * rides leave an arc over its round end, or are fast in a channel with 0.05 mm of room. */
const MOST = {
  off: [0.2, 0.7, 8.5],
  along: [0.9, 1.7, 2.5],
  channel: [0.9, 1.9, 12],
} as const

const truth = await finer()
for (const kind of ['off', 'along', 'channel'] as const)
  test(`with steps 16 times as short, a ball rides nearly the same way: ${kind}`, () => {
    const errors: number[] = []
    for (let seed = 0; seed < RIDES; seed++) {
      const [now, then] = [engine, truth].map((by) => {
        const { world, speed } = ride(by, dice(seed), kind)
        for (let i = Math.round(SECONDS * by.STEPS_PER_SECOND); i > 0; i--) world.step()
        const { vx, vy, vz } = ballOf(world)
        return { vx, vy, vz, speed }
      })
      errors.push((100 * Math.hypot(now!.vx - then!.vx, now!.vy - then!.vy, now!.vz - then!.vz)) / now!.speed)
    }
    const found = parts(errors.sort((a, b) => a - b))
    found.forEach((error, i) => assert.ok(error <= MOST[kind][i]!, `${kind}: ${found.map((x) => x.toFixed(3)).join(', ')}%`))
  })
