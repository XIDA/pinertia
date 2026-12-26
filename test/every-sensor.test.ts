// Most balls are far from most sensors, or deep in a wide one, and then the engine does not ask them. Here, the plain search that asks every ball and
// every sensor in every piece of a step runs beside it, in the same step. Both must find the same, to the last bit.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Crossing, Motion, Sensor, Shape, World, XY, XYZ } from '../src/index.ts'
import { cross, lengthOf, minus } from '../src/base/vectors.ts'
import type { Balls } from '../src/world/balls.ts'
import { crossings, EDGE, type Bend, type MovingSensor } from '../src/world/crossings.ts'
import type { SavedSensors, Sensors } from '../src/world/sensors.ts'
import { PlacedSolid, type Solids } from '../src/world/solids.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { box, pushed } from './pushed-shapes.ts'
import { crossed, dice, flipper, floor, open, post, R, sensor, solid, state, STEP, wall } from './support.ts'

const GAMES = process.env['LONG'] ? 1500 : 60
const STEPS = 400
const IDS = ['a', 'b', 'c', 'd', 'e']

interface Inner {
  readonly sensors: Sensors
  readonly solidList: Solids
  readonly ballList: Balls
  readonly solver: SolverWorld
}

/** What the engine and the test have seen together. */
interface Seen {
  events: number
  /** Balls inside of a sensor for a whole piece, and balls that flew on inside after a bend. */
  stays: number
  bends: number
}

/** Every ball in the order of its first row, and every row of it. */
function waysOf({ ways, wayNumbers }: SolverWorld): Map<number, Bend[]> {
  const found = new Map<number, Bend[]>()
  for (let i = 0; i < wayNumbers; i += 5) {
    const [place, time, x, y, z] = ways.slice(i, i + 5) as [number, number, number, number, number]
    const bends = found.get(place) ?? []
    found.set(place, bends)
    bends.push({ time, at: [x * (1 / 0.001), y * (1 / 0.001), z * (1 / 0.001)] })
  }
  return found
}

/** What the plain search finds in this piece, and which balls are inside of which sensor after it. */
function search(
  { solidList, ballList, solver }: Inner,
  before: SavedSensors,
  starts: ReadonlyMap<string, number>,
  [start, lasts]: readonly [start: number, lasts: number],
  seen: Seen,
) {
  const inside = new Map(before.map(([id, balls]) => [id, new Set(balls)]))
  const found: Crossing[] = []
  const ways = waysOf(solver)
  for (const placed of solidList.sensors) {
    if (!placed.on) continue
    const { id, motion } = placed.solid
    const from = starts.get(id)!
    const change = (placed.q - from) / lasts
    const gap = (point: XYZ, time: number): number => placed.gap(point, from + change * time)
    const all: MovingSensor = {
      gap,
      gapNear: () => gap,
      stays: () => false,
      speedAt: (point) => {
        if (motion?.is === 'slide') return Math.abs(change)
        if (motion?.is !== 'turn') return 0
        return Math.abs(change) * (Math.PI / 180) * lengthOf(cross(minus(point, motion.at), motion.axis ?? [0, 0, 1]))
      },
    }
    const balls = inside.get(id) ?? new Set()
    inside.set(id, balls)
    for (const [place, bends] of ways) {
      const ball = ballList.idAt(place)
      const events = crossings(bends, all, balls.has(ball))
      if (balls.has(ball) && events.length === 0) {
        seen.stays++
        if (bends.length > 2) seen.bends++
      }
      for (const { what, time, at, speed, away } of events) {
        if (what === 'enter') balls.add(ball)
        else balls.delete(ball)
        found.push({ what, ball, solid: id, speed: speed * 0.001, after: start + time, place: at, away })
      }
    }
  }
  seen.events += found.length
  return { found, inside: [...inside].map(([id, balls]) => [id, [...balls]]) }
}

/** From now on, each piece of a step of this world is also searched in the plain way. */
function compare(world: World, seen: Seen): void {
  const inner = world as unknown as Inner
  const { sensors } = inner
  const [start, finish] = [sensors.start.bind(sensors), sensors.finish.bind(sensors)]
  let starts = new Map<string, number>()
  sensors.start = () => {
    starts = new Map(inner.solidList.sensors.map((placed) => [placed.solid.id, placed.q]))
    start()
  }
  sensors.finish = (before, lasts, found) => {
    if (inner.solidList.sensors.length === 0) return finish(before, lasts, found)
    const plain = search(inner, sensors.save(), starts, [before, lasts], seen)
    const own: Crossing[] = []
    finish(before, lasts, own)
    assert.deepStrictEqual(own, plain.found)
    // The engine makes the list of a sensor when a ball comes near.
    const some = (saved: unknown[][]): unknown[][] => saved.filter(([, balls]) => (balls as number[]).length > 0)
    assert.deepStrictEqual(some(sensors.save()), some(plain.inside))
    found.push(...own)
  }
}

type Dice = ReturnType<typeof dice>

/** Walls with bends, with a thin end, and with many bars side by side, and arcs. Many are wide. */
function randomShapes(d: Dice, [x, y]: XY): Shape[] {
  const near = (): XY => [x + d.between(-120, 120), y + d.between(-120, 120)]
  const r = d.pick([1, 6, 20, 80])
  const high = d.pick([14, 20, 40])
  const rows = Math.ceil(120 / r)
  return d.pick<() => Shape[]>([
    () => [wall([[x, y]], r, 0, high)],
    () => [wall([[x, y], near()], r, 0, high)],
    () => [wall([[x, y], near(), near(), near()], r, 0, high)],
    () => [{ ...wall([[x, y], near(), near()], r, 0, high), thickEnd: d.pick([1, 60]) } as Shape],
    () => Array.from({ length: Math.min(rows, 30) }, (_, i) => wall([[x - 150, y + i * r * 1.5], [x + 150, y + i * r * 1.5]], r, 0, high)), // prettier-ignore
    () => [{ is: 'block', corners: [[x, y], [x + r * 2, y], [x + r * 3, y + 90], [x - r, y + 60]], round: d.pick([1, 20]), bottom: 0, top: high }], // prettier-ignore
    () => [{ is: 'arc', at: [x, y], radius: d.between(40, 120), start: d.between(0, 360), sweep: d.pick([90, 250, 360]), thick: d.pick([4, 60]), bottom: 0, top: high }], // prettier-ignore
  ])()
}

/** `moving`: the share of sensors that move. */
function randomSensor(d: Dice, id: string, moving: number): Sensor {
  const at: XY = [d.between(-150, 150), d.between(50, 550)]
  const shapes = d.next() < 0.2 ? [...randomShapes(d, at), ...randomShapes(d, at)] : randomShapes(d, at)
  const slide: Motion = { is: 'slide', along: d.pick<XYZ>([[1, 0, 0], [0, 0, 1]]) } // prettier-ignore
  const turn: Motion = { is: 'turn', at: [...at, d.pick([0, 500])], axis: d.pick<XYZ>([[0, 0, 1], [0, 1, 0], [0.6, 0, 0.8]]) } // prettier-ignore
  const motion = shapes.some(({ is }) => is === 'block') ? slide : d.pick([slide, turn])
  return sensor(id, shapes, d.next() < moving ? { motion } : {})
}

/** A place for a ball where it is inside by a little, by much, or lies at the edge. Null if there is none on this line. */
function atEdge(d: Dice, world: World): XYZ | null {
  const placed = d.pick((world as unknown as Inner).solidList.sensors)
  let [low, high]: XYZ[] = [0, 0].map((): XYZ => [d.between(-180, 180), d.between(20, 580), R])
  const gap = d.pick([0, 0.5 * EDGE, EDGE, 1.5 * EDGE, 2 * EDGE, 2.5 * EDGE, -0.5, -4]) + d.pick([0, 0, 1e-7, -1e-7])
  if (!placed || placed.gap(low!) > gap === placed.gap(high!) > gap) return null
  for (let i = 0; i < 60; i++) {
    const middle: XYZ = [(low![0] + high![0]) / 2, (low![1] + high![1]) / 2, R]
    if (placed.gap(middle) > gap === placed.gap(low!) > gap) low = middle
    else high = middle
  }
  return low!
}

function play(seed: number, seen: Seen, moving = 0.1): void {
  const d = dice(seed)
  const room = solid('room', wall([...box(-200, 0, 200, 600), [-200, 0]], 5, 0, 80), { bounce: 0.9 })
  const world = open([floor(), room, solid('post', post(0, 300, 20)), flipper('bat', -40, 120, 1)], [0, 0, -9.81], 9)
  // A crate has a place among the balls, but no way.
  if (d.next() < 0.3) world.put(pushed('crate', [120, 60], box(-15, -15, 15, 15), { within: box(-190, 10, 190, 590) }))
  compare(world, seen)
  const speedOf = (): XYZ => {
    const most = d.pick([3, 3, 0.5, 0.01, 0])
    return [d.between(-most, most), d.between(-most, most), d.pick([0, 0, most / 3])]
  }
  const place = (): XYZ => (d.next() < 0.5 && atEdge(d, world)) || [d.between(-180, 180), d.between(20, 580), R]
  const add = (at: XYZ): void => {
    if (world.balls.length < 9 && world.isFree(at, R)) world.add(state(at, speedOf()))
  }
  // Some games begin without any sensor.
  if (d.next() < 0.8) for (const id of IDS) world.put(randomSensor(d, id, moving))
  for (let i = 0; i < 6; i++) add(place())
  let save = world.save()
  for (let i = 0; i < STEPS; i++) {
    const what = d.next()
    const id = d.pick(IDS)
    const isThere = world.solids.some((one) => one.id === id)
    const some = world.balls.length > 0 ? d.pick(world.balls) : null
    if (what < 0.02) world.put(randomSensor(d, id, moving))
    else if (what < 0.03 && isThere) world.remove(id)
    else if (what < 0.05 && isThere) world.switch(id, d.next() < 0.6)
    else if (what < 0.06) save = world.save()
    else if (what < 0.07) world.load(save, { solidsMayDiffer: true })
    else if (what < 0.08) world.power('bat', d.next() < 0.5, d.between(0, 0.004))
    else if (what < 0.09) add(place())
    if (some && world.balls.some((ball) => ball.id === some.id)) {
      const at: XYZ = [some.x, some.y, some.z]
      const act = d.next()
      if (act < 0.02) {
        const to = place()
        if (world.isFree(to, some.radius, some.id)) world.place(some.id, state(to, speedOf()))
      } else if (act < 0.05) world.push(some.id, speedOf())
      else if (act < 0.06) world.change(some.id, { radius: d.between(5, 16) })
      else if (act < 0.07) world.hold(some.id, !some.held)
      else if (act < 0.09) {
        world.remove(some.id)
        // Sometimes another ball takes its place, also in the solver.
        if (d.next() < 0.6 && world.isFree(at, some.radius)) world.add({ ...state(at, speedOf()), radius: some.radius })
      }
    }
    for (const { id: one, motion } of world.solids)
      if (motion?.is === 'slide' || motion?.is === 'turn')
        world.aim(one, world.moved(one) + d.pick([0, 0, 1, -2, ...(moving > 0.5 ? [4, -4, motion.is === 'slide' ? 45 : 0] : [])]))
    world.step()
  }
}

test('a ball that is far from a sensor or deep in it is not asked, and nothing is missed', () => {
  const seen: Seen = { events: 0, stays: 0, bends: 0 }
  for (let seed = 0; seed < GAMES; seed++)
    try {
      play(seed, seen)
    } catch (error) {
      throw new Error(`Seed ${seed}: ${(error as Error).message}`, { cause: error })
    }
  assert.ok(seen.events > 20 * GAMES && seen.stays > 100 * GAMES && seen.bends > 5 * GAMES, JSON.stringify(seen))
})

test('nothing is missed where most sensors slide or turn, fast ones too', () => {
  const seen: Seen = { events: 0, stays: 0, bends: 0 }
  for (let seed = 0; seed < GAMES; seed++)
    try {
      play(seed + 100_000, seen, 0.8)
    } catch (error) {
      throw new Error(`Seed ${seed}: ${(error as Error).message}`, { cause: error })
    }
  assert.ok(seen.events > 20 * GAMES, JSON.stringify(seen))
})

test('a ball that a turning or sliding sensor just reaches, or misses by a hair, is seen as by the plain search', () => {
  const [touches, misses] = [new Set<string>(), new Set<string>()]
  const motions: readonly [name: string, motion: Motion, by: number][] = [
    ['turn', { is: 'turn', at: [0, 0, 0] }, 7],
    ['lying axis', { is: 'turn', at: [0, 0, R], axis: [0, 1, 0] }, 7],
    ['leaning axis', { is: 'turn', at: [0, 0, R], axis: [0, -0.6, 0.8] }, 7],
    ['slide', { is: 'slide', along: [1, 0, 0] }, 3],
  ]
  for (const [name, motion, by] of motions) {
    const slides = motion.is === 'slide'
    const blade = sensor('blade', wall([[-60, 0], [60, 0]], 2, 0, 27), { motion }) // prettier-ignore
    const placed = new PlacedSolid(blade)
    // Where the blade comes by after a part of a turn, or at the end of 30 mm.
    const [y, z] = name === 'turn' ? [1, 0] : name === 'leaning axis' ? [0.8, 0.6] : [0, 0]
    const placeAt = (far: number): XYZ => [y === 0 ? far : 0, y * far, R + z * far]
    let [low, high] = [50, 150]
    for (let k = 0; k < 30; k++) {
      const far = (low + high) / 2
      let nearest = Infinity
      for (let q = 0; q <= (slides ? 30 : 360); q += 0.25) nearest = Math.min(nearest, placed.gap(placeAt(far), q))
      if (nearest > EDGE) high = far
      else low = far
    }
    for (let i = -30; i <= 30; i++) {
      // Another sensor far away, so that the ball must say to it, too, how far it is.
      const world = open([blade, sensor('far', post(300, 0, 5))], [0, 0, 0])
      const seen: Seen = { events: 0, stays: 0, bends: 0 }
      compare(world, seen)
      world.add(state(placeAt(low + i / 1000)))
      for (let step = 0; step < 60; step++) {
        const q = world.moved('blade')
        world.aim('blade', slides ? Math.min(30, q + by) : q + by)
        world.step()
      }
      ;(seen.events > 0 ? touches : misses).add(name)
    }
  }
  assert.deepEqual([touches.size, misses.size], [motions.length, motions.length])
})

test('a sensor that turns does not make a ball far away ask all sensors in each step', () => {
  const blade = sensor('blade', wall([[-30, 0], [30, 0]], 2), { motion: { is: 'turn', at: [0, 0, 0] } }) // prettier-ignore
  const world = open([blade, ...IDS.map((id, i) => sensor(id, post(i * 60, -100, 5)))])
  let asked = 0
  for (const placed of (world as unknown as Inner).solidList.sensors) {
    const least = placed.leastDistance.bind(placed)
    placed.leastDistance = (point) => (asked++, least(point))
  }
  world.add(state([0, 300, R], [1, 0, 0]))
  for (let i = 0; i < 24; i++) {
    world.aim('blade', world.moved('blade') + 3)
    world.step()
  }
  // It flies 100 mm, and nothing is nearer.
  assert.equal(asked, 1 + IDS.length)
})

test('a ball that stops just before the border, on it, or behind it is seen in that step', () => {
  // Its middle flies 3 steps to the border at y = 100, from outside or from the middle of the sensor. Then it is held.
  const seen: Seen = { events: 0, stays: 0, bends: 0 }
  const way = 3 * 1000 * STEP
  for (const from of [-1, 1])
    for (let i = -30; i <= 30; i++) {
      const world = open([sensor('wide', wall([[-200, 300], [200, 300]], 200))]) // prettier-ignore
      compare(world, seen)
      const start = 100 + from * way + i / 1000
      const ball = world.add(state([0, start, R], [0, 0, 0]))
      world.step()
      world.push(ball, [0, -from, 0])
      for (let step = 0; step < 3; step++) world.step()
      world.hold(ball, true)
      world.step()
    }
  // From outside, it is in at 0.01 mm before the border. From inside, it is out more than 0.02 mm behind it. Sums decide about the last one of both.
  assert.ok(seen.events > 60, JSON.stringify(seen))
})

test('a ball that cuts through the hole of a ring inside of one step leaves it and comes back', () => {
  const ring: Shape = { is: 'arc', at: [0, 0], radius: 40, start: 0, sweep: 360, thick: 40, bottom: 0, top: 40 }
  const world = open([sensor('ring', ring)])
  compare(world, { events: 0, stays: 0, bends: 0 })
  // Of each step, both ends are in the ring. The hole has a radius of 20.
  world.add(state([-2.5 * 3000 * STEP, 19.9, R], [3, 0, 0]))
  assert.deepEqual(crossed(world, 4).map(({ what }) => what), ['enter', 'leave', 'enter']) // prettier-ignore
})

test('a ball that is deep in a wide sensor is not asked again until it can be out', () => {
  const world = open([sensor('wide', wall([[-200, 300], [200, 300]], 200, -300, 300))]) // prettier-ignore
  let asked = 0
  const [placed] = (world as unknown as Inner).solidList.sensors
  const [bar] = placed!.bars
  Object.assign(placed!, { ownBars: [(point: XYZ) => (asked++, bar!(point))] })
  world.add(state([0, 300, R], [1, 0, 0]))
  for (let i = 0; i < 48; i++) world.step()
  // It is 200 mm away from the nearest place outside, and flies as far.
  assert.ok(asked >= 1 && asked <= 3, `asked ${asked} times`)
})
