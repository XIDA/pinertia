// Balls that came and went leave nothing behind: no cost, no bit, and nothing in the save. Each ball keeps its place, because the place decides which of two hits at the same moment comes first.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, type NewBall, type SavedWorld, type Solid, type World } from '../src/index.ts'
import { crowds } from '../src/crowds.ts'
import { solverOf } from './crowd-scenes.ts'
import { dice, solid, wall } from './support.ts'

const WIDE = 400
function box(withCrowds = false): World {
  const world = createWorld({ gravity: [0, -9.81, 0], maxBalls: 2000, ...(withCrowds && { crowds }) })
  world.ballBounce = 0.6
  world.put(solid('box', wall([[0, WIDE], [0, 0], [WIDE, 0], [WIDE, WIDE], [0, WIDE]], 3, -40, 40), { bounce: 0.6 })) // prettier-ignore
  return world
}
const placed = (d: ReturnType<typeof dice>): Required<Pick<NewBall, 'at' | 'radius' | 'mass' | 'velocity'>> => ({
  at: [d.between(20, WIDE - 20), d.between(20, WIDE - 20), 0],
  radius: d.between(5, 14),
  mass: d.between(0.5, 3),
  velocity: [d.between(-3, 3), d.between(-3, 3), 0],
})
const atOf = ({ motion }: Solid): number => (motion as { at: readonly number[] }).at[0]!
/** So many balls, each one where nothing is. */
function fill(world: World, count: number, seed: number): void {
  const d = dice(seed)
  for (let left = count; left > 0;) {
    const ball = placed(d)
    if (!world.isFree(ball.at, ball.radius)) continue
    world.add(ball)
    left--
  }
}
/** What a game sees of its balls, without the ids. */
const seen = ({ balls }: World): unknown => balls.map((ball) => ({ ...ball, id: 0 }))
/** So many balls come, and all of them go again. They are far away, so they meet nobody. */
function flood(world: World, count: number, step = false): void {
  const ids = Array.from({ length: count }, (_, i) => world.add({ at: [2000 + 40 * i, 0, 0] }))
  if (step) world.step()
  for (const id of ids) world.remove(id)
}

test('after a flood of balls, a game goes on as if it had never been, and its save is as short', () => {
  for (const seed of [1, 2, 3]) {
    const [flooded, clean] = [box(), box()]
    for (const world of [flooded, clean]) {
      fill(world, 6, seed)
      if (world === flooded) flood(world, 300)
    }
    for (let step = 0; step < 240; step++) {
      flooded.step()
      clean.step()
      assert.deepEqual(seen(flooded), seen(clean), `seed ${seed}, step ${step}`)
    }
    assert.equal(solverOf(flooded).balls.length, 6)
    assert.ok(JSON.stringify(flooded.save()).length <= JSON.stringify(clean.save()).length + 8)
  }
})

test('balls that take the places of a flood meet each other, also many', () => {
  for (const count of [2, 5, 40]) {
    const [flooded, clean] = [box(), box()]
    flood(flooded, 60, true)
    clean.step()
    for (const world of [flooded, clean]) fill(world, count, count)
    let hits = 0
    for (let step = 0; step < 240; step++) {
      flooded.step()
      clean.step()
      hits += clean.ballHits.length
      assert.equal(flooded.ballHits.length, clean.ballHits.length, `the hits of ${count} balls in step ${step}`)
      assert.deepEqual(seen(flooded), seen(clean), `${count} balls, step ${step}`)
    }
    assert.ok(hits > 0, 'they hit each other')
  }
})

test('the search and the save see only what is there, also below a ball that stays', () => {
  const world = box()
  const ids = Array.from({ length: 200 }, (_, i) => world.add({ at: [2000 + 40 * i, 0, 0] }))
  world.step()
  for (const id of ids.slice(0, 199)) world.remove(id)
  world.step()
  const { meetings, balls, there } = solverOf(world)
  fill(world, 6, 1)
  world.step()
  assert.equal(balls.length, 200, 'the last one keeps its place')
  assert.deepEqual(there, [0, 1, 2, 3, 4, 5, 199])
  assert.deepEqual(
    [...meetings.order].sort((a, b) => a - b),
    there,
  )
  assert.ok(JSON.stringify(world.save()).length < 8000)
  world.remove(ids[199]!)
  assert.equal(solverOf(world).balls.length, 6, 'and the places below it go with it')
})

test('balls and pushed solids that come, go, are held, and are loaded in any order: a loaded game has the same bits', () => {
  let loads = 0
  for (let seed = 1; seed <= (process.env['LONG'] ? 400 : 25); seed++) {
    const d = dice(seed)
    const world = box(seed % 3 === 0)
    let twin: World | null = null
    let ids: number[] = []
    const gone: number[] = []
    const blocks = new Map<string, Solid>()
    /** Both games get the same call. */
    const both = <T>(call: (world: World) => T): T => {
      const answer = call(world)
      if (twin) assert.deepEqual(call(twin), answer)
      return answer
    }
    for (let turn = 0; turn < 60; turn++) {
      const what = d.next()
      if (what < 0.4) {
        for (let i = d.pick([1, 3, 30]); i > 0; i--) {
          const ball = placed(d)
          if (world.isFree(ball.at, ball.radius)) ids.push(both((one) => one.add(ball)))
        }
      } else if (what < 0.65) {
        const some = d.next() < 0.3 ? ids : ids.filter(() => d.next() < 0.3)
        for (const id of some) both((one) => one.remove(id))
        ids = ids.filter((id) => !some.includes(id))
        gone.push(...some)
      } else if (what < 0.75 && ids.length > 0) {
        const id = d.pick(ids)
        const { held } = world.ball(id)!
        both((one) => one.hold(id, !held))
      } else if (what < 0.8 && blocks.size > 0) {
        const id = [...blocks.keys()][0]!
        blocks.delete(id)
        both((one) => one.remove(id))
      } else if (what < 0.85) {
        const x = d.between(40, WIDE - 60)
        const shape = { is: 'block', corners: [[x, 60], [x + 20, 60], [x + 20, 80], [x, 80]], round: 1, bottom: -20, top: 20 } as const // prettier-ignore
        const pushed = solid(`block ${turn}`, shape, {
          motion: {
            is: 'pushed',
            at: [x + 10, 70, 0],
            mass: 2,
            brake: 1,
            within: [
              [4, 4],
              [WIDE - 4, 4],
              [WIDE - 4, WIDE - 4],
              [4, WIDE - 4],
            ],
          },
        })
        // Only where nothing is.
        if (world.isFree([x + 10, 70, 0], 25) && [...blocks.values()].every((one) => Math.abs(atOf(one) - x - 10) > 30)) {
          both((one) => one.put(pushed))
          blocks.set(pushed.id, pushed)
        }
      } else {
        // From now on, the twin is a game that was loaded.
        twin = box(seed % 3 === 0)
        for (const one of blocks.values()) twin.put(one)
        twin.load(JSON.parse(JSON.stringify(world.save())) as SavedWorld)
        loads++
      }
      for (let i = d.pick([1, 4, 12]); i > 0; i--) both((one) => one.step())
      if (twin) assert.deepEqual(twin.save(), world.save(), `seed ${seed}, turn ${turn}`)
      assert.equal(world.balls.length, ids.length)
      assert.ok(
        gone.every((id) => world.ball(id) === null),
        'an old id is nobody',
      )
    }
  }
  assert.ok(loads > 50, `${loads} loads`)
})

test('two balls that were about to meet when a step gave up, and are taken away then, meet nobody', () => {
  const world = createWorld({ gravity: [0, 0, 0], maxBalls: 4 })
  const solver = solverOf(world)
  const { maxEvents } = solver
  const ids = [world.add({ at: [0, 0, 0], velocity: [10, 0, 0] }), world.add({ at: [40, 0, 0] })]
  for (const x of [500, 600]) world.add({ at: [x, 0, 0] })
  solver.maxEvents = 0
  world.step()
  assert.equal(solver.stepsGivenUp, 1)
  solver.maxEvents = maxEvents
  for (const id of ids) world.remove(id)
  const { events } = solver
  world.step()
  assert.equal(solver.events, events)
})
