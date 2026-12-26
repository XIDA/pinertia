// Looks for each crossing in the plain way: every ball and every sensor in every piece of a step, beside the engine and in the same step.
import assert from 'node:assert/strict'
import type { Crossing, World, XYZ } from '../src/index.ts'
import { cross, lengthOf, minus } from '../src/base/vectors.ts'
import type { Balls } from '../src/world/balls.ts'
import { crossings, type Bend, type MovingSensor } from '../src/world/crossings.ts'
import type { SavedSensors, Sensors } from '../src/world/sensors.ts'
import type { Solids } from '../src/world/solids.ts'
import type { SolverWorld } from '../src/solver/world.ts'

/** What a world has inside. */
export interface Inner {
  readonly sensors: Sensors
  readonly solidList: Solids
  readonly ballList: Balls
  readonly solver: SolverWorld
}

/** What the engine and the test have seen together. */
export interface Seen {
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
export function compare(world: World, seen: Seen): void {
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
