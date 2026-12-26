// A pile that falls over arcs and slanting walls on tables on which nothing else moves: all balls together never get energy, and none stays where
// gravity pulls it on. It is after-a-curve.test.ts for many balls, with crowds and without. LONG=1 plays many more tables.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Shape, World, XY } from '../src/index.ts'
import { REMEMBER } from '../src/solver/constants.ts'
import { gapOfPart } from '../src/solver/contacts.ts'
import { surface } from '../src/solver/shapes.ts'
import { energyIn, make, membersOf, solverOf } from './crowd-scenes.ts'
import { dice, isPut, R, solid, STEP } from './support.ts'

const TABLES = process.env['LONG'] ? 400 : 8
const SECONDS = 6
const BALLS = 36
const PULL = 9.81
/** Of a steel ball, in kg. */
const MASS = 0.08
/**
 * So much energy may all balls together get back, in J: for one ball a height of 1.3 mm, and at most 0.0007 in 340 tables. The balls of a crowd that is hit hard are up to
 * 0.25 mm deep in each other. They come out again, and what lies on them goes up with each layer: by 0.6 mm on average in the worst of 400 tables, and 1 mm is allowed.
 */
const ROOM = { exact: 1e-3, crowds: BALLS * MASS * PULL * 1e-3 }
/** Slower than this for a second, in m/s, a ball stands still. */
const SLOW = 0.006
/** A ball that others push out of its place is on its way for a moment. In so many steps, it would fall 50 mm. */
const PUSHED = 24

/**
 * In the exact way, so many of so many tables may get more, the known limits. Which ones do is chance: it changes with each last bit. Of 2,000, 5 did, 3 of them once and by a
 * hair. In the worst, ten balls without any grip between an arc and a wall go up and down by up to 0.7 mm without end, with 0.003 J. So none may get more than MOST.
 */
const OVER = { of: 400, may: 3 }
/** In J, of one table in the exact way. */
const MOST = 5e-3

type Dice = ReturnType<typeof dice>
const materialOf = (d: Dice) => ({ bounce: d.pick([0, 0.3, 0.6]), grip: d.pick([0, 0.2, 0.8]) })

/** Arcs and walls anywhere in a room with a slanting bottom, and balls above them. */
function randomTable(d: Dice, withCrowds: boolean): World {
  const world = make(withCrowds)
  world.gravity = [0, -PULL, 0]
  world.ballBounce = d.pick([0, 0.3, 0.8])
  world.ballGrip = d.pick([0, 0.2])
  const put = (id: string, shape: object): boolean =>
    isPut(world, solid(id, { ...shape, thick: 8, bottom: -40, top: 40 } as Shape, materialOf(d)))
  put('room', { is: 'wall', path: [[-150, 900], [-150, -150], [0, -190], [150, -150], [150, 900]] }) // prettier-ignore
  for (let i = 0, count = d.between(2, 7); i < count; i++) {
    const at: XY = [d.between(-150, 150), d.between(-130, 200)]
    if (d.next() < 0.3) put(`wall${i}`, { is: 'wall', path: [at, [at[0] + d.between(-120, 120), at[1] + d.between(-60, 60)]] })
    else
      put(`arc${i}`, { is: 'arc', at, radius: d.between(30, 120), start: d.between(0, 360), sweep: d.pick([60, 90, 180, 270]) })
  }
  for (let i = 0; i < BALLS; i++) {
    const at = [-112 + 32 * (i % 8) + d.between(-2, 2), 340 + 32 * Math.floor(i / 8), 0] as const
    world.add({ at, radius: R, velocity: [d.between(-1, 1), d.between(-3, 0), 0] })
  }
  return world
}

/** All that pushes a ball away: in which direction, and how much it grips. */
function holdersOf(world: World, id: number): { nx: number; ny: number; grip: number }[] {
  const engine = solverOf(world)
  const ball = engine.balls[id]!
  const all: { nx: number; ny: number; grip: number }[] = []
  for (const contact of engine.contacts)
    if (contact.part >= 0 && contact.ball === id && gapOfPart(engine, ball, contact) < REMEMBER)
      all.push({ nx: surface.nx, ny: surface.ny, grip: engine.parts[contact.part]!.friction })
  for (const other of engine.balls) {
    const [x, y] = [ball.x - other.x, ball.y - other.y]
    const way = Math.hypot(x, y)
    if (other !== ball && way < ball.radius + other.radius + REMEMBER)
      all.push({ nx: x / way, ny: y / way, grip: world.ballGrip })
  }
  return all
}

/** On one thing, a ball lies still only on top of it, or it rolls. More of them must be able to push it straight up together, also with their friction. */
function mayRest(world: World, id: number): boolean {
  const holders = holdersOf(world, id)
  if (holders.length < 2) return holders.some(({ ny }) => ny > 0.9999)
  const pushes = holders.flatMap(({ nx, ny, grip }) =>
    [-1, 0, 1].map((side) => [nx - side * (grip + 0.02) * ny, ny + side * (grip + 0.02) * nx]),
  )
  return pushes.some(([ax, ay]) =>
    pushes.some(([bx, by]) => ax! <= 0 && bx! >= 0 && (ax! === 0 ? ay! > 0 : ay! * bx! - by! * ax! > 0)),
  )
}

/** Plays one table and tells the first fault. */
function play(
  seed: number,
  withCrowds: boolean,
  before: (world: World, step: number) => void = () => {},
): { fault?: string; crowds: number; most: number } {
  const world = randomTable(dice(seed), withCrowds)
  const still = new Array<number>(BALLS).fill(0)
  const falls = new Array<number>(BALLS).fill(0)
  let least = energyIn(world)
  let crowds = 0
  let most = 0
  for (let i = 0; i < SECONDS / STEP; i++) {
    before(world, i)
    world.step()
    if (membersOf(world) > 0) crowds++
    const now = energyIn(world)
    least = Math.min(least, now)
    most = Math.max(most, now - least)
    if (most > (withCrowds ? ROOM.crowds : MOST))
      return { fault: `table ${seed}, step ${i}: they got ${most.toExponential(1)} J`, crowds, most }
    for (const [id, { x, y, vx, vy }] of solverOf(world).balls.entries()) {
      still[id] = Math.hypot(vx, vy) < SLOW ? still[id]! + 1 : 0
      falls[id] = still[id]! * STEP > 1 && !mayRest(world, id) ? falls[id]! + 1 : 0
      if (falls[id]! > PUSHED)
        return {
          fault: `table ${seed}, step ${i}: a ball stands still at ${(x * 1000).toFixed(1)}, ${(y * 1000).toFixed(1)}`,
          crowds,
          most,
        }
    }
  }
  return { crowds, most }
}

for (const withCrowds of [false, true])
  test(`a pile that falls over arcs gets no energy, and no ball stays where gravity pulls it on, ${withCrowds ? 'with' : 'without'} crowds`, () => {
    const faults: string[] = []
    const over: string[] = []
    let crowds = 0
    for (let seed = 5200; seed < 5200 + TABLES; seed++) {
      const game = play(seed, withCrowds)
      if (game.fault) faults.push(game.fault)
      if (!withCrowds && game.most > ROOM.exact) over.push(`table ${seed}: ${game.most.toExponential(1)} J`)
      crowds += game.crowds
    }
    if (withCrowds) assert.ok(crowds > 20 * TABLES, `Only ${crowds} steps had a crowd.`)
    assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${TABLES} tables`)
    const may = Math.floor((OVER.may * TABLES) / OVER.of)
    assert.ok(
      over.length <= may,
      `${over.length} of ${TABLES} tables got more than ${ROOM.exact} J, and ${may} may: ${over.join(', ')}`,
    )
  })

/** A jam of 54 contacts that no solve ends. It was held in each step, with a ball that only leaned on it. */
test('a ball rolls off a pile that jams', () => {
  let [before, contacts] = [0, 0]
  const { fault } = play(6352, false, (world, step) => {
    const { events } = solverOf(world)
    if (step >= (SECONDS - 1) / STEP) contacts += events - before
    before = events
  })
  assert.equal(fault, undefined)
  // 54 when nothing solved a ball that touches a held one: it hit that again 21 times in each step.
  // Now at most 15 with the joint solves, in 45 tables with tiny shifts of one ball.
  assert.ok(contacts * STEP < 20, `${contacts * STEP} contacts in each step of the last second`)
})

test('the judge sees a pile that gets energy, and a ball that hangs on nothing', () => {
  const more = play(5200, false, (world, step) => {
    if (step === 600) for (const { id } of world.balls) world.push(id, [0, 0.1, 0])
  })
  assert.match(more.fault ?? '', /they got/)
  const hangs = play(5200, false, (world, step) => {
    if (step > 0) return
    const { id, x, y } = world.balls.at(-1)!
    world.place(id, { at: [x, y, 0] })
    world.hold(id, true)
  })
  assert.match(hangs.fault ?? '', /stands still/)
})
