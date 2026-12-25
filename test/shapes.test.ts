// Is every shape closed on all sides? Random shapes, still and moving, and balls from all directions with up to 160 m/s.
// The ball may never come nearer than its radius minus 0.01 mm, may never bounce off nothing, and `room` must be right.
// More of it: SHAPE_TABLES=2000 SHAPE_SEED=7 node --test test/shapes.test.ts
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, World, Solid, XYZ } from '../src/index.ts'
import { KINDS, randomShape, type Kind } from './random-shapes.ts'
import { reference, rotate, seenFrom } from '../src/testing/reference.ts'
import { ballOf, dice, open, R, SLOPE, state, STEP, STILL } from './support.ts'

const TABLES = Number(process.env['SHAPE_TABLES'] ?? (process.env['LONG'] ? 1000 : 100))
const SEED = Number(process.env['SHAPE_SEED'] ?? 1)
const SHOTS = 40
/** In m/s. No game is so fast, but a wall must hold there, too. */
const FASTEST = 160
const DEEP = 0.01
/** A ball between two surfaces is asked a little before it touches. */
const EARLY = 0.025
const PARKED: XYZ = [9000, 9000, 9000]

for (const kind of [...KINDS, 'floor with corners on its sides'] as const) {
  test(`no ball gets into a ${kind}, or bounces off nothing beside it`, () => {
    const faults: string[] = []
    let hits = 0
    for (let i = 0; i < TABLES; i++) hits += shootAt(kind, i, (what) => faults.push(`table ${i}: ${what}`))
    assert.deepEqual(faults.slice(0, 10), [], `${faults.length} faults`)
    assert.ok(hits > TABLES * SHOTS * 0.5, `only ${hits} hits`)
  })
}

function shootAt(kind: Kind, table: number, fault: (what: string) => void): number {
  const d = dice(SEED * 1_000_003 + table * 7919 + KINDS.indexOf(kind) * 104_729)
  const { shape, spot } = randomShape(kind, d)
  const motion = randomMotion(d)
  const it: Solid = {
    id: 'it',
    shapes: [shape],
    bounce: d.pick([0, 0.5, 0.9]),
    grip: d.pick([0, 0.2, 0.8]),
    ...(motion && { motion }),
  }
  const physics = open([it], d.pick([STILL, SLOPE]))
  const radius = d.next() < 0.8 ? R : d.between(4, 25)
  const id = physics.add({ ...state(PARKED), radius })
  const distance = reference(shape)
  const gapAt = (point: XYZ, q: number): number => distance(seenFrom(motion, point, q)) - radius
  let hits = 0
  for (let shot = 0; shot < SHOTS; shot++) {
    const q = motion ? physics.moved('it') : 0
    const goal = toTable(motion, spot(), q)
    const from = d.direction()
    const startAt = (far: number): XYZ => [goal[0] + from[0] * far, goal[1] + from[1] * far, goal[2] + from[2] * far]
    let far = radius + 2
    while (gapAt(startAt(far), q) < 1) far += 4
    const start = startAt(far + d.between(0, 25))
    const free = gapAt(start, q)
    if (free < 0.5) continue
    const room = physics.room(start, radius)
    if (Math.abs(room - free) > DEEP) fault(`shot ${shot}: room is ${room} instead of ${free}`)
    const speed = 0.05 * (FASTEST / 0.05) ** d.next()
    const way = d.direction().map((x, i) => goal[i]! + x * d.between(0, radius * 0.8) - start[i]!)
    const velocity = way.map((x) => (x / Math.hypot(...way)) * speed * 0.9999) as unknown as XYZ
    const spin: XYZ = [d.between(-6000, 6000), d.between(-6000, 6000), d.between(-6000, 6000)]
    physics.place(id, state(start, velocity, spin))
    hits += follow(physics, motion, d, Math.min(60, Math.ceil((far + 60) / 1000 / speed / STEP) + 4), gapAt, radius, (what) =>
      fault(`shot ${shot}, ${speed.toFixed(2)} m/s: ${what}`),
    )
  }
  return hits > SHOTS ? SHOTS : hits
}

type GapAt = (point: XYZ, q: number) => number

/** Lets the solid move at random speed and watches the ball. Returns 1 if it hit. */
function follow(
  physics: World,
  motion: Motion | undefined,
  d: ReturnType<typeof dice>,
  steps: number,
  gapAt: GapAt,
  radius: number,
  fault: (what: string) => void,
): number {
  const change = motion?.is === 'slide' ? d.between(-1, 1) * d.pick([2, 20, 49]) : d.between(-1, 1) * 9
  if (motion?.is === 'hinge') physics.power('it', d.next() < 0.5)
  let hit = 0
  for (let step = 0; step < steps; step++) {
    const before = motion ? physics.moved('it') : 0
    if (motion && motion.is !== 'hinge') aimSafely(physics, before + change)
    physics.step()
    const after = motion ? physics.moved('it') : 0
    const { x, y, z } = ballOf(physics)
    const gap = gapAt([x, y, z], after)
    if (gap < -DEEP) fault(`step ${step}: ${(-gap).toFixed(3)} mm inside`)
    if (physics.hits.length > 0) hit = 1
    // Nobody outside knows where a hinge or a solid that waited was in the middle of the step.
    const isEven = motion?.is !== 'hinge' && !(motion && physics.blocked('it')) && !physics.strained
    for (const { after: at, place, away } of isEven ? physics.hits : []) {
      const middle: XYZ = [place[0] + away[0] * radius, place[1] + away[1] * radius, place[2] + away[2] * radius]
      const then = gapAt(middle, before + ((after - before) * at) / STEP)
      if (then < -DEEP) fault(`step ${step}: ${(-then).toFixed(3)} mm inside at a hit`)
      if (then > EARLY) fault(`step ${step}: bounce ${then.toFixed(3)} mm beside it`)
    }
    if (gap < -radius / 2) break
  }
  return hit
}

/** A large solid would be too fast with the wanted change, so it gets less. */
function aimSafely(physics: World, q: number): void {
  const now = physics.moved('it')
  for (let share = 1; share > 0.01; share /= 2) {
    try {
      return physics.aim('it', now + (q - now) * share)
    } catch (error) {
      if (!String(error).includes('would move at')) throw error
    }
  }
}

function randomMotion(d: ReturnType<typeof dice>): Motion | undefined {
  const is = d.pick(['still', 'still', 'turn', 'slide', 'hinge'] as const)
  if (is === 'still') return undefined
  if (is === 'slide') return { is, along: d.direction() }
  const at: XYZ = [d.between(-60, 60), d.between(-60, 60), d.between(0, 60)]
  const axis = d.pick([[0, 0, 1] as const, d.direction()])
  if (is === 'turn') return { is, at, axis }
  return {
    is,
    at,
    axis,
    stops: d.pick([[-30, 35] as const, [30, -35] as const]),
    tipSpeed: { up: d.between(1, 12), down: d.between(1, 12) },
    tipWeight: 0.3,
  }
}

function toTable(motion: Motion | undefined, point: XYZ, q: number): XYZ {
  if (!motion) return point
  if (motion.is !== 'slide') return rotate(point, motion.at, 'axis' in motion && motion.axis ? motion.axis : [0, 0, 1], q)
  return [point[0] + motion.along[0] * q, point[1] + motion.along[1] * q, point[2] + motion.along[2] * q]
}
