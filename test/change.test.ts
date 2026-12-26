// A ball gets another size: it comes out of what it touches, and never through a wall. The judge (watch.ts) has its own geometry. LONG=1 tries more.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Ball, BallSize, OwnValues, Shape, Solid, World, XYZ } from '../src/index.ts'
import { gapTo } from '../src/testing/reference.ts'
import { Watch, watchFor } from '../src/testing/watch.ts'
import { changeWatched } from './change-watched.ts'
import { KINDS, randomShape, WITHOUT_LOOPS } from './random-shapes.ts'
import {
  ballOf,
  dice,
  flipper,
  floor,
  near,
  open,
  post,
  R,
  run,
  SLOPE,
  sensor,
  solid,
  state,
  STEP,
  STILL,
  wall,
} from './support.ts'

const SCENES = process.env['LONG'] ? 4000 : 300
/** How deep a ball may lie after it grew, in mm. The solver says 0.01, and two geometries never agree to the last digit. */
const DEEP = 0.0105
/** The ball goes at most so many times as far as it grows. */
const FARTHEST = 3

type Dice = ReturnType<typeof dice>
const placeOf = ({ x, y, z }: Ball): XYZ => [x, y, z]
const byId = (physics: World, id: number): Ball => physics.balls.find((ball) => ball.id === id)!
const wayBetween = (a: XYZ, b: XYZ): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** Everything about the world, so that nothing can change unseen. */
const all = (physics: World): string => JSON.stringify([physics.save(), physics.balls])

function randomSolids(d: Dice, seed: number): Solid[] {
  const kinds = seed < SCENES ? WITHOUT_LOOPS : KINDS
  const count = d.pick([1, 3, 8])
  const some = Array.from({ length: count }, (_, i) => solid(`solid ${i}`, randomShape(d.pick(kinds), d).shape))
  return d.next() < 0.7 ? [floor(), ...some] : some
}

/** So many scenes come after the others, and have loops. */
const WITH_LOOPS = SCENES / 2

/** A place where a ball of this size is in nothing, but not far from something. */
function randomPlace(physics: World, d: Dice, radius: number, most: number): XYZ | null {
  for (let i = 0; i < 80; i++) {
    const at: XYZ = [d.between(-90, 90), d.between(-90, 90), d.pick([radius, d.between(radius, 70)])]
    const room = physics.room(at, radius)
    if (room >= 0 && room <= most) return at
  }
  return null
}

test('a ball that gets another size among random solids is in nothing afterwards, or nothing has changed', () => {
  let [grown, moved, refused] = [0, 0, 0]
  for (let seed = 0; seed < SCENES + WITH_LOOPS; seed++) {
    const d = dice(seed)
    const solids = randomSolids(d, seed)
    const physics = open(solids, d.pick([STILL, SLOPE]), 2)
    const radius = d.pick([d.between(0.5, 4), d.between(5, 20), R])
    const at = randomPlace(physics, d, radius, 3)
    if (!at) continue
    const spin: XYZ = [d.between(-2000, 2000), d.between(-2000, 2000), d.between(-2000, 2000)]
    const id = physics.add({ ...state(at, [d.between(-3, 3), d.between(-3, 3), 0], spin), radius })
    const watch = new Watch(physics)
    for (let i = 0; i < 6; i++) {
      assert.equal(watchFor(watch, 0.05), undefined, `scene ${seed}`)
      const [old, before] = [ballOf(physics), all(physics)]
      const to: BallSize = { radius: Math.max(0.5, old.radius * d.pick([d.between(0.3, 1), d.between(1, 1.1), d.between(1, 2.5)])), mass: d.between(0.1, 5) } // prettier-ignore
      assert.equal(changeWatched(physics, solids, id, to, DEEP), undefined, `scene ${seed}, change ${i}`)
      const now = ballOf(physics)
      // The new weight is always another one.
      if (now.mass === old.mass) {
        refused++
        assert.equal(all(physics), before, `scene ${seed}: it said no, but something has changed`)
        continue
      }
      const [way, growth] = [wayBetween(placeOf(old), placeOf(now)), now.radius - old.radius]
      assert.ok(near(now.radius, to.radius!, 1e-9) && near(now.mass, to.mass!, 1e-9))
      assert.ok(growth > 0 ? way <= FARTHEST * growth + 0.001 : way < 1e-9, `scene ${seed}: it went ${way} mm`)
      assert.deepEqual([now.vx, now.vy, now.vz], [old.vx, old.vy, old.vz], 'it keeps its speed')
      for (const axis of ['sx', 'sy', 'sz'] as const)
        assert.ok(near(now[axis] * now.radius, old[axis] * old.radius, 1e-6), 'what rolled goes on rolling')
      if (growth > 0) grown++
      if (way > 1e-9) moved++
    }
  }
  assert.ok(grown > SCENES && moved > SCENES / 2 && refused > SCENES / 50, `${grown} grew, ${moved} moved, ${refused} could not`)
})

test('it goes to the nearest free place: no place that is nearer and in reach is free', () => {
  let tried = 0
  for (let seed = 0; seed < SCENES + WITH_LOOPS; seed++) {
    const d = dice(seed + 1e6)
    const solids = randomSolids(d, seed)
    const physics = open(solids)
    const radius = d.pick([d.between(3, 20), R])
    // One that grows more can miss a nearer place, see growing.ts.
    const larger = radius * d.between(1.001, 1.5)
    const at = randomPlace(physics, d, radius, larger - radius)
    if (!at) continue
    const found = physics.fit(at, larger, radius)
    const farthest = found ? wayBetween(at, found) - 0.05 : FARTHEST * (larger - radius)
    const gaps = solids.map((one) => gapTo(one))
    const gap = (point: XYZ): number => Math.min(...gaps.map((one) => one(point)))
    if (found) assert.ok(gap(found) >= larger - DEEP, `seed ${seed}: it is ${larger - gap(found)} mm deep`)
    for (let i = 0; i < 300 && farthest > 0; i++) {
      const [way, far] = [d.direction(), farthest * Math.cbrt(d.next())]
      const there = (share: number): XYZ => [
        at[0] + way[0] * far * share,
        at[1] + way[1] * far * share,
        at[2] + way[2] * far * share,
      ]
      tried++
      if (gap(there(1)) < larger) continue
      const isInReach = Array.from({ length: 100 }, (_, k) => gap(there(k / 100)) >= radius).every(Boolean)
      assert.ok(!isInReach, `seed ${seed}: ${there(1)} is nearer than ${found}`)
    }
  }
  assert.ok(tried > 50 * SCENES, `only ${tried} places were tried`)
})

test('a ball beside a thin wall stays on its side, also in a corner and between two walls', () => {
  const thin = (path: [number, number][], id: string): Solid => solid(id, wall(path, 0.05, 0, 200))
  const corner = [thin([[0, -200], [0, 200]], 'left'), thin([[0, 0], [200, 0]], 'low')] // prettier-ignore
  for (const [radius, larger] of [
    [5, 6],
    [5, 20],
    [13.5, 40],
  ] as const) {
    // prettier-ignore
    const physics = open([floor(), ...corner])
    const at: XYZ = [radius + 0.05, radius + 0.05, radius]
    const id = physics.add({ ...state(at), radius })
    assert.equal(physics.change(id, { radius: larger }), true)
    const { x, y, z } = ballOf(physics)
    for (const [side, wanted] of [
      [x, larger + 0.05],
      [y, larger + 0.05],
      [z, larger],
    ] as const)
      // prettier-ignore
      assert.ok(near(side, wanted, 0.011), `${[x, y, z]}`)
  }
  const lane = open([floor(), thin([[0, -200], [0, 200]], 'left'), thin([[30, -200], [30, 200]], 'right')]) // prettier-ignore
  const id = lane.add(state([15, 0, R]))
  const before = all(lane)
  assert.equal(lane.change(id, { radius: 15 }), false, 'it is as wide as the lane without its walls')
  assert.equal(all(lane), before)
  assert.equal(lane.change(id, { radius: 14.9 }), true)
})

test('in a gate that it passes, a ball cannot grow, but it can shrink without moving, and then it goes on through the gate', () => {
  const gate = solid('gate', wall([[-100, 0], [100, 0]], 8), { decide: () => 'pass' }) // prettier-ignore
  const physics = open([floor(), gate])
  const id = physics.add(state([0, -30, R], [0, 2, 0]))
  while (ballOf(physics).y < 0) physics.step()
  const before = ballOf(physics)
  const saved = all(physics)
  assert.equal(physics.change(id, { radius: R + 0.1 }), false, 'it cannot grow while it passes')
  assert.equal(all(physics), saved)
  assert.equal(physics.change(id, { mass: 3 }), true, 'but get heavier')
  assert.equal(physics.change(id, { radius: 9 }), true)
  assert.deepEqual(placeOf(ballOf(physics)), placeOf(before))
  run(physics, 20)
  assert.ok(near(ballOf(physics).vy, 2, 0.05), `it goes on through the gate with ${ballOf(physics).vy} m/s`)
  assert.equal(physics.change(id, { radius: R }), true, 'it has left the gate')
})

test('another ball in its place stops a ball from growing, but not one that goes through it', () => {
  const physics = open([floor()], SLOPE, 3)
  const id = physics.add(state([0, 0, R]))
  const other = physics.add(state([2 * R + 1, 0, R]))
  const before = all(physics)
  assert.equal(physics.change(id, { radius: R + 2 }), false)
  assert.equal(all(physics), before)
  assert.equal(physics.change(id, { radius: R + 0.9 }), true)
  physics.hold(other, true)
  assert.equal(physics.change(id, { radius: R + 2 }), false, 'a held ball counts, too')
  physics.change(id, { ignores: [''] })
  assert.equal(physics.change(id, { radius: R + 2 }), true)
})

test('a held ball can grow and stays held', () => {
  const physics = open([floor(), solid('wall', wall([[-100, 20], [100, 20]], 5))], SLOPE, 2) // prettier-ignore
  const id = physics.add(state([0, 0, R]))
  physics.hold(id, true)
  assert.equal(physics.change(id, { radius: 18 }), true)
  const { held, y, z } = ballOf(physics)
  assert.ok(held && near(y, -3, 0.011) && near(z, 18, 0.011), `${y}, ${z}`)
  run(physics, 30)
  assert.deepEqual([ballOf(physics).y, ballOf(physics).z], [y, z])
  assert.equal(physics.hold(id, false), true)
})

test('moving solids count where they are now, for `change` but not for `fit`', () => {
  const arm = solid('arm', wall([[-60, 0], [60, 0]], 5), { motion: { is: 'turn', at: [0, 0, 0] } }) // prettier-ignore
  const carried = solid('carried', post(200, 0, 10), { motion: { is: 'carried', at: [200, 0, 0] } })
  const box = solid('box', { is: 'block', corners: [[-10, 290], [10, 290], [10, 310], [-10, 310]], round: 1, bottom: 0, top: 40 }, { motion: { is: 'pushed', at: [0, 300, 0], mass: 1, brake: 0.1, within: [[-300, 100], [300, 100], [300, 600], [-300, 600]] } }) // prettier-ignore
  const physics = open([floor(), arm, carried, box, flipper('bat', -300, 0, 1)], SLOPE, 1)
  for (let q = 2; q <= 90; q += 2) {
    physics.aim('arm', q)
    physics.carry('carried', { at: [200, q / 2], angle: 0 })
    physics.step()
  }
  const places: [string, XYZ, XYZ][] = [
    ['arm', [R + 5, 0, R], [23, 0, 18]],
    ['carried', [200, 45 + 10 + R, R], [200, 73, 18]],
    ['box', [11 + R, 300, R], [29, 300, 18]],
    ['bat', [-267.4, -15.2, 30 + R], [-267.4, -15.2, 48]],
  ]
  for (const [name, at, wanted] of places) {
    const before = all(physics)
    assert.deepEqual(physics.fit(at, 18, R), name === 'bat' ? at : physics.fit([400, 400, R], 18, R)!.map((x, i) => (i < 2 ? at[i]! : x))) // prettier-ignore
    assert.equal(all(physics), before)
    const id = physics.add(state(at))
    assert.equal(physics.change(id, { radius: 18 }), true, name)
    const now = placeOf(ballOf(physics))
    assert.ok(wayBetween(now, wanted) < 0.05, `${name}: ${now}`)
    physics.remove(id)
  }
})

test('`fit` counts only what never moves, without `except` and balls, and changes nothing', () => {
  const pillar = solid('pillar', post(0, 0, 10))
  const off = solid('off', post(100, 0, 10))
  const light = sensor('light', post(200, 0, 10))
  const physics = open([floor(), pillar, off, light], SLOPE, 2)
  physics.switch('off', false)
  physics.add(state([300, 0, R]))
  const before = all(physics)
  for (const x of [100, 200, 300]) assert.deepEqual(physics.fit([x, 0, R], R), [x, 0, R])
  assert.equal(physics.fit([0, 0, R], R), null, 'the pillar is there')
  assert.equal(physics.fit([0, 0, R], R, 1), null, 'and nobody knows the side of a ball inside of it')
  assert.deepEqual(physics.fit([0, 0, R], R, R, ['pillar']), [0, 0, R])
  assert.equal(physics.fit([0, 0, 5], R), null, 'the floor is there, and the ball did not grow')
  const [x, y, z] = physics.fit([0, 10 + R, R], 20, R)!
  assert.ok(near(x, 0, 0.05) && near(y, 30, 0.011) && near(z, 20, 0.011), `${[x, y, z]}`)
  assert.equal(all(physics), before)
})

test('wrong sizes and unknown balls stop with an error, and nothing changes', () => {
  const physics = open([floor()], SLOPE, 1)
  const id = physics.add(state([0, 0, R]))
  const before = all(physics)
  for (const wrong of [{ radius: 0.0135 }, { radius: 0 }, { radius: NaN }, { mass: 0 }, { mass: -1 }, { mass: Infinity }])
    assert.throws(() => physics.change(id, wrong), { code: 'bad-input', message: /^Ball 1: [^\n]+\nFix: / })
  assert.throws(() => physics.change(id, { radius: 20, bounce: 2 }), { code: 'bad-input' })
  assert.throws(() => physics.change(7, { radius: 20 }), { code: 'unknown-id' })
  // Without a solid, there would be room for it, but no question takes this radius.
  const empty = open()
  const alone = empty.add(state(STILL))
  for (const call of [() => empty.change(alone, { radius: 1e10 }), () => empty.add({ at: [0, 0, 0], radius: 1e10 })])
    assert.throws(call, { code: 'bad-input' })
  assert.throws(() => physics.fit([NaN, 0, R], R), { code: 'bad-input' })
  assert.throws(() => physics.fit([0, 0, R], 0), { code: 'bad-input' })
  assert.equal(all(physics), before)
})

test('a ball that rolls goes on rolling when it grows or shrinks', () => {
  for (const radius of [7, 13.6, 25]) {
    const physics = open([floor()], [0, 0, -9.81])
    const id = physics.add(state([-300, 0, R], [1, 0, 0], [0, (1000 / R) * (180 / Math.PI), 0]))
    run(physics, 10)
    assert.equal(physics.change(id, { radius }), true)
    run(physics, 60)
    const { vx, vz, z, sy } = ballOf(physics)
    assert.ok(near(vx, 1, 1e-6) && near(vz, 0, 0.05), `it rolls with ${vx} m/s`)
    assert.ok(near((sy * Math.PI * radius) / 180_000, vx, 1e-6))
    if (radius > R) assert.ok(near(z, radius, 0.01), `it lies at ${z}`)
  }
})

test('a save after a change goes on with the same bits', () => {
  const solids = [floor(), solid('wall', wall([[-200, 60], [200, 60]]))] // prettier-ignore
  const physics = open(solids, SLOPE, 1)
  const id = physics.add(state([0, 30, R], [0.5, 1, 0]))
  run(physics, 15)
  assert.equal(physics.change(id, { radius: 17, mass: 2 }), true)
  const other = open(solids, SLOPE, 1)
  other.load(JSON.parse(JSON.stringify(physics.save())) as ReturnType<World['save']>)
  for (const one of [physics, other]) run(one, Math.round(1 / STEP))
  assert.deepEqual(other.balls, physics.balls)
  assert.equal(byId(physics, id).radius, 17)
})

test('another mass or material does not lift a ball off the bend that it rolls along', () => {
  const bend = solid('bend', { is: 'arc', at: [0, 0], radius: 120, start: 0, sweep: 360, thick: 10, bottom: -50, top: 50 }, { kick: 2 }) // prettier-ignore
  const speedAfter = (speed: number, to: BallSize & OwnValues, steps = 100): number => {
    const physics = open([bend])
    const id = physics.add(state([0, R + 5 - 120, 0], [speed, 0, 0], [0, 0, (-speed / R) * 1000 * (180 / Math.PI)]))
    for (let step = 0; step < steps; step++) {
      physics.step()
      assert.deepEqual(physics.hits, [], `${speed} m/s, step ${step} with ${JSON.stringify(to)}`)
      if (step === 40) assert.ok(physics.change(id, to))
    }
    const { vx, vy } = ballOf(physics)
    return Math.hypot(vx, vy)
  }
  for (const speed of [1.5, 3, 5]) {
    const normal = speedAfter(speed, {})
    for (const same of [{ mass: 1 }, { radius: R }]) assert.equal(speedAfter(speed, same), normal)
    for (const to of [{ mass: 0.2 }, { mass: 5 }, { bounce: 0.3, grip: 0.9 }, { gravity: [1, 0, 0] as XYZ }])
      assert.ok(near(speedAfter(speed, to, 60), speed, 0.2), JSON.stringify(to))
  }
})

test('a third value changes nothing: only a 2D world has layers', () => {
  const physics = open([])
  const id = physics.add(state([0, 0, R]))
  ;(physics.change as (...all: unknown[]) => boolean)(id, {}, 52)
  assert.equal(byId(physics, id).z, R)
})

/** 3D games that use only two directions: no floor, walls that reach past the balls up and down, and gravity in the plane or none. A lane 30 mm wide between two walls that are 40 mm high. */
const LANE = [wall([[-100, 0], [100, 0]], 5, -20, 20), wall([[-100, 40], [100, 40]], 5, -20, 20)] // prettier-ignore

for (const [name, gravity] of [
  ['without gravity', STILL],
  ['seen from above, on a slope', [0, -1.11, 0]],
  ['seen from the side', [0, -9.81, 0]],
] as const)
  test(`without a floor, ${name}, a ball that grows stays in its plane, or has no room`, () => {
    const physics = open([solid('lane', LANE)], gravity, 3)
    const id = physics.add({ at: [0, 20, 0], radius: 13.5 })
    for (const radius of [16, 20, 30, 45]) {
      const before = all(physics)
      assert.equal(physics.change(id, { radius }), false, `a radius of ${radius} is too much for the lane`)
      assert.equal(all(physics), before)
      assert.equal(physics.fit([0, 20, 0], radius, 13.5), null)
      assert.equal(physics.isFree([0, 20, 0], radius, id), false)
      assert.ok(near(physics.room([0, 20, 0], radius, id), 15 - radius, 1e-9))
      assert.throws(() => physics.add({ at: [50, 20, 0], radius }), { code: 'place-taken' })
    }
    // With room to one side, it goes there, and only there.
    physics.place(id, { at: [0, 60, 0] })
    assert.equal(physics.change(id, { radius: 30 }), true)
    const { x, y, z } = byId(physics, id)
    assert.ok(x === 0 && near(y, 75, 0.011) && z === 0, `${[x, y, z]}`)
    assert.throws(() => physics.place(id, { at: [0, 20, 0] }), { code: 'place-taken' })
  })

test('without a floor, a ball that grows among random walls never leaves its plane', () => {
  let [grown, refused] = [0, 0]
  for (let seed = 0; seed < SCENES * 3; seed++) {
    const d = dice(seed + 2e6)
    const height = d.pick([0, 100, -7.3])
    const some = Array.from({ length: d.pick([2, 4, 7]) }, () => {
      const [x, y] = [d.between(-45, 45), d.between(-45, 45)]
      const long = d.between(0, 60)
      const [a, b] = d.direction()
      return wall([[x - a * long, y - b * long], [x + a * long, y + b * long]], d.between(0.5, 6), height - d.between(1, 30), height + d.between(1, 30)) // prettier-ignore
    })
    const [a, b] = [d.between(15, 50), d.between(15, 50)]
    if (seed % 2)
      some.push(
        wall(
          [
            [-a, -b],
            [a, -b],
            [a, b],
            [-a, b],
            [-a, -b],
          ],
          2,
          height - 20,
          height + 20,
        ),
      ) // a room
    const physics = open([solid('walls', some)], d.pick([STILL, [0, -9.81, 0]] as const))
    const radius = d.between(3, 14)
    if (!physics.isFree([0, 0, height], radius)) continue
    const id = physics.add({ at: [0, 0, height], radius })
    const { z } = byId(physics, id)
    if (physics.change(id, { radius: radius * d.between(1.01, 4) })) grown++
    else refused++
    const now = byId(physics, id)
    assert.ok(near(now.z, z, 1e-12), `seed ${seed}: from ${z} to ${now.z}`)
    assert.ok(physics.room([now.x, now.y, now.z], now.radius) > -DEEP, `seed ${seed}`)
  }
  assert.ok(grown > SCENES && refused > SCENES / 5, `${grown} grew, ${refused} could not`)
})

test('on a table, a ball that grows can be lifted onto low walls, and never comes to their other side', () => {
  const low = (top: number): Shape[] => [wall([[-100, 0], [100, 0]], 5, 0, top), wall([[-100, 40], [100, 40]], 5, 0, top)] // prettier-ignore
  for (const [top, wanted] of [
    [10, true],
    [40, false],
  ] as const) {
    const physics = open([floor(), solid('lane', low(top))], SLOPE)
    const id = physics.add({ at: [0, 20, 13.5] })
    assert.equal(physics.change(id, { radius: 30 }), wanted, `walls of ${top} mm`)
    const { x, y, z } = byId(physics, id)
    assert.ok(near(x, 0, 0.011) && near(y, 20, 0.011), `${[x, y, z]}`)
    if (wanted) assert.ok(near(z, top + Math.sqrt(30 * 30 - 15 * 15), 0.02), `${z}`)
  }
})
