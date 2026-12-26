// Filled solids: a `block` that stands still or slides, also with dents. No ball gets into it, at any speed, and nothing starts inside of it.
// Only a world without heights takes one, because it has no lid.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Motion, type Sensor, type Shape, type Solid, type World, type XY, type XYZ } from '../src/index.ts'
import { gapTo } from '../src/testing/reference.ts'
import { Watch } from '../src/testing/watch.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { box, MANY, pushed, round, WIDE } from './pushed-shapes.ts'
import { crossed, dice, near, open, post, run, sensor, solid, STILL, wall } from './support.ts'

/** A world whose balls all have one height. */
function filled(solids: readonly (Solid | Sensor)[] = [], gravity: XYZ = STILL): World {
  const world = new RunningWorld({}, (ball) => ball)
  world.gravity = gravity
  for (const one of solids) world.put(one)
  return world
}
const block = (corners: readonly XY[], r = 1): Shape => ({ is: 'block', corners, round: r, bottom: -40, top: 40 })
const at = (x: number, y: number): XYZ => [x, y, 0]

/** An L, a U whose dent is as wide as a ball, a star, and a comb. */
const L: readonly XY[] = [[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]] // prettier-ignore
const U: readonly XY[] = [[0, 0], [90, 0], [90, 80], [60, 80], [60, 30], [30, 30], [30, 80], [0, 80]] // prettier-ignore
const star = (points: number, far: number, close: number): XY[] =>
  Array.from({ length: points * 2 }, (_, i): XY => {
    const angle = 0.2 + (i * Math.PI) / points
    const r = i % 2 ? close : far
    return [r * Math.cos(angle), r * Math.sin(angle)]
  })

/** Outlines that cross themselves: a star of one line, an eight, one whose end runs a hair over its start, as in a drawing, and one with a side through a corner. */
const STAR = [0, 2, 4, 1, 3].map((i) => round(5, 90)[i]!)
const EIGHT: readonly XY[] = [[-90, -60], [90, 60], [90, -60], [-90, 60]] // prettier-ignore
const HAIR: readonly XY[] = [[0, 0], [100, 0], [100, 100], [0, 100], [-0.02, 50], [0.02, -0.02]] // prettier-ignore
const THROUGH_A_CORNER: readonly XY[] = [[0, 0], [100, 0], [100, 100], [50, 0], [0, 100]] // prettier-ignore
const CROSSED = [STAR, EIGHT, HAIR, THROUGH_A_CORNER]

/** How often an outline runs around a point: the sum of all angles under which its sides are seen from there. */
const roundsAbout = (corners: readonly XY[], x: number, y: number): number =>
  Math.round(
    corners.reduce((sum, [ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % corners.length]!
      const [ux, uy, vx, vy] = [ax - x, ay - y, bx - x, by - y]
      return sum + Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    }, 0) /
      (2 * Math.PI),
  )

test('a block fills its whole area, also with dents, and a dent is free', () => {
  const world = filled([solid('it', block(L))])
  for (const place of [at(20, 20), at(80, 20), at(20, 80), at(50, 20)]) {
    assert.equal(world.isFree(place, 1), false, place.join())
    assert.ok(world.room(place, 1) < 0)
    assert.throws(() => world.add({ at: place, radius: 1 }), { code: 'place-taken' })
  }
  assert.equal(world.isFree(at(70, 70), 13.5), true, 'the dent')
  assert.ok(near(world.room(at(70, 70), 13.5), 30 - 1 - 13.5, 1e-9))
  const ball = world.add({ at: at(70, 70), radius: 13.5 })
  assert.throws(() => world.place(ball, { at: at(20, 20) }), { code: 'place-taken' })
  assert.equal(world.fit(at(20, 20), 5, 1), null)
  assert.deepEqual(world.touching(ball), [])
})

test('a block may cross itself: it fills all that its outline runs around, so a star has no hole, and an eight has two sides', () => {
  const d = dice(3)
  for (const corners of CROSSED)
    for (const run of [corners, [...corners].reverse()]) {
      const world = filled([solid('it', block(run, 0.01))])
      const gap = gapTo(solid('it', block(run, 0.01)))
      let inside = 0
      for (let i = 0; i < 2000; i++) {
        const [x, y] = [d.between(-110, 110), d.between(-110, 110)]
        const isIn = roundsAbout(corners, x, y) !== 0
        if (isIn) inside++
        const room = world.room(at(x, y), 0.5)
        assert.ok(near(room, gap([x, y, 0]) - 0.5, 1e-9))
        assert.ok(isIn ? room < -0.5 : room > -0.52, `${x}, ${y}: ${room}`)
      }
      assert.ok(inside > 200, `${inside}`)
    }
  assert.equal(roundsAbout(STAR, 0, 0), 2)
  assert.ok(filled([solid('it', block(STAR))]).room(at(0, 0), 1) < -20, 'the middle of the star')
})

test('`put` and `switch` refuse a block over a ball, also one that lies deep inside of it', () => {
  const world = filled()
  world.add({ at: at(50, 20), radius: 1 })
  const big = solid('it', block([[0, 0], [100, 0], [100, 40], [0, 40]])) // prettier-ignore
  assert.throws(() => world.put(big), { code: 'place-taken' })
  assert.deepEqual(world.solids, [])
  world.remove(1)
  world.put(big)
  world.switch('it', false)
  world.add({ at: at(50, 20), radius: 1 })
  assert.equal(world.switch('it', true), false)
  assert.equal(world.isOn('it'), false)
})

test('nothing pushed starts inside of a block, and no block around something pushed', () => {
  const big = solid('it', block(box(-100, -100, 100, 100)))
  const crate = pushed('crate', [0, 0], box(-10, -10, 10, 10), { from: -5, to: 5 })
  assert.throws(() => filled([big]).put(crate), /starts inside of it/)
  assert.throws(() => filled([crate]).put(big), /starts inside of crate/)
  const world = filled([big])
  world.switch('it', false)
  world.put(crate)
  assert.equal(world.switch('it', true), false)
  // In the dent of a U, there is room.
  const around = [[-50, -50], [50, -50], [50, 50], [30, 50], [30, -30], [-30, -30], [-30, 50], [-50, 50]] as const // prettier-ignore
  filled([solid('it', block(around)), crate])
  // One above the other never meet.
  filled([solid('it', { ...block(box(-100, -100, 100, 100)), bottom: 50, top: 90 } as Shape), crate])
})

test('no ball gets into a block at any speed, and the outline is that of a wall as thick as its rounding', () => {
  let hits = 0
  for (let seed = 0; seed < 60 * MANY; seed++) {
    const d = dice(seed)
    const corners = d.pick([L, U, star(5, 90, d.between(15, 60)), round(d.pick([3, 7]), 60), ...CROSSED])
    const r = d.pick([0.001, 0.05, 1, 6])
    const more = { bounce: d.pick([0, 0.5, 1]), grip: 0.3 }
    const outline = box(-200, -200, 250, 250)
    const edge = solid('edge', wall([...outline, outline[0]!], 4, -40, 40), { bounce: 1, grip: 0 })
    const pull: XYZ = d.pick([STILL, [d.between(-50, 50), d.between(-50, 50), 0]])
    const world = filled([edge, solid('it', block(corners, r), more)], pull)
    const same = open([edge, solid('it', wall([...corners, corners[0]!], r, -40, 40), more)], pull, 9)
    const gap = gapTo(solid('it', block(corners, r)))
    for (let i = 0; i < 6; i++) {
      const place = at(d.between(-190, 240), d.between(-190, 240))
      const radius = d.pick([0.5, 5, 13.5])
      if (!world.isFree(place, radius)) continue
      const ball = {
        at: place,
        radius,
        velocity: [d.between(-1, 1) * 10 ** d.between(0, 4), d.between(-1, 1) * 10 ** d.between(0, 4), 0] as XYZ,
      }
      world.add(ball)
      same.add(ball)
    }
    for (let step = 0; step < 120; step++) {
      world.step()
      same.step()
      hits += world.hits.filter(({ solid: id }) => id === 'it').length
      for (const { x, y, z, radius } of world.balls)
        assert.ok(gap([x, y, z]) - radius > -0.011, `seed ${seed}, step ${step}: a ball is ${gap([x, y, z]) - radius} deep`)
    }
    assert.deepEqual(world.balls, same.balls, `seed ${seed}`)
  }
  assert.ok(hits > 300, `${hits}`)
})

test('a ball that may pass a block goes through its whole area and out of it, and then it is closed again', () => {
  for (const corners of [box(-100, -100, 100, 100), L.map(([x, y]): XY => [x * 2 - 100, y * 2 - 100])])
    for (const motion of [undefined, { is: 'slide', along: [0, 1, 0] } as Motion]) {
      let isOpen = true
      const world = filled([
        solid('it', block(corners), { decide: () => (isOpen ? 'pass' : 'bounce'), ...(motion && { motion }) }),
      ])
      // It is much longer inside than its own size.
      const ball = world.add({ at: at(-130, -60), radius: 5, velocity: [0.5, 0, 0] })
      const watch = new Watch(world)
      let passes = 0
      for (let step = 0; step < 180; step++) {
        if (motion) world.aim('it', world.moved('it') + 0.05)
        assert.equal(watch.step(), undefined)
        passes += world.crossings.length
        if (world.ball(ball)!.x > -90) isOpen = false
        assert.deepEqual(world.hits, [], `step ${step}`)
      }
      assert.equal(passes, 1)
      assert.ok(world.ball(ball)!.x > 200)
      world.place(ball, { at: at(130, -60), velocity: [-1, 0, 0] })
      assert.ok(run(world, 60).length > 0, 'closed again')
    }
})

test('a ball that may pass a block with a dent stops in the dent, and is asked once for each visit', () => {
  let asked = 0
  const decide = (): 'pass' => (asked++, 'pass')
  // Through both arms of the U, whose dent holds this ball or does not, straight and beside a corner.
  for (const [radius, y] of [
    [5, 60],
    [13, 60],
    [20, 60],
    [5, 84],
    [5, 31],
  ] as const) {
    // prettier-ignore
    asked = 0
    const world = filled([solid('it', block(U), { decide })])
    const ball = world.add({ at: at(-50, y), radius, velocity: [0.5, 0, 0] })
    const watch = new Watch(world)
    let passes = 0
    for (let step = 0; step < 120; step++) {
      assert.equal(watch.step(), undefined)
      assert.deepEqual(world.hits, [])
      passes += world.crossings.length
    }
    assert.ok(world.ball(ball)!.x > 180)
    // It is out only where it touches nothing of the block, so a dent that holds it is an end of the visit.
    const visits = (radius === 5 && y >= 60) || radius === 13 ? 2 : 1
    assert.deepEqual([asked, passes], [visits, visits], `radius ${radius}, y ${y}`)
  }
})

test('a block that slides pushes balls and crates, waits for a ball that it would squeeze, and never swallows one', () => {
  for (let seed = 0; seed < 25 * MANY; seed++) {
    const d = dice(seed)
    const world = filled([
      solid('edge', wall([...box(-200, -200, 200, 200), [-200, -200]], 5, -40, 40)),
      solid(
        'it',
        block(
          d.pick([L, U, star(4, 60, 25), ...CROSSED]).map(([x, y]): XY => [x - 40, y - 40]),
          d.pick([0.05, 2]),
        ),
        {
          motion: { is: 'slide', along: [Math.cos(seed), Math.sin(seed), 0] },
        },
      ),
      pushed('crate', [-150, 100], box(-12, -12, 12, 12), { from: -5, to: 5, within: box(-195, -195, 195, 195) }),
    ])
    for (let i = 0; i < 8; i++) {
      const place = at(d.between(-190, 190), d.between(-190, 190))
      if (world.isFree(place, 8)) world.add({ at: place, radius: 8, velocity: [d.between(-9, 9), d.between(-9, 9), 0] })
    }
    const watch = new Watch(world)
    for (let step = 0; step < 240; step++) {
      const goal = 150 * Math.sin((step + 1) / 25)
      const now = world.moved('it')
      world.aim('it', now + Math.max(-20, Math.min(20, goal - now)))
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${step}`)
    }
  }
})

test('a held ball inside of a block that came over it stays held', () => {
  const world = filled([solid('it', block(box(-200, -50, -20, 50)), { motion: { is: 'slide', along: [1, 0, 0] } })])
  const ball = world.add({ at: at(0, 0), radius: 5 })
  world.hold(ball, true)
  for (let i = 0; i < 30; i++) {
    world.aim('it', world.moved('it') + 4)
    world.step()
  }
  assert.ok(world.moved('it') > 100)
  assert.equal(world.hold(ball, false), false)
  assert.equal(world.ball(ball)!.held, true)
})

test('a save goes on with the same digits, also with a ball inside of a block that it passes', () => {
  const make = (): World => filled([solid('it', block(L), { decide: () => 'pass' })], [0, 1, 0])
  const world = make()
  world.add({ at: at(-30, 20), radius: 5, velocity: [1, 0, 0] })
  run(world, 14)
  assert.ok(world.balls[0]!.x > 15 && world.balls[0]!.x < 85)
  const other = make()
  other.load(JSON.parse(JSON.stringify(world.save())) as ReturnType<World['save']>)
  run(world, 60)
  run(other, 60)
  assert.deepEqual(other.balls, world.balls)
})

test('a changed table takes over a game, but not with a ball inside of a block', () => {
  const world = filled([solid('it', post(0, 0))])
  world.add({ at: at(60, 0), radius: 5 })
  const small = filled([solid('it', block(box(-20, -20, 20, 20)))])
  small.load(world.save(), { solidsMayDiffer: true })
  const large = filled([solid('it', block(box(-100, -100, 100, 100)))])
  assert.throws(() => large.load(world.save(), { solidsMayDiffer: true }), { code: 'place-taken' })
  assert.deepEqual(large.balls, [])
})

test('a ball in a dent grows only as far as the dent has room', () => {
  const world = filled([solid('it', block(U, 1))])
  const ball = world.add({ at: at(45, 50), radius: 5 })
  assert.equal(world.change(ball, { radius: 13.9 }), true)
  assert.equal(world.change(ball, { radius: 14.5 }), false)
  // In a corner of it, it goes away from both sides.
  world.place(ball, { at: at(45, 60) })
  world.change(ball, { radius: 2 })
  world.place(ball, { at: at(33.1, 33.1) })
  assert.equal(world.change(ball, { radius: 4 }), true)
  const { x, y } = world.ball(ball)!
  assert.ok(near(x, 35, 0.02) && near(y, 35, 0.02), `${x}, ${y}`)
})

test('beside a block with dents, a ball that grows finds the same place as beside a wall along its outline', () => {
  const d = dice(5)
  let grown = 0
  for (let i = 0; i < 250; i++) {
    const points = d.pick([3, 4, 6])
    const corners = Array.from({ length: points * 2 }, (_, k): XY => {
      const [angle, r] = [(k * Math.PI) / points, k % 2 ? d.between(8, 30) : d.between(40, 80)]
      return [r * Math.cos(angle), r * Math.sin(angle)]
    })
    const r = d.between(0.1, 3)
    const [it, same] = [block(corners, r), wall([...corners, corners[0]!], r, -40, 40)].map((shape) =>
      filled([solid('it', shape)]),
    )
    for (let k = 0; k < 12; k++) {
      const [place, from] = [at(d.between(-70, 70), d.between(-70, 70)), d.between(1, 6)]
      const radius = from * d.between(1.05, 2.5)
      if (it!.room(place, from) < 0 || it!.room(place, radius) >= 0) continue
      const [own, other] = [it!.fit(place, radius, from), same!.fit(place, radius, from)]
      if (other) grown++
      assert.equal(own === null, other === null, `${i}, ${k}`)
      if (own && other) assert.ok(near(Math.hypot(own[0] - place[0], own[1] - place[1]), Math.hypot(other[0] - place[0], other[1] - place[1]), 1e-3)) // prettier-ignore
    }
  }
  assert.ok(grown > 100, `${grown}`)
})

test('`ahead` sees a block from outside and in its dent, and from inside of it not its way out', () => {
  const world = filled([solid('it', block(L)), solid('post', { ...post(300, 20), bottom: -40 } as Shape)])
  assert.ok(near(world.ahead(at(-100, 20), at(400, 0), 5)!.at[0], -6, 1e-6))
  assert.ok(near(world.ahead(at(70, 200), at(0, -400), 5)!.at[1], 46, 1e-6))
  assert.equal(world.ahead(at(50, 20), at(400, 0), 5)!.solid, 'post')
})

test('`ahead` from inside of a shape still sees the others of its solid, and the other arm of its block', () => {
  const [near0, near60, far] = [
    { ...post(0, 0), bottom: -40 } as Shape,
    { ...post(60, 0), bottom: -40 } as Shape,
    block([[299, -1], [301, -1], [301, 1], [299, 1]]), // prettier-ignore
  ]
  const square = block(box(-20, -20, 20, 20))
  for (const shapes of [
    [near0, near60],
    [near0, near60, far],
    [square, near60],
    [near60, square],
    [far, near60, square],
  ]) {
    const seen = filled([{ ...solid('it', shapes[0]!), shapes }]).ahead([0, 0, 0], [400, 0, 0], 1)
    assert.ok(near(seen!.place[0], 55, 1e-6), JSON.stringify(seen))
  }
  // From the left arm of the U through its dent to its right arm, also with a ball that is a little inside or hangs out.
  const world = filled([solid('it', block(U)), solid('late', { ...wall([[300, -40], [300, 100]]), bottom: -40 } as Shape)]) // prettier-ignore
  for (const x of [15, 1, 29, 30.5]) assert.ok(near(world.ahead([x, 60, 0], [400, 0, 0], 5)!.place[0], 59, 1e-6), `from ${x}`)
  // Between them is no space for this one, and it goes through all of it.
  assert.ok(near(world.ahead([15, 60, 0], [400, 0, 0], 15)!.at[0], 280, 1e-6))
  // Along the floor of the U, inside of it to its end, up out of an arm, and not even out of it.
  assert.equal(world.ahead([1, 10, 0], [400, 0, 0], 5)!.solid, 'late')
  assert.equal(world.ahead([15, 60, 0], [0, 400, 0], 5), null)
  assert.equal(world.ahead([15, 60, 0], [20, 0, 0], 5), null)
})

test('`ahead` finds what comes after the way out of a block, however long its way is', () => {
  // Between the arms, a ball of 4 mm is free for 2 mm.
  const world = filled([solid('it', block([[0, 0], [200, 0], [200, 100], [106, 100], [106, 30], [94, 30], [94, 100], [0, 100]]))]) // prettier-ignore
  for (const way of [100, 1000, 1e4, 1e5, 1e6, 1e9])
    for (const x of [5, 50, 83.3]) {
      const seen = world.ahead([x, 70, 0], [way, 0, 0], 4)
      assert.ok(seen && near(seen.at[0], 101, 1e-6), `from ${x}, ${way} mm: ${seen?.at[0]}`)
    }
})

test('a ball inside of a block that lets it pass asks once for the whole area, and not once for each side', () => {
  const asked = (count: number): number => {
    const corners = star(count / 2, 1000, 960)
    const world = filled([solid('it', block(corners), { decide: () => 'pass' })])
    for (let i = 0; i < 5; i++) world.add({ at: at(1100, i * 30), velocity: [-2, 0, 0] })
    for (let i = 0; i < 60; i++) world.step()
    assert.ok(world.balls.every(({ x }) => x < 900), 'all are inside') // prettier-ignore
    let asked = 0
    const { parts } = (world as unknown as { solver: { parts: { filled: { corners: XY[] } | null }[] } }).solver
    for (const area of new Set(parts.map(({ filled: area }) => area!))) {
      const own = [...area.corners]
      own[Symbol.iterator] = function (this: XY[]) {
        asked++
        return Array.prototype[Symbol.iterator].call(this) as ArrayIterator<XY>
      }
      area.corners = own
    }
    for (let i = 0; i < 10; i++) world.step()
    return asked
  }
  const few = asked(12)
  assert.ok(few >= 50, `each ball asks in each step: ${few}`)
  assert.equal(asked(200), few)
})

test('a sensor may be a block without a dent, and knows its whole area', () => {
  for (const make of [filled, open]) {
    const world = make([sensor('it', block(box(-100, -100, 100, 100)))])
    world.add({ at: at(-150, 0), velocity: [2, 0, 0] })
    const [enter, leave, ...others] = crossed(world, 60)
    assert.deepEqual([enter!.what, leave!.what, others.length], ['enter', 'leave', 0])
    assert.ok(near(enter!.place[0], -101, 0.02) && near(leave!.place[0], 101, 0.03))
  }
  const L_SENSOR = sensor('it', block(L))
  assert.throws(() => filled([L_SENSOR]), /the block has a dent.\nFix: build it from several blocks/)
})

const it = (corners: readonly XY[], more: Partial<Solid> = {}): Solid => solid('it', block(corners), more)
const WRONG: Record<string, readonly [Solid, RegExp]> = {
  'a pushed star of one line': [it(STAR, { motion: { is: 'pushed', at: STILL, mass: 1, brake: 0, within: box(-300, -300, 300, 300) } }), /crosses itself/], // prettier-ignore
  'corners on one line': [it([[0, 0], [50, 0], [100, 0]]), /back on itself|no area/], // prettier-ignore
  'the same corner twice': [it([[0, 0], [0, 0], [100, 0], [100, 100]]), /same place/], // prettier-ignore
  'a hinge': [it(L, { motion: { is: 'hinge', at: STILL } }), /block .*hinge/],
  'a disc': [it(L, { motion: { is: 'turn', at: STILL } }), /block .*turn/],
  'a carried one': [it(L, { motion: { is: 'carried', at: STILL } }), /block/],
  'a pushed one with a dent': [it(L, { motion: { is: 'pushed', at: STILL, mass: 1, brake: 0, within: box(-300, -300, 300, 300) } }), /has a dent/], // prettier-ignore
}
test('a wrong block stops with its name and a repair, and changes nothing', () => {
  const world = filled()
  for (const [name, [wrong, says]] of Object.entries(WRONG)) {
    assert.throws(() => world.put(wrong), /^PinertiaError: it: [^\n]+\.\nFix: .+\.$/, name)
    assert.throws(() => world.put(wrong), says, name)
  }
  assert.deepEqual(world.solids, [])
})

test('a world with heights has no such block, because a ball could fall into it from above', () => {
  assert.throws(() => open([it(L)]), /only for the motion 'pushed'/)
})

test('a row that is pressed against a block, also into its dent, goes no deeper than what rests may be', () => {
  const half = 15
  const more = { bounce: 0, grip: 0 }
  // In mm: DEEPEST_REST in src/solver/contact-time.ts, and a hair for rounding.
  const deepest = 0.00801
  for (const layer of [0, -7])
    for (const dent of [0, 20])
      for (const count of [2, 5]) {
        const name = `layer ${layer}, dent ${dent}, ${count} crates`
        const world = createWorld({ is2D: true })
        const end = 6 + count * (2 * half + 0.01) + 20
        const [low, high] = [end + 1, end + 200]
        world.put({ id: 'bar', layer, shapes: [{ is: 'wall', path: [[-60, 0], [120, 0]], thick: 10 }], motion: { is: 'carried', at: [0, 0], letsGo: false }, ...more }) // prettier-ignore
        // The dent is as wide as a crate, and a hair more.
        const corners: XY[] = [[-100, low], ...(dent ? [[8, low], [8, low + dent], [52, low + dent], [52, low]] as const : []), [200, low], [200, high], [-100, high]] // prettier-ignore
        world.put({ id: 'end', layer, shapes: [{ is: 'block', corners, round: 1 }], ...more })
        for (let i = 0; i < count; i++) {
          const middle: XY = [30, 6 + half + i * (2 * half + 0.01)]
          const outline = box(-10, 5 - half, 10, half - 5).map(([x, y]): XY => [x + middle[0], y + middle[1]])
          world.put({ id: `crate${i}`, layer, shapes: [{ is: 'block', corners: outline, round: 5 }], motion: { is: 'pushed', at: middle, mass: 1 + (i % 3), brake: 0, within: WIDE }, ...more }) // prettier-ignore
        }
        const y = (i: number): number => world.where(`crate${i}`).at[1]
        const overlap = (i: number): number => y(i) + half - (i + 1 < count ? y(i + 1) - half : end + dent)
        let pressed = -Infinity
        for (let step = 0; step < 400; step++) {
          const way = Math.min(0.24 * (1 + step / 50), 3) * (1000 / 240)
          world.carry('bar', { at: [0, Math.max(0, world.where('bar').at[1] + (step < 200 ? way : -way))], angle: 0 })
          world.step()
          for (let i = 0; i < count; i++) pressed = Math.max(pressed, overlap(i))
        }
        assert.ok(pressed > 0, `${name}: the row was pressed`)
        assert.ok(pressed < deepest, `${name}: ${pressed} mm deep`)
      }
})
