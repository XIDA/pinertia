// What does a ball hit on this way? The answer must be what the ball really does, and the question must change nothing.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, World, SavedWorld, Solid, XYZ } from '../src/index.ts'
import { ballOf, dice, flipper, floor, isPut, near, open, post, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'
import type { Part, SolverWorld } from '../src/solver/world.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { box, LEVEL, pushed, round } from './pushed-shapes.ts'
import { KINDS, randomShape, WITHOUT_LOOPS } from './random-shapes.ts'

/** In mm. The search goes on by at least this much in each round, so the question or the real hit may be so far behind the surface. */
const LEAST_WAY = 1e-3

const far = (a: XYZ, b: XYZ): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

test('it tells the solid, the place, and the share of the way', () => {
  const physics = open([floor(), solid('post', post(100, 0, 10))], SLOPE)
  const ahead = physics.ahead([0, 0, R], [200, 0, 0], R)!
  assert.equal(ahead.solid, 'post')
  assert.equal(ahead.ball, null)
  assert.ok(near(ahead.share, (90 - R) / 200, 1e-6), `${ahead.share}`)
  assert.ok(far(ahead.at, [90 - R, 0, R]) < 1e-4 && far(ahead.place, [90, 0, R]) < 1e-4 && far(ahead.away, [-1, 0, 0]) < 1e-6)
  assert.equal(physics.ahead([0, 0, R], [50, 0, 0], R), null, 'it does not come so far')
  assert.equal(physics.ahead([0, 0, R], [-200, 0, 0], R), null, 'the floor on which it lies is not in its way')
  assert.equal(physics.ahead([0, 0, R], [0, 0, -1], R)!.share, 0, 'it lies there already')
  assert.equal(physics.ahead([0, 0, R], [0, 0, 0], R), null, 'no way at all')
})

test('it sees a pushed solid where it is now, and nothing where it was or while it is off', () => {
  const physics = open([pushed('crate', [100, 0], box(-20, -20, 20, 20), { r: 5, to: 40 })], LEVEL)
  const look = (y = 0, z = R) => physics.ahead([0, y, z], [200, 0, 0], R)
  const ahead = look()!
  assert.equal(ahead.solid, 'crate')
  assert.ok(near(ahead.share, (75 - R) / 200, 1e-6), `${ahead.share}`)
  assert.ok(far(ahead.place, [75, 0, R]) < 1e-3 && far(ahead.away, [-1, 0, 0]) < 1e-6)
  assert.equal(look(0, 40 + R + 0.01), null, 'it flies over it')
  assert.equal(physics.ahead([75 - R, 0, R], [200, 0, 0], R)!.share, 0, 'it touches it already')
  physics.push('crate', [0, 2, 0])
  for (let i = 0; i < 30; i++) physics.step()
  assert.equal(look(), null, 'it is no longer there')
  assert.equal(look(physics.where('crate').at[1])!.solid, 'crate')
  physics.switch('crate', false)
  assert.equal(look(physics.where('crate').at[1]), null, 'it is off')
})

test('a ball that flies there really hits the same solid at the same moment', () => {
  let hits = 0
  let crates = 0
  for (let seed = 0; seed < 900; seed++) {
    const d = dice(seed)
    const kinds = seed < 600 ? WITHOUT_LOOPS : KINDS
    const shapes = Array.from({ length: 6 }, () => randomShape(d.pick(kinds), d))
    const solids: Solid[] = shapes.map(({ shape }, i) => solid(`s${i}`, shape))
    // Moving ones stand still here. `ahead` takes them as they stand now.
    solids.push(flipper('bat', 40, 40, 1), solid('gate', wall([[-60, 60], [-60, 100]], 3), { motion: { is: 'slide', along: [0, 0, 1] } })) // prettier-ignore
    // `hits` tells only the fastest hit of a side in a step. `decide` is asked at each one, so it knows the first.
    let asked: Hit | null = null
    const decide = (hit: Hit): 'bounce' => ((asked ??= hit), 'bounce')
    const physics = open(
      solids.map((one) => ({ ...one, decide })),
      STILL,
      3,
    )
    // It may not start inside of another solid, or near a bend.
    const crate = pushed('crate', [-60, -30], round(5, 25), { from: 0, to: 35, more: { decide } })
    let hasCrate = false
    try {
      hasCrate = isPut(physics, crate)
    } catch (error) {
      if (!(error as Error).message.includes('against a bend')) throw error
    }
    const other: XYZ = [d.between(-80, 80), d.between(-80, 80), d.between(0, 60)]
    if (physics.isFree(other, R)) physics.hold(physics.add(state(other)), seed % 2 === 0)
    const from: XYZ = [d.between(-250, 250), d.between(-250, 250), d.between(-60, 120)]
    if (!physics.isFree(from, R)) continue
    const to: XYZ = hasCrate && seed % 3 === 0 ? [-60, -30, 20] : d.pick(shapes).spot()
    const speed = d.between(1, 20)
    const length = far(from, to)
    const velocity = to.map((x, i) => ((x - from[i]!) / length) * speed) as unknown as XYZ
    const steps = Math.ceil(((length / speed / 1000) * 1.5) / STEP)
    const by = velocity.map((v) => v * 1000 * steps * STEP) as unknown as XYZ

    const ball = physics.add(state(from, velocity))
    const ahead = physics.ahead(from, by, R, ball)
    let seen: { with: string | number; at: number; place: XYZ } | null = null
    for (let i = 0; i < steps && !seen; i++) {
      physics.step()
      const hit = asked as Hit | null
      const met = physics.ballHits.find((one) => one.ball === ball || one.other === ball)
      if (hit && !(met && met.after < hit.after)) seen = { with: hit.solid, at: (i * STEP + hit.after) / (steps * STEP), place: hit.place }
      else if (met) seen = { with: met.ball === ball ? met.other : met.ball, at: (i * STEP + met.after) / (steps * STEP), place: met.place } // prettier-ignore
    }
    const what = `scene ${seed}: ${JSON.stringify(ahead)}, really ${JSON.stringify(seen)}`
    assert.equal(ahead ? (ahead.solid ?? ahead.ball) : null, seen && seen.with, what)
    if (!ahead || !seen) continue
    hits++
    if (seen.with === 'crate') crates++
    assert.ok(Math.abs(ahead.share - seen.at) * length < LEAST_WAY, what)
    // The place goes along with the ball, and once more with how deep the ball is.
    assert.ok(far(ahead.place, seen.place) < 2 * LEAST_WAY, what)
  }
  assert.ok(hits > 250 && crates > 20, `only ${hits} hits, and ${crates} of them with the pushed solid`)
})

test('what the ball passes now, a sensor, a solid that is off, and the ball itself are not in the way', () => {
  const across = (x: number, more: Partial<Solid> = {}): Solid => solid(`at${x}`, wall([[x, -50], [x, 50]], 3), more) // prettier-ignore
  const physics = open([{ id: 'eye', sensor: true, shapes: across(40).shapes }, across(80), across(120), across(200)], STILL, 2)
  const ball = physics.add(state([0, 0, R]))
  physics.switch('at80', false)
  const ahead = (but?: number) => physics.ahead([0, 0, R], [500, 0, 0], R, but)
  assert.equal(ahead(ball)!.solid, 'at120')
  assert.equal(physics.ahead([-60, 0, R], [500, 0, 0], R)!.ball, ball)
  const other = physics.add(state([90, 0, R]))
  assert.deepEqual([ahead(ball)!.ball, ahead(ball)!.solid], [other, null])
  assert.ok(near(ahead(ball)!.at[0], 90 - 2 * R, 1e-4))
})

/** A table on which much happens. */
function busy(seed: number): World {
  const d = dice(seed)
  const walls = solid('room', wall([[-160, -60], [160, -60], [160, 300], [-160, 300], [-160, -60]], 5, 0, 200)) // prettier-ignore
  const pusher = solid('pusher', wall([[-150, -40], [150, -40]], 5), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const physics = open([floor(), walls, flipper('bat', -60, 60, 1), pusher], SLOPE, 6)
  for (let i = 0; i < 6; i++) physics.add(state([-120 + i * 45, 200 + (i % 2) * 40, R], [d.between(-2, 2), d.between(-2, 2), 0]))
  return physics
}
function play(physics: World, step: number): void {
  physics.power('bat', step % 90 < 30)
  physics.aim('pusher', 60 - 60 * Math.cos((step * Math.PI) / 120))
  physics.step()
}

test('the question changes nothing, not one bit, and it works directly after a game is loaded', () => {
  for (let seed = 0; seed < 10; seed++) {
    const [asks, plain] = [busy(seed), busy(seed)]
    const d = dice(seed + 100)
    for (let step = 0; step < 240; step++) {
      for (const { id, x, y, z, radius } of asks.balls) asks.ahead([x, y, z], [d.between(-300, 300), d.between(-300, 300), 0], radius, id) // prettier-ignore
      for (const physics of [asks, plain]) play(physics, step)
      assert.deepEqual([asks.balls, asks.hits, asks.ballHits], [plain.balls, plain.hits, plain.ballHits], `${seed}, step ${step}`)
      if (step !== 120) continue
      const saved = JSON.parse(JSON.stringify(asks.save())) as SavedWorld
      assert.deepEqual(saved, JSON.parse(JSON.stringify(plain.save())))
      const loaded = busy(seed + 1)
      loaded.load(saved)
      const { x, y, z } = ballOf(asks)
      assert.deepEqual(loaded.ahead([x, y, z], [0, 400, 0], R, 1), asks.ahead([x, y, z], [0, 400, 0], R, 1))
    }
  }
})

test('it looks only at what is near the way', () => {
  const posts = Array.from({ length: 400 }, (_, i) => {
    const at = [(i % 20) * 60, Math.floor(i / 20) * 60] as const
    return solid(`post${i}`, post(...at, 8), i % 2 ? {} : { motion: { is: 'carried', at: [...at, 0] } })
  })
  const physics = open(posts, STILL)
  const { solver } = physics as RunningWorld as unknown as { solver: SolverWorld }
  const seen = new Set<Part>()
  const { parts } = solver
  // Who only reads its box does not look at it.
  const watched = (part: Part): Part =>
    new Proxy(part, {
      get(real, key) {
        if (!/^(m(in|ax)[XYZ]|mover)$/.test(String(key))) seen.add(real)
        return Reflect.get(real, key) as unknown
      },
    })
  solver.parts = parts.map(watched)
  assert.equal(physics.ahead([30, 30, 0], [60, 0, 0], R), null)
  assert.equal(physics.ahead([30, 0, 0], [60, 0, 0], R)!.solid, 'post1')
  assert.ok(seen.size > 0 && seen.size < 20, `${seen.size} of ${parts.length} parts`)
})

test('a way of 20 m through a round room, and wrong questions', () => {
  const ring = solid('ring', { is: 'arc', at: [0, 0], radius: 10_000, start: 0, sweep: 360, thick: 10, bottom: 0, top: 40 })
  const physics = open([ring])
  const ahead = physics.ahead([-9900, 3, 20], [20_000, 0, 0], R)!
  assert.equal(ahead.solid, 'ring')
  assert.ok(near(Math.hypot(ahead.at[0], ahead.at[1]), 10_000 - 5 - R, 1e-3))
  assert.throws(() => physics.ahead([0, 0, NaN], [1, 0, 0], R), /Fix:/)
  assert.throws(() => physics.ahead([0, 0, 0], [1, 0] as unknown as XYZ, R), /Fix:/)
  assert.throws(() => physics.ahead([0, 0, 0], [1, 0, 0], 0), /Fix:/)
  assert.throws(() => physics.ahead([0, 0, 0], [1, 0, 0], R, 77), /Fix:/)
})
