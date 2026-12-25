// Balls that go through each other: nothing between them happens, and when it ends, nobody is locked in or shot away.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { OwnValues, World, Ball, SavedWorld, XYZ } from '../src/index.ts'
import { dice, floor, near, open, post, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const SECOND = Math.round(1 / STEP)
const LEVEL: XYZ = [0, 0, -9.81]
type More = OwnValues & { readonly tag?: string }

const byId = (physics: World, id: number): Ball => physics.balls.find((ball) => ball.id === id)!
const apart = (a: Ball, b: Ball): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Two balls that fly toward each other. Did they meet? */
function meet(a: More, b: More): boolean {
  const physics = open([], STILL, 2)
  const first = physics.add({ ...state([-40, 0, 0], [1, 0, 0]), ...a })
  physics.add({ ...state([40, 0, 0], [-1, 0, 0]), ...b })
  let hits = 0
  for (let step = 0; step < SECOND / 8; step++) {
    physics.step()
    hits += physics.ballHits.length
  }
  const isStraight = byId(physics, first).vx === 1
  assert.equal(isStraight, hits === 0)
  return hits > 0
}

test('one of the two is enough, and a ball without a tag has the tag ""', () => {
  assert.equal(meet({}, {}), true)
  assert.equal(meet({ tag: 'ghost' }, {}), true, 'a tag alone changes nothing')
  assert.equal(meet({ tag: 'ghost', ignores: [''] }, {}), false)
  assert.equal(meet({}, { ignores: ['ghost'] }), true)
  assert.equal(meet({ tag: 'ghost' }, { ignores: ['ghost'] }), false)
  assert.equal(meet({ tag: 'shot', ignores: ['shot'] }, { tag: 'shot', ignores: ['shot'] }), false)
  assert.equal(meet({ tag: 'shot', ignores: ['shot'] }, {}), true)
})

test('the balls of two players on one table play as each group alone', () => {
  let hits = 0
  for (let seed = 0; seed < 40; seed++) {
    const { between } = dice(seed)
    const solids = [
      floor(),
      solid('room', wall([[-120, -60], [120, -60], [120, 200], [-120, 200], [-120, -60]], 5, 0, 200)), // prettier-ignore
      solid('post', post(between(-40, 40), between(60, 100), 10), { bounce: 0.8 }),
    ]
    const [both, one, two] = [open(solids, SLOPE, 6), open(solids, SLOPE, 3), open(solids, SLOPE, 3)]
    const groups = [
      { alone: one, more: { tag: 'one', ignores: ['two'] } },
      { alone: two, more: { tag: 'two' } },
    ]
    const pairs: { alone: World; there: number; here: number }[] = []
    for (let i = 0; i < 3; i++)
      for (const { alone, more } of groups) {
        const at: XYZ = [-80 + i * 60 + between(-10, 10), 150 + between(-10, 10), R + between(0, 30)]
        const ball = state(at, [between(-2, 2), between(-2, 2), 0])
        pairs.push({ alone, there: alone.add(ball), here: both.add({ ...ball, ...more }) })
      }
    for (let step = 0; step < SECOND / 3; step++) {
      for (const physics of [both, one, two]) physics.step()
      hits += both.ballHits.length
      assert.equal(both.ballHits.length, one.ballHits.length + two.ballHits.length, `scene ${seed}, step ${step}`)
      // Not the same bits: the hits of the others cut the step into other pieces, and a jam is solved for all balls at once, to 0.001 mm/s.
      for (const { alone, there, here } of pairs)
        assert.ok(apart(byId(alone, there), byId(both, here)) < 1e-3, `scene ${seed}, step ${step}`)
    }
  }
  assert.ok(hits > 50, `only ${hits} hits`)
})

test('a ball that lies on another one falls through as soon as they ignore each other', () => {
  const physics = open([floor()], LEVEL, 2)
  const low = physics.add(state([0, 0, R]))
  physics.hold(low, true)
  const high = physics.add(state([0, 0, 3 * R]))
  for (let step = 0; step < 50; step++) physics.step()
  assert.ok(near(byId(physics, high).z, 3 * R, 1e-3))
  physics.change(high, { ignores: [''] })
  for (let step = 0; step < SECOND; step++) physics.step()
  assert.ok(near(byId(physics, high).z, R, 1e-2), `${byId(physics, high).z}`)
  assert.equal(physics.hold(low, false), true, 'it can be let go, although the other one is in its place')
  physics.step()
  assert.ok(apart(byId(physics, low), byId(physics, high)) < 0.1)
})

test('if it ends while they are inside of each other, they go on until they are apart, also after a load', () => {
  for (const end of ['ignores', 'tag'] as const) {
    const physics = open([], STILL, 2)
    const ghost = physics.add({ ...state([-40, 0, 0], [1, 0, 0]), ignores: ['still'] })
    const still = physics.add({ ...state([0, 0, 0]), tag: 'still' })
    while (byId(physics, ghost).x < -5) physics.step()
    if (end === 'tag') physics.change(still, { tag: '' })
    else physics.change(ghost, { ignores: [] })
    const loaded = open([], STILL, 2)
    loaded.load(JSON.parse(JSON.stringify(physics.save())) as SavedWorld)
    for (const one of [physics, loaded]) {
      assert.equal(one.isFree([10, 0, 0], R, ghost), true, 'it still goes through')
      while (byId(one, ghost).x < 40) {
        one.step()
        assert.deepEqual([byId(one, ghost).vx, byId(one, still).x, one.ballHits.length], [1, 0, 0])
      }
      assert.equal(one.isFree([10, 0, 0], R, ghost), false, 'they are apart, so it counts again')
      one.push(ghost, [-2, 0, 0])
      for (let step = 0; step < SECOND / 24; step++) one.step()
      assert.ok(byId(one, still).vx < -0.5, 'now they meet')
    }
    assert.deepEqual(loaded.balls, physics.balls)
  }
})

test('two that lie still in each other when it ends stay so, without a push, until something moves one of them away', () => {
  const physics = open([], STILL, 2)
  const one = physics.add({ ...state([0, 0, 0]), tag: 'ghost', ignores: ['still'] })
  const other = physics.add({ ...state([5, 0, 0]), tag: 'still' })
  assert.equal(physics.change(one, { tag: 'still', ignores: ['ghost'] }), true)
  for (let step = 0; step < SECOND; step++) {
    physics.step()
    assert.deepEqual([byId(physics, one).x, byId(physics, other).x, physics.strained, physics.ballHits.length], [0, 5, null, 0])
  }
  physics.push(one, [-1, 0, 0])
  while (byId(physics, one).x > -50) physics.step()
  physics.push(one, [3, 0, 0])
  while (physics.ballHits.length === 0 && byId(physics, one).x < 50) physics.step()
  assert.equal(physics.ballHits.length, 1, 'they were apart, so they meet again')
})

test('every question knows it: a free place, a new ball, a growing one, and what is ahead', () => {
  const physics = open([floor()], LEVEL, 3)
  const steel = physics.add(state([0, 0, R]))
  assert.throws(() => physics.add(state([10, 0, R])), /ball 1 is there/)
  const ghost = physics.add({ ...state([10, 0, R]), tag: 'ghost', ignores: [''] })
  assert.throws(() => physics.add({ ...state([10, 0, R]), tag: 'ghost', ignores: [''] }), /ball 2 is there/)
  assert.equal(physics.ahead([-100, 0, R], [200, 0, 0], R)!.ball, steel)
  physics.place(ghost, state([5, 0, R]))
  assert.equal(physics.isFree([0, 0, R], R, ghost), true)
  assert.equal(physics.isFree([0, 0, R], R), false)
  assert.equal(physics.change(ghost, { radius: 18 }), true)
  physics.place(ghost, state([-100, 0, 18]))
  assert.equal(physics.ahead([-100, 0, 18], [200, 0, 0], 18, ghost), null)
  assert.equal(physics.ahead([0, 0, R], [-200, 0, 0], R, steel), null)

  // A new ball in the place of a ghost is none.
  physics.remove(ghost)
  const next = physics.add(state([-50, 0, R], [2, 0, 0]))
  assert.deepEqual(byId(physics, next).ignores, [])
  let hits = 0
  for (let step = 0; step < SECOND / 8; step++) {
    physics.step()
    hits += physics.ballHits.length
  }
  assert.ok(hits > 0)
})

test('whoever comes, goes, and changes: each ball goes through exactly those that it should, in the order of their places', () => {
  const d = dice(8)
  for (let game = 0; game < 40; game++) {
    let physics = open([], STILL, 8)
    const { solver } = physics as unknown as { solver: { balls: { through: number[] }[] } }
    const wanted = new Map<string, boolean>()
    let list = solver
    for (let i = 0; i < 40; i++) {
      const { balls } = physics
      const own = { tag: d.pick(['', 'a', 'b']), ignores: d.pick([[], [''], ['a'], ['a', 'b']]) }
      const what = d.next()
      if (balls.length < 8 && what < 0.4) {
        const at: XYZ = [d.between(-60, 60), 0, 0]
        if (
          balls.every(
            (other) => own.ignores.includes(other.tag) || other.ignores.includes(own.tag) || Math.abs(other.x - at[0]) > 2 * R,
          )
        )
          physics.add({ at, ...own })
      } else if (balls.length > 0 && what < 0.5) physics.remove(d.pick(balls).id)
      else if (balls.length > 0 && what < 0.8) physics.change(d.pick(balls).id, own)
      else if (what < 0.9) {
        const next = open([], STILL, 8)
        next.load(JSON.parse(JSON.stringify(physics.save())) as SavedWorld)
        physics = next
        list = (next as unknown as { solver: typeof solver }).solver
      } else for (const { id } of balls) physics.push(id, [d.between(-2, 2), 0, 0])
      if (what >= 0.9) physics.step()
      const { names } = (physics as unknown as { ballList: { names: ({ id: number } | null)[] } }).ballList
      const placeOf = new Map(names.flatMap((one, place) => (one ? [[place, byId(physics, one.id)] as const] : [])))
      const now = new Map<string, boolean>()
      list.balls.forEach(({ through }, a) => {
        assert.deepEqual(
          through,
          [...new Set(through)].sort((x, y) => x - y),
          'in order, and each one once',
        )
        for (const [b, other] of placeOf) {
          const ball = placeOf.get(a)
          if (!ball || a === b) continue
          const key = `${ball.id} ${other.id}`
          const ignores = ball.ignores.includes(other.tag) || other.ignores.includes(ball.tag)
          now.set(key, ignores || (wanted.get(key) === true && apart(ball, other) < 2 * R - 1e-3))
          assert.equal(through.includes(b), now.get(key), `game ${game}, ${i}: ${key}`)
        }
        if (!placeOf.has(a)) assert.deepEqual(through, [])
      })
      wanted.clear()
      for (const [key, value] of now) wanted.set(key, value)
    }
  }
})

test('a step asks nobody whether two balls still ignore each other, however many do', () => {
  const physics = open([floor()], LEVEL, 100)
  for (let i = 0; i < 60; i++) physics.add({ ...state([(i % 10) * 40 - 200, Math.floor(i / 10) * 40, R]), ignores: [''] })
  const { ballList } = physics as unknown as { ballList: { names: { ignores: readonly string[] }[] } }
  let asked = 0
  for (const names of ballList.names) {
    const { ignores } = names
    Object.defineProperty(names, 'ignores', { get: () => (asked++, ignores) })
  }
  for (let step = 0; step < 10; step++) physics.step()
  assert.equal(asked, 0)
})

test('the list is copied, and a wrong one is refused', () => {
  const own = open([floor()], SLOPE, 1)
  const mine = ['a']
  const ball = own.add({ ...state([0, 0, R]), ignores: mine })
  mine.push('b')
  assert.deepEqual(byId(own, ball).ignores, ['a'])
  for (const wrong of ['a', [1], null]) {
    assert.throws(() => own.change(ball, { ignores: wrong as unknown as string[] }), /Fix:/)
    assert.deepEqual(byId(own, ball).ignores, ['a'])
  }
})
