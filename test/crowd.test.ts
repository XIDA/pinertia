// A crowd, a large pile that is solved in a few small steps, must be as safe as the exact way, and must feel like it. See src/solver/crowd.ts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STEPS_PER_SECOND, type World } from '../src/index.ts'
import { ballsOf, cup, deepest, drops, energyIn, falls, fill, make, membersOf, pressed, run, shaken, shot, solverOf, takeOver, widthFor, type Scene } from './crowd-scenes.ts' // prettier-ignore
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, floor, R, SLOPE, solid, state, STEP, wall } from './support.ts'

/** Deeper than this, a player sees it. Chosen: a third of a millimeter on the screen of a phone. */
const MOST_DEEP = 0.0005
const MOST_DEEP_AT_REST = 0.0001
const G = 9.81

function mustHaveCrowds(steps: number): void {
  assert.ok(steps > 20, `Only ${steps} steps had a crowd, so this test shows nothing.`)
}

test('a pile does not throw a fast ball back like a trampoline', () => {
  const after = (withCrowds: boolean): { energy: number; up: number } => {
    const world = falls(100).build(withCrowds)
    run({ build: make }, world, 0, 360)
    const id = world.add({ at: [150, 500, 0], velocity: [0, -10, 0], radius: R, mass: 1 })
    let hitAt = -1
    let up = 0
    run({ build: make }, world, 0, 60, (i) => {
      if (hitAt < 0 && world.ballHits.some(({ ball, other }) => ball === id || other === id)) hitAt = i
      up = Math.max(up, world.ball(id)!.vy)
    })
    assert.ok(hitAt > 0)
    const again = falls(100).build(withCrowds)
    run({ build: make }, again, 0, 360)
    again.add({ at: [150, 500, 0], velocity: [0, -10, 0], radius: R, mass: 1 })
    run({ build: make }, again, 0, hitAt + 1)
    return { energy: ballsOf(again).reduce((sum, { vx, vy, vz }) => sum + (vx * vx + vy * vy + vz * vz) / 2, 0), up }
  }
  const crowd = after(true)
  const exact = after(false)
  assert.ok(crowd.energy < 4 * exact.energy, `${crowd.energy} J are left of 50, and ${exact.energy} J in the exact way`)
  assert.ok(crowd.up < exact.up + 1, `The ball comes back with ${crowd.up} m/s, and with ${exact.up} in the exact way.`)
})

test('a falling pile gets no energy from nothing', () => {
  const world = falls(100).build(true)
  let before = energyIn(world)
  const most = 5e-5 * before
  let crowds = 0
  run(falls(100), world, 0, 300, (i) => {
    const now = energyIn(world)
    assert.ok(now < before + most, `Step ${i} gave ${now - before} J.`)
    before = now
    if (membersOf(world) > 0) crowds++
  })
  mustHaveCrowds(crowds)
})

/** Plays a pile in a cup and returns how deep it was at worst, and at the end. */
function depthOf(scene: Scene, balls: number, steps: number): { worst: number; end: number } {
  const world = scene.build(true)
  let worst = 0
  let crowds = 0
  run(scene, world, 0, steps, () => {
    worst = Math.max(worst, deepest(world, widthFor(balls)))
    if (membersOf(world) > 0) crowds++
  })
  mustHaveCrowds(crowds)
  return { worst, end: deepest(world, widthFor(balls)) }
}

for (const [name, scene, balls, steps] of [
  ['falls', falls(100), 100, 330],
  ['is hit at 10 m/s', shot(100, 10), 100, 700],
  ['is hit at 20 m/s', shot(100, 20), 100, 700],
  ['is pressed by a lid', pressed(100), 100, 900],
  ['is pressed by a lid for 5 seconds', pressed(81, 1560), 81, 1700],
] as const)
  test(`no ball is deep in another or in a wall when a pile ${name}`, () => {
    const { worst, end } = depthOf(scene, balls, steps)
    assert.ok(worst < MOST_DEEP, `${worst * 1000} mm deep`)
    assert.ok(end < MOST_DEEP_AT_REST, `${end * 1000} mm deep at the end`)
  })

test('a crowd goes on with the same bits after it was saved', () => {
  for (const [scene, steps] of [
    [falls(100), 150],
    [shot(60, 10), 480],
    [shaken(40), 480],
  ] as const) {
    // prettier-ignore
    const world = scene.build(true)
    let loaded = scene.build(true)
    let crowds = 0
    for (let i = 0; i < steps; i++) {
      if (i % 7 === 0) {
        const saved = JSON.parse(JSON.stringify(loaded.save()))
        loaded = scene.build(true)
        loaded.load(saved)
      }
      run(scene, world, i, i + 1)
      run(scene, loaded, i, i + 1)
      if (membersOf(world) > 0) crowds++
      assert.deepEqual(loaded.balls, world.balls, `step ${i}`)
    }
    mustHaveCrowds(crowds)
  }
})

test('a few balls beside a crowd keep the bits that they have without it', () => {
  const play = (withPile: boolean): { bits: number[]; crowds: number } => {
    const world = make(withPile)
    world.gravity = SLOPE
    world.put(floor(-500, -500, 2000, 2000))
    world.put(solid('room', wall([[-200, -200], [200, -200], [200, 500], [-200, 500], [-200, -200]], 5, 0, 60), { bounce: 0.7 })) // prettier-ignore
    world.put(solid('corner', wall([[700, 1500], [700, 0], [1000, 0], [1000, 1500]], 5, 0, 60))) // prettier-ignore
    world.put(flipper('bat', -80, 0, 1))
    const ids = [[-20, 420], [60, 300], [90, 200], [-100, 250]].map(([x, y]) => world.add(state([x!, y!, R], [0.3, 0.2, 0]))) // prettier-ignore
    if (withPile) for (let i = 0; i < 80; i++) world.add(state([725 + (i % 9) * 29 + (i % 2), 60 + Math.floor(i / 9) * 30, R]))
    const bits: number[] = []
    let crowds = 0
    for (let i = 0; i < 720; i++) {
      world.power('bat', i % 90 < 30)
      world.step()
      if (membersOf(world) > 0) crowds++
      for (const id of ids) {
        const { x, y, z, vx, vy, vz, sx, sy, sz } = world.ball(id)!
        bits.push(x, y, z, vx, vy, vz, sx, sy, sz)
      }
    }
    return { bits, crowds }
  }
  const { bits, crowds } = play(true)
  mustHaveCrowds(crowds)
  assert.deepEqual(bits, play(false).bits)
})

test('up to 20 balls keep the bits of the exact way', () => {
  const [crowd, exact] = [shaken(20).build(true), shaken(20).build(false)]
  run(shaken(20), crowd, 0, 240)
  run(shaken(20), exact, 0, 240)
  assert.deepEqual(crowd.balls, exact.balls)
})

test('a pile comes to rest, and then it does not creep', () => {
  const world = falls(100).build(true)
  run(falls(100), world, 0, 1200)
  assert.equal(membersOf(world), 0, 'the exact way has it again')
  const before = ballsOf(world).map(({ x, y }) => [x, y] as const)
  run(falls(100), world, 0, 1200)
  const ways = ballsOf(world).map(({ x, y }, i) => Math.sqrt((x - before[i]![0]) ** 2 + (y - before[i]![1]) ** 2))
  assert.ok(Math.max(...ways) < 1e-5, `a ball creeps ${Math.max(...ways) * 1000} mm in 5 s`)
})

test('presses a nanosecond apart, or a nanosecond after the start of a step, leave a crowd as it is', () => {
  const scene = shaken(60)
  const world = scene.build(true)
  run(scene, world, 0, 200)
  const save = world.save()
  const press = (left: number, right: number): number => {
    world.load(save)
    world.power('left', true, left)
    world.power('right', true, right)
    world.step()
    return membersOf(world)
  }
  for (const at of [0, 1e-9, 1e-4, 0.001, 0.002, 0.003]) {
    const both = press(at, at)
    mustHaveCrowds(both)
    for (const later of [0.95e-9, 1e-9, 1.05e-9, 3e-9])
      assert.equal(press(at, at + later), both, `at ${at} s, and ${later} s later`)
  }
})

test('after an error in the middle of a step, a world with a crowd loads a save without that crowd', () => {
  for (const after of [undefined, 1e-9, 0.001]) {
    const scene = shaken(60)
    const world = scene.build(true)
    world.put(flipper('far', 1800, 0, 1))
    const decide = (): never => {
      throw new Error('a rule of the game')
    }
    world.put({ ...solid('gate', wall([[950, 300], [1050, 300]], 5)), decide }) // prettier-ignore
    const empty = make(true)
    for (const it of world.solids) empty.put(it)
    run(scene, world, 0, 200)
    const full = world.save()
    world.add({ at: [1000, 295 - R - 20, R], velocity: [0, 10, 0] })
    if (after !== undefined) world.power('far', true, after)
    assert.throws(() => world.step(), /a rule of the game/)
    assert.ok(membersOf(world) > 30, 'there was a crowd')
    world.load(empty.save())
    for (let i = 0; i < 10; i++) world.step()
    assert.equal(world.balls.length, 0)
    const other = scene.build(true)
    other.put(flipper('far', 1800, 0, 1))
    other.put({ ...solid('gate', wall([[950, 300], [1050, 300]], 5)), decide }) // prettier-ignore
    for (const one of [world, other]) {
      one.load(full)
      for (let i = 0; i < 10; i++) one.step()
    }
    assert.deepEqual(world.save(), other.save(), 'the same bits as a world without an error')
  }
})

test('a pile that is a crowd in one step and none in the next one gets no energy and no jerk', () => {
  // So many balls that some of them come and go at the limit.
  const scene = shaken(26)
  const world = scene.build(true)
  let changes = 0
  let had = false
  let before = Infinity
  run(scene, world, 0, 1200, (i) => {
    const has = membersOf(world) > 0
    if (has !== had) changes++
    had = has
    const now = energyIn(world)
    // The flippers are back.
    if (i < 240 || i % 60 > 50) assert.ok(now < before + 1e-3, `Step ${i} gave ${now - before} J.`)
    before = now
    assert.ok(deepest(world) < MOST_DEEP_AT_REST, `step ${i}: ${deepest(world) * 1000} mm`)
    for (const { x, y } of world.balls) assert.ok(Math.abs(x) < 196 && y < 1500, `step ${i}: a ball is outside`)
  })
  assert.ok(changes >= 6, `The pile was at the limit only ${changes} times.`)
})

test('a pile with a ball of 21 times the mass keeps the exact way, and is a crowd again without it', () => {
  const world = falls(60).build(true)
  run(falls(60), world, 0, 40)
  assert.ok(membersOf(world) > 20, `${membersOf(world)} members`)
  const id = world.add({ at: [130, 500, 0], velocity: [0, -3, 0], radius: 2 * R, mass: 21 })
  let deep = 0
  let last = 0
  run(falls(60), world, 40, 160, () => {
    deep = Math.max(deep, deepest(world, widthFor(60)))
    last = membersOf(world)
  })
  assert.equal(last, 0, 'a pile with a heavy ball')
  assert.ok(deep < MOST_DEEP, `${deep * 1000} mm deep`)
  world.remove(id)
  let most = 0
  run(falls(60), world, 160, 260, () => (most = Math.max(most, membersOf(world))))
  assert.ok(most > 20, `${most} members`)
})

test('a pile with a gate, a pushed block, or a held ball in it keeps the exact way, and is a crowd again without it', () => {
  const width = widthFor(60)
  const middle = width / 2
  const things: Record<string, (world: World) => string | number> = {
    gate(world) {
      const motion = { is: 'hinge', at: [middle, 80, 0], stops: [0, 90], tipMass: 0.05 } as const
      world.put(solid('gate', wall([[middle, 80], [middle, 20]], 3, -40, 40), { motion })) // prettier-ignore
      return 'gate'
    },
    block(world) {
      world.put(pushed('block', [middle, 50], box(-20, -20, 20, 20), { from: -20, to: 20, within: box(10, 10, width - 10, 500) }))
      return 'block'
    },
    ball(world) {
      const id = world.add({ at: [middle, 60, 0], radius: R, mass: 1 })
      world.hold(id, true)
      return id
    },
  }
  for (const [name, put] of Object.entries(things)) {
    const [world, exact] = [true, false].map((withCrowds) => {
      const made = cup(withCrowds, width)
      const id = put(made)
      fill(made, 60, width, 3, () => 1, 110)
      let crowds = 0
      let deep = 0
      let hits = 0
      // The first ones reach it after 20 steps.
      run({ build: make }, made, 0, 20)
      run({ build: make }, made, 20, 200, () => {
        if (membersOf(made) > 0) crowds++
        deep = Math.max(deep, deepest(made))
        hits += made.ballHits.length
      })
      return { made, id, crowds, deep, hits }
    })
    assert.equal(world!.crowds, 0, `${name}: so many of 180 steps had a crowd`)
    assert.ok(world!.deep < MOST_DEEP_AT_REST, `${name}: ${world!.deep * 1000} mm deep`)
    assert.equal(world!.hits, exact!.hits, name)
    world!.made.remove(world!.id)
    for (const { id } of world!.made.balls) world!.made.push(id, [0, 0.5, 0])
    let most = 0
    run({ build: make }, world!.made, 200, 260, () => (most = Math.max(most, membersOf(world!.made))))
    assert.ok(most > 20, `${name}: ${most} members without it`)
  }
})

test('the work of a crowd in a step has a limit', () => {
  /** The floor opens at step 200. */
  const opens: Scene = {
    build(withCrowds) {
      const world = cup(withCrowds, widthFor(100))
      fill(world, 100, widthFor(100))
      world.put(solid('gate', wall([[0, 0], [widthFor(100), 0]], 5, -40, 40))) // prettier-ignore
      return world
    },
    play: (world: World, step) => void (step === 200 && world.remove('gate')),
  }
  for (const [scene, steps] of [
    [falls(100), 200],
    [opens, 300],
  ] as const) {
    // prettier-ignore
    const world = scene.build(true)
    const solver = solverOf(world)
    let [solves, events] = [solver.jointSolves, solver.events]
    run(scene, world, 0, steps, (i) => {
      // 4 small steps, and one more for each time that something joins or a ball leaves its way. The exact way needs up to 150 solves and 700 events.
      if (membersOf(world) > 60) assert.ok(solver.jointSolves - solves <= 25, `step ${i}: ${solver.jointSolves - solves} solves`)
      if (membersOf(world) > 60) assert.ok(solver.events - events <= 150, `step ${i}: ${solver.events - events} events`)
      ;[solves, events] = [solver.jointSolves, solver.events]
    })
  }
})

/** In m/s. Slower touches are lost in both ways, see docs/crowds.md. */
const [QUICK, FAST] = [0.2, 0.5]

test('a hit goes on through balls that touch, and the game hears it', () => {
  let crowds = 0
  let jumps = 0
  /** Who had a hit faster than `least`. */
  const toldIn = ({ hits, ballHits }: World, least: number): Set<number> => {
    const isFast = ({ speed }: { speed: number }): boolean => speed > least
    return new Set([
      ...ballHits.filter(isFast).flatMap(({ ball, other }) => [ball, other]),
      ...hits.filter(isFast).map(({ ball }) => ball),
    ])
  }
  // Two scenes, since a small change of the solver can take the only lift out of one: of five scenes, two or three have some.
  for (const scene of [shaken(90), shaken(110)]) {
    const world = scene.build(true)
    const exact = scene.build(false)
    for (let step = 0; step < 600; step++) {
      const [saved, old] = [world.save(), world.balls]
      run(scene, world, step, step + 1)
      if (membersOf(world) > 0) crowds++
      const told = toldIn(world, 0)
      const silent = world.balls.filter(
        ({ id, vx, vy }, i) => !told.has(id) && Math.hypot(vx - old[i]!.vx, vy - old[i]!.vy) > 0.2,
      )
      if (silent.length === 0) continue
      jumps += silent.length
      // A flipper lifts what lies on it, and tells no hit or only a slow one: a single ball gets up to 1 m/s in a step from it. Then the exact way is as silent.
      takeOver(exact, saved, false)
      run(scene, exact, step, step + 1)
      const heard = toldIn(exact, FAST)
      for (const { id, vx, vy } of silent)
        assert.ok(!heard.has(id), `step ${step}: ball ${id} has ${vx}, ${vy} m/s, and only the exact way tells a hit`)
    }
  }
  mustHaveCrowds(crowds)
  assert.ok(jumps > 0, 'a flipper lifted a ball')
})

/** The balls that touch already: their next hit is no first touch. */
function touching({ balls }: World): Set<string> {
  const found = new Set<string>()
  for (const a of balls)
    for (const b of balls)
      if (a.id < b.id && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.radius - b.radius < 0.02) found.add(`${a.id}+${b.id}`)
  return found
}
const touchesOf = (world: World): Map<string, number> =>
  new Map(world.ballHits.map(({ ball, other, speed }) => [`${Math.min(ball, other)}+${Math.max(ball, other)}`, speed]))

test('a crowd tells the first touches that the exact way tells', () => {
  let [quick, quickLost, fast, fastLost, crowds] = [0, 0, 0, 0, 0]
  for (const scene of [drops(7, [12.5]), drops(2, [12.5]), drops(7, [9, 13, 18, 23, 28]), drops(27, [9, 13, 18, 23, 28])]) {
    const world = scene.build(true)
    const exact = scene.build(false)
    let late = new Set<string>()
    // With fewer balls there is no crowd.
    run(scene, world, 0, 1200)
    for (let step = 1200; step < 2640; step++) {
      scene.play!(world, step)
      const old = touching(world)
      // Both play each step from the same state.
      takeOver(exact, world.save(), false)
      world.step()
      exact.step()
      if (membersOf(world) > 0) crowds++
      const own = touchesOf(world)
      // A crowd solves four times in a step, so a hit near its end may come in the next one. The game hears it 4 ms later.
      for (const who of late) if (!own.has(who)) fastLost++
      late = new Set()
      for (const [who, speed] of touchesOf(exact)) {
        if (old.has(who) || speed < QUICK) continue
        quick++
        if (speed > FAST) fast++
        if (own.has(who)) continue
        quickLost++
        if (speed > FAST) late.add(who)
      }
    }
  }
  mustHaveCrowds(crowds)
  assert.ok(fast > 150, `only ${fast} fast touches`)
  assert.ok(quickLost <= 0.015 * quick, `${quickLost} of ${quick} touches over ${QUICK} m/s are not told in their step`)
  // The exact way loses 1 of 2,300 against one that solves all piles like a few balls.
  assert.ok(fastLost <= 1, `${fastLost} of ${fast} touches over ${FAST} m/s are not told in their step or the next one`)
})

test('a ball that is shot into a crowd hits the same ball first as in the exact way', () => {
  const [balls, width, shots] = [40, widthFor(40), 400]
  const pile = falls(balls)
  const lies = pile.build(false)
  for (let i = 0; i < 900; i++) lies.step()
  const saved = lies.save()
  const top = Math.max(...lies.balls.map(({ y }) => y))
  const [world, exact] = [pile.build(true), pile.build(false)]
  let [hit, missed, crowds] = [0, 0, 0]
  for (let shot = 0; shot < shots; shot++) {
    const d = dice(shot)
    takeOver(world, saved, true)
    const id = world.add({
      at: [d.between(25, width - 25), top + 40, 0],
      velocity: [d.between(-6, 6), -10, 0],
      radius: R,
      mass: 1,
    })
    const metBy = ({ ballHits }: World): number[] =>
      ballHits
        .filter(({ ball, other }) => ball === id || other === id)
        .sort((a, b) => a.after - b.after)
        .map(({ ball, other }) => (ball === id ? other : ball))
    for (let step = 0; step < 24; step++) {
      takeOver(exact, world.save(), false)
      world.step()
      exact.step()
      const [first] = metBy(exact)
      if (first === undefined) continue
      hit++
      if (membersOf(world) > 0) crowds++
      if (!metBy(world).includes(first)) missed++
      break
    }
  }
  mustHaveCrowds(crowds)
  assert.ok(hit > 0.9 * shots, `only ${hit} shots hit something`)
  // Now 1 of 400. If the crowd takes its hits from left to right and not in the order of time, 20: the ball hits a wrong one, and never comes to the right one.
  assert.ok(missed <= 5, `${missed} of ${hit} shots never touch the ball that they hit first in the exact way`)
})

test('a crowd does not stop a plate that goes away from it', () => {
  const world = make(true)
  world.gravity = [2, -G, 0]
  world.put(solid('side', wall([[-1500, 0], [0, 0]], 5, -40, 40), { bounce: 0, grip: 0 })) // prettier-ignore
  world.put(solid('plate', wall([[-1000, -300], [-1000, 300]], 1, -40, 40), { bounce: 0, grip: 0, motion: { is: 'slide', along: [1, 0, 0] } })) // prettier-ignore
  // A row that presses on it and slides with it.
  for (let i = 0; i < 26; i++)
    world.add({ at: [-1001 - R - 0.001 - i * (2 * R + 0.0005), 5 + R + 0.0001, 0], velocity: [1, 0, 0], grip: 0 })
  let steps = 0
  for (let step = 1; step <= 60; step++) {
    const to = (step * 1000) / STEPS_PER_SECOND
    world.aim('plate', to)
    world.step()
    if (membersOf(world) > 0) steps++
    assert.ok(Math.abs(world.moved('plate') - to) < 1e-6, `After ${step} steps, it is at ${world.moved('plate')}.`)
  }
  mustHaveCrowds(steps)
})

test('a ball that rolls off an edge as part of a crowd falls from the edge on, as one alone does', () => {
  /** How high they are 60 mm behind the edge, in mm. A row beside the edge goes over it at once, and its balls press on each other and on a side, across their way. */
  const heights = (balls: number, v: number, before: number): number[] => {
    const world = make(true)
    world.gravity = [0, 2, -G]
    world.put(floor(-600, -900, 0, 0))
    world.put(solid('side', wall([[-600, 5], [600, 5]], 5, -300, 300), { bounce: 0, grip: 0 })) // prettier-ignore
    for (let k = 0; k < balls; k++)
      world.add({ at: [-before, -R - 0.001 - k * (2 * R + 0.0005), R], velocity: [v, 0, 0], grip: 0 })
    for (let step = 0; step < (before + 60) / 1000 / v / STEP; step++) {
      if (world.balls[0]!.x < 0) assert.ok(step < 2 || membersOf(world) === (balls > 1 ? balls : 0))
      world.step()
    }
    return world.balls.map(({ z }) => z)
  }
  for (const v of [0.6, 1, 2, 4])
    for (let i = 0; i < 12; i++) {
      const before = 60 + v * 1000 * STEP * (i / 12)
      const [alone] = heights(1, v, before) as [number]
      for (const height of heights(26, v, before))
        assert.ok(Math.abs(height - alone) < 0.01, `${v} m/s, ${i}: ${height} and ${alone} mm`)
    }
})
