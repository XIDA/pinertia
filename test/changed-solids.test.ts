// A running game goes on in a table that somebody has changed: `load` with `solidsMayDiffer`. And a last digit is no change.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Sensor, Solid, World } from '../src/index.ts'
import type { SavedGame } from '../src/solver/save.ts'
import { randomGame } from './random-game.ts'
import { pieceWith, read } from './guide.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, floor, near, open, post, R, run, SLOPE, solid, state, wall } from './support.ts'

const LEVEL = [0, 0, -9.81] as const
/** The engine pushes a ball out with at most 0.05 m/s. A ball that then begins to roll on its floor may show 1 percent more. */
const GENTLE = 0.0505

/** The game of `world`, in a new world with these solids. */
function goOn(world: World, solids: readonly (Solid | Sensor)[]): World {
  const next = open(solids, STILL_GRAVITY, 40)
  next.load(JSON.parse(JSON.stringify(world.save())), { solidsMayDiffer: true })
  return next
}
const engineOf = (world: World): SavedGame => (world.save().data as { engine: SavedGame }).engine
const STILL_GRAVITY = [0, 0, 0] as const
const speedOf = ({ balls: [ball] }: World): number => Math.hypot(ball!.vx, ball!.vy, ball!.vz)

test('each solid that moves goes on as it was when only its bounce changes', () => {
  const table = (bounce: number, more: Partial<Solid> = {}): Solid[] => [
    floor(),
    { ...flipper('bat', 0, 0, 1), bounce },
    solid('door', wall([[300, 0], [340, 0]]), { bounce, motion: { is: 'slide', along: [0, 1, 0] } }),
    solid('vane', wall([[300, 200], [340, 200]]), { bounce, motion: { is: 'turn', at: [300, 200, 0] } }),
    solid('lift', wall([[0, 300], [40, 300]]), { bounce, motion: { is: 'carried', at: [0, 300, 0] } }),
    pushed('pin', [0, 500], box(-10, -10, 10, 10), { r: 2, mass: 1, brake: 0.05, within: box(-300, 400, 300, 700), more: { bounce, ...more } }),
  ] // prettier-ignore
  const world = open(table(0.5), LEVEL)
  world.power('bat', true)
  world.power('bat', false, 0.4)
  world.push('pin', [0.3, 0.2, 0])
  const step = (one: World, i: number): void => {
    one.aim('door', i / 4)
    one.aim('vane', i)
    one.carry('lift', { at: [i, 300], angle: i })
    one.step()
  }
  for (let i = 0; i < 50; i++) step(world, i)
  world.switch('door', false)
  world.aim('vane', 50)
  const next = goOn(world, table(0.6))
  const see = (one: World): unknown => [
    ['bat', 'door', 'vane'].map((id) => [one.moved(id), one.isOn(id)]),
    one.isPowered('bat'),
    [one.where('lift'), one.where('pin')],
  ]
  assert.deepEqual(see(next), see(world))
  assert.equal(next.moved('bat'), 25)
  for (let i = 0; i < 100; i++) {
    world.step()
    next.step()
    assert.deepEqual(see(next), see(world), `step ${i}`)
  }
  assert.equal(next.moved('bat'), -25, 'the press that waited came')
})

test('a flipper that holds a ball turns around its new pivot, and to its new stops', () => {
  const stop = solid('stop', wall([[-20, 0], [-20, 120]])) // prettier-ignore
  const world = open([floor(), flipper('bat', 0, 0, 1), stop], SLOPE)
  world.power('bat', true)
  run(world, 60)
  world.add(state([10, 40, R]))
  run(world, 400)
  const { x, y } = world.balls[0]!
  for (const [bat, away, angle] of [
    [{ ...flipper('bat', 0, 0, 1), bounce: 0.7 }, 0.1, 25],
    [flipper('bat', 0, 3, 1), 4, 25],
    [flipper('bat', 0, 0, 1, { stops: [-25, 20] }), 1, 20],
    [flipper('bat', 0, 0, 1, { stops: [-20, 25], tipSpeed: { up: 5 } }), 0.1, 25],
  ] as const) {
    const next = goOn(world, [floor(), bat, stop])
    assert.ok(near(next.moved('bat'), angle, 1e-9))
    run(next, 240)
    const [ball] = next.balls
    assert.ok(Math.hypot(ball!.x - x, ball!.y - y) < away && near(next.room([ball!.x, ball!.y, ball!.z], R), 0, 0.01))
  }
  // The other way round, it stays where it is, and then goes to its new end.
  const back = goOn(world, [floor(), flipper('bat', 0, 0, 1, { stops: [25, -25] }), stop])
  assert.ok(near(back.moved('bat'), 25, 1e-9))
  run(back, 60)
  assert.ok(near(back.moved('bat'), -25, 1e-9))
})

test('a ball that is deep in a wall after a change comes out, also between two walls that stand still', () => {
  const wedge = (up: number) => [floor(), solid('left', wall([[-20, 0], [-20, 120]])), solid('right', wall([[0, up], [65, 30 + up]], 9))] // prettier-ignore
  const world = open(wedge(0), SLOPE)
  world.add(state([0, 40, R]))
  run(world, 700)
  for (const up of [0.02, 0.1, 1, 3]) {
    const next = goOn(world, wedge(up))
    const room = (): number => {
      const { x, y, z } = next.balls[0]!
      return next.room([x, y, z], R)
    }
    assert.ok(room() < -0.9 * up * Math.cos(Math.atan(30 / 65)), `it starts ${-room()} mm deep`)
    run(next, 240)
    assert.ok(room() > -0.0015, `${up} mm: it is still ${-room()} mm deep`)
  }
})

test('a flipper on its way goes on the same way when its stops are the other way round', () => {
  const bat = (stops: readonly [number, number]): Solid => flipper('bat', 0, 0, 1, { stops })
  for (const steps of [1, 2, 3]) {
    const world = open([floor(), bat([-25, 25])], LEVEL)
    world.power('bat', true)
    run(world, steps)
    const at = world.moved('bat')
    assert.ok(at > -25 && at < 25, `it is on its way: ${at}`)
    const next = goOn(world, [floor(), bat([25, -25])])
    assert.ok(near(next.moved('bat'), at, 1e-9))
    // Its coil pulls it to the other side now, but that takes a while.
    const before = world.moved('bat')
    world.step()
    next.step()
    const [way, same] = [next.moved('bat') - at, world.moved('bat') - before]
    assert.ok(way > 0 && way < same, `after ${steps} steps, it goes ${way} degrees, and ${same} without the change`)
  }
})

test('a ball that is a little inside of a changed solid comes out of it gently', () => {
  const side = (x: number): Solid => solid('side', wall([[x, -200], [x, 200]], 10)) // prettier-ignore
  for (const by of [0.5, 1, 5, 9]) {
    const world = open([floor(), side(0)], LEVEL)
    world.add(state([10 + R, 0, R]))
    run(world, 60)
    const next = goOn(world, [floor(), side(by)])
    for (let i = 0; i < 60; i++) {
      next.step()
      assert.ok(speedOf(next) < GENTLE, `${speedOf(next)} m/s, moved by ${by}, step ${i}`)
    }
    assert.ok(next.room([next.balls[0]!.x, 0, R], R) > -0.01, `moved by ${by}`)
  }
  for (const by of [1, 10]) {
    const world = open([floor()], LEVEL)
    world.add(state([0, 0, R]))
    const next = goOn(world, [solid('floor', { is: 'floor', z: by, outline: box(-500, -500, 500, 1000) })])
    run(next, 240)
    assert.ok(near(next.balls[0]!.z, R + by, 0.01))
  }
})

test('a ball and a new pushed solid that are a little inside of each other part gently', () => {
  const crate = (x: number): Solid => pushed('crate', [x, 0], box(-20, -20, 20, 20))
  for (const deep of [0.1, 1, 5, 12])
    for (const held of [false, true])
      for (const old of [[], [crate(200)]]) {
        const world = open([floor(), ...old], LEVEL, 2)
        const ball = world.add(state([0, 0, R]))
        run(world, 60)
        if (held) world.hold(ball, true)
        let next: World
        if (old.length === 0) next = goOn(world, [floor(), crate(25 + R - deep)])
        else {
          // The one that was there gets longer.
          next = goOn(world, [floor(), pushed('crate', [200, 0], box(-195 + R - deep, -20, 20, 20))])
          assert.equal(next.where('crate').at[0], 200)
        }
        const say = `${deep} mm deep, held: ${held}, was there: ${old.length}`
        for (let i = 0; i < 90; i++) {
          next.step()
          assert.ok(speedOf(next) < GENTLE && Math.abs(next.where('crate').velocity[0]) < GENTLE, say)
        }
        const { x, y, z } = next.ball(ball)!
        assert.ok(next.room([x, y, z], R, ball) > -0.01, `${say}: ${next.room([x, y, z], R, ball)}`)
      }
})

test('a pushed solid close beside a turning part goes on in a changed table, and nothing moves it', () => {
  // The corners of the crate reach farther than its sides, so the wheel stands in the circle around them.
  const table = (more: Solid[]): Solid[] => [
    floor(),
    solid('wheel', wall([[27, -15], [27, 15]], 2), { motion: { is: 'turn', at: [27, 0, 0] } }),
    pushed('crate', [0, 0], box(-20, -20, 20, 20)),
    ...more,
  ] // prettier-ignore
  const world = open(table([]), LEVEL)
  run(world, 10)
  const next = goOn(world, table([solid('post', post(300, 0, 5))]))
  run(next, 60)
  assert.deepEqual(next.where('crate'), world.where('crate'))
})

test('with its middle inside of a changed solid, a ball has no side: an error, and nothing changes', () => {
  const world = open([floor(), solid('post', post(200, 0, 20))], LEVEL)
  world.add(state([0, 0, R]))
  const next = open([floor(), solid('post', post(300, 0, 20))])
  next.load(world.save(), { solidsMayDiffer: true })
  const before = next.save()
  const onIt = open([floor(), solid('post', post(8, 0, 20))])
  const empty = onIt.save()
  assert.throws(() => onIt.load(world.save(), { solidsMayDiffer: true }), {
    code: 'place-taken',
    message: /^post: the middle of ball 1/,
  })
  assert.deepEqual([onIt.save(), next.save()], [empty, before])
  // One that is off, or that lets this ball pass, is in nobody's way.
  world.switch('post', false)
  assert.equal(goOn(world, onIt.solids).balls.length, 1)
  const gate = (x: number): Solid => solid('gate', post(x, 0, 20), { decide: () => 'pass' })
  const game = open([floor(), gate(0)], LEVEL)
  game.add(state([-60, 0, R], [1, 0, 0]))
  run(game, 12)
  const moved = goOn(game, [gate(1), floor()])
  run(moved, 60)
  assert.ok(moved.balls[0]!.x > 100, 'it goes on through the gate')
})

test('a solid that is new starts as it is in the world that loads', () => {
  const door = (id: string): Solid => solid(id, post(0, 100), { motion: { is: 'slide', along: [1, 0, 0] } })
  const old = open([floor(), door('old')])
  const next = open([floor(), door('old'), door('new'), solid('gate', post(0, 200)), solid('wall', post(0, 300))])
  next.remove('old')
  next.put(solid('old', post(200, 100), { motion: { is: 'slide', along: [1, 0, 0] } }))
  next.switch('gate', false)
  next.switch('old', false)
  next.aim('new', -2)
  next.step()
  next.load(old.save(), { solidsMayDiffer: true })
  assert.deepEqual([next.isOn('gate'), next.isOn('wall'), next.isOn('old')], [false, true, true])
  assert.deepEqual([next.moved('new'), next.moved('old')].map(Math.round), [-2, 0])
})

test('a pushed solid brings its new weight, and one that is new starts as it was put', () => {
  const pin = (weight: number): Solid => pushed('pin', [0, 0], box(-10, -10, 10, 10), { r: 2, mass: weight, brake: 0, within: box(-300, -300, 300, 300) }) // prettier-ignore
  const pushOf = (world: World): number => {
    world.add(state([-60, 0, R], [1, 0, 0]))
    run(world, 40)
    return world.where('pin').velocity[0]
  }
  const fresh = open([floor(), pin(10)], LEVEL)
  const next = goOn(open([floor(), pin(1)], LEVEL), [floor(), pin(10)])
  const added = goOn(open([floor()], LEVEL), [pin(10), floor(), solid('far', post(400, 0))])
  const speed = pushOf(fresh)
  assert.ok(speed > 0.05)
  assert.deepEqual([pushOf(next), pushOf(added)], [speed, speed])
  const gone = goOn(next, [floor()])
  assert.deepEqual([gone.solids.length, gone.balls.length], [1, 1])
  run(gone, 60)
})

/** Nothing if a place is taken. */
function isIn(goesOn: () => World): World | null {
  try {
    return goesOn()
  } catch (error) {
    assert.equal((error as { code?: string }).code, 'place-taken')
    return null
  }
}

test('a new pushed solid comes into a game in which balls go through each other', () => {
  const world = open([floor()], LEVEL, 9)
  const ghost = world.add({ ...state([0, 0, R], [0, 0.3, 0]), ignores: ['b'] })
  world.add({ ...state([0, 60, R]), tag: 'b' })
  run(world, 10)
  const crate = pushed('crate', [100, 0], box(-10, -10, 10, 10))
  const next = goOn(world, [floor(), crate])
  run(world, 100)
  run(next, 100)
  assert.deepEqual(next.balls, world.balls)
  assert.ok(next.ball(ghost)!.y > 60, 'it went through the other one')
})

test('a table that somebody edits again and again does not grow', () => {
  const crate = pushed('crate', [100, 0], box(-10, -10, 10, 10))
  const other = pushed('other', [200, 0], box(-10, -10, 10, 10))
  let world = open([floor()], LEVEL, 9)
  world.add(state([0, 0, R]))
  let rows = 0
  for (let edit = 0; edit < 30; edit++) {
    world = goOn(world, [[floor()], [floor(), crate], [floor(), other], [floor(), other, crate]][edit % 4]!)
    world.push(1, [0, 0.01, 0])
    run(world, 3)
    const { balls, through } = engineOf(world)
    if (edit === 3) rows = balls.length
    assert.ok(edit < 3 || balls.length === rows, `edit ${edit}: ${balls.length} rows, and ${rows} at first`)
    assert.equal(through, undefined)
  }
  assert.equal(rows, 3)
})

test('a new pushed solid does not pass what the one before it in its place passed', () => {
  const lift = solid('lift', wall([[0, 0], [80, 0]]), { motion: { is: 'carried', at: [40, 0, 0] } }) // prettier-ignore
  const stop = solid('stop', wall([[-50, 60], [150, 60]])) // prettier-ignore
  const crate = (id: string, y: number): Solid => pushed(id, [40, y], box(-10, -10, 10, 10))
  const world = open([floor(), stop, lift, crate('old', 20)], LEVEL)
  let y = 0
  const passes = (one: World): readonly number[] => engineOf(one).passing.flat()
  for (let i = 0; i < 400 && passes(world).length === 0; i++) {
    y = Math.min(world.where('lift').at[1] + 0.5, 40)
    world.carry('lift', { at: [40, y], angle: 0 })
    world.step()
  }
  assert.equal(passes(world).length, 1, 'the squeezed one is let go')
  const next = goOn(world, [floor(), stop, lift, crate('new', -200)])
  assert.deepEqual(passes(next), [])
})

test('without a change, the option changes no bit. After one, the game is a normal one', () => {
  let posts = 0
  for (let seed = 1; seed <= 8; seed++) {
    const worlds = [open(), open()]
    const d = dice(seed)
    randomGame(seed, worlds, (step) => {
      if (step % 40 !== 7) return
      const [never, other] = worlds as [World, World]
      worlds[1] = goOn(other, other.solids)
      if (step % 80 === 7) return
      // Both get the same change. One of them goes through a save again, into a world that is made of the new solids.
      const changed = never.solids.flatMap((one) => {
        const dice = d.next()
        if (dice < 0.1 && one.id !== 'room' && one.id !== 'floor') return []
        return dice < 0.4 && !one.sensor ? [{ ...one, bounce: 0.55 }] : [one]
      })
      // The middle of a ball, or a pushed solid, may be where the new post shall stand. Without the post, nothing is in the way.
      const nextWith = (post_: readonly Solid[]): World => goOn(never, [...changed, ...post_])
      const next = isIn(() => nextWith([solid(`new ${step}`, post(d.between(-200, 200), d.between(-200, 200)))])) ?? nextWith([])
      if (next.solids.at(-1)!.id.startsWith('new')) posts++
      worlds[0] = next
      worlds[1] = open(next.solids, STILL_GRAVITY, 40)
      worlds[1].load(JSON.parse(JSON.stringify(next.save())))
    })
  }
  assert.ok(posts > 20, `${posts} new posts`)
})

test('a table whose numbers differ by the last digit is the same table', () => {
  const bits = new Float64Array(1)
  const whole = new BigInt64Array(bits.buffer)
  const beside = (value: number, by: bigint): number => {
    if (value === 0) return 0
    bits[0] = value
    whole[0]! += by
    return bits[0]
  }
  const ring = (by: bigint): Solid[] =>
    Array.from({ length: 360 }, (_, i) => {
      const [x, y] = [300 * Math.cos((i * Math.PI) / 180), 300 * Math.sin((i * Math.PI) / 180)]
      return solid(`pin ${i}`, post(beside(x, by), beside(y, by)))
    })
  const world = open(ring(0n))
  world.add(state([0, 0, R], [1, 0, 0]))
  const saved = world.save()
  for (const by of [1n, -1n, 4n]) open(ring(by)).load(saved)
  // 300 x sin(180 degrees) is not 0, and in another browser it is another number of this size.
  assert.notEqual(300 * Math.sin(Math.PI), 0)
  const line = (y: number): World => open([solid('pin', post(-300, y))])
  for (const y of [0, -0, 1e-14, -7e-14]) line(y).load(line(300 * Math.sin(Math.PI)).save())
  // On a border of the rounding, the last digit still counts.
  const border = 1 + 2 ** -24
  assert.throws(() => line(beside(border, 1n)).load(line(beside(border, -1n)).save()), { code: 'wrong-save' })
  assert.throws(() => line(100.0001).load(line(100).save()), { code: 'wrong-save' })
})

test('a ball in a loop goes on in a table with one more post', () => {
  const steel = { bounce: 0, grip: 0.2 }
  const loop = solid('loop', { is: 'road', at: [0, 0, 0], angle: 90, width: 40, side: 20, pieces: [{ go: 60 }, { up: 360, radius: 80, shift: 60 }, { go: 900 }] }, steel) // prettier-ignore
  let inBend = 0
  for (const speed of [2.5, 4]) {
    const world = open([loop], LEVEL)
    world.add({ at: [0, 10, R], velocity: [0, speed, 0], spin: [((-speed * 1000) / R) * (180 / Math.PI), 0, 0] })
    // In every step on its way through the loop, all the way up and down.
    const nexts: World[] = []
    for (let i = 0; i < 80; i++) {
      world.step()
      for (const next of nexts) next.step()
      if (world.balls[0]!.z < R + 1) continue
      inBend++
      nexts.push(goOn(world, [loop, solid('new', post(500, 500))]))
    }
    for (const one of [world, ...nexts]) run(one, 40)
    for (const next of nexts) {
      assert.ok(next.balls[0]!.y > 300 && next.balls[0]!.x < -40, `${speed} m/s: it came out at ${next.balls[0]!.y}`)
      assert.ok(near(speedOf(next), speedOf(world), 0.02 * speed), `${speedOf(next)} and not ${speedOf(world)} m/s`)
    }
  }
  assert.ok(inBend > 60, `only ${inBend} saves`)
})

test('what does not fit the changed solids is refused, and the world stays as it was, also what it tells of its last step', () => {
  const pin = (most: number, more: Partial<Solid> = {}): Solid =>
    pushed('pin', [0, 0], box(-10, -10, 10, 10), { r: 2, mass: 1, brake: 0, within: box(-most, -most, most, most), more })
  const post_ = (x: number): Solid => solid('post', post(x, 0, 20))
  const game = open([floor(), pin(400), post_(300)], LEVEL)
  game.push('pin', [4, 0, 0])
  run(game, 5)
  assert.ok(game.where('pin').at[0] > 70)
  const cases: [Solid[], string, RegExp][] = [
    [[floor(), pin(50), post_(300)], 'bad-input', /^pin: its corner at .* is outside of `within`/],
    [[floor(), pin(400), post_(90)], 'place-taken', /^post: it is inside of pin now/],
    [[floor(), pin(400, { bounce: 0.1 }), post_(90)], 'place-taken', /^(post|pin): it is inside of (pin|post) now/],
  ]
  for (const [solids, code, message] of cases) {
    const world = open(solids, LEVEL)
    world.add(state([-200, 60, R], [0, 0, -1]))
    world.step()
    assert.equal(world.hits.length, 1)
    const see = (): unknown => [world.save(), world.hits, world.balls, world.blocked('pin')]
    const before = see()
    assert.throws(() => world.load(game.save(), { solidsMayDiffer: true }), { code, message })
    assert.deepEqual(see(), before)
  }
  // It touches the post, and is let in where it fits.
  assert.equal(goOn(game, [floor(), pin(100), post_(300)]).where('pin').at[0], game.where('pin').at[0])
})

test('a goal that is too far for the new form of a solid does not count', () => {
  const door = (length: number): Solid =>
    solid('door', wall([[0, 0], [length, 0]]), { motion: { is: 'turn', at: [0, 0, 0] } }) // prettier-ignore
  const lift = (length: number): Solid =>
    solid('lift', wall([[0, 300], [length, 300]]), { motion: { is: 'carried', at: [0, 300, 0] } }) // prettier-ignore
  const world = open([door(10), lift(10)])
  world.aim('door', 90)
  world.carry('lift', { at: [0, 300], angle: 90 })
  const same = goOn(world, [door(10), lift(10), solid('new', post(300, 300))])
  const longer = goOn(world, [door(100), lift(100)])
  for (const [one, angle] of [[same, 90], [longer, 0]] as const) {
    one.step()
    assert.deepEqual([one.moved('door'), one.where('lift').angle].map(Math.round), [angle, angle])
  } // prettier-ignore
})

test('a world whose last step was stopped can go on in a changed table, too', () => {
  const world = open([floor()], LEVEL)
  world.add(state([0, 0, 50]))
  const saved = world.save()
  world.force = () => {
    throw new Error('a fault of the game')
  }
  assert.throws(() => world.step())
  world.put(solid('new', post(200, 0)))
  world.load(saved, { solidsMayDiffer: true })
  world.force = null
  world.step()
})

test('a save with more balls than the world may have is refused', () => {
  const world = open([floor()], LEVEL, 2)
  for (const x of [0, 100]) world.add(state([x, 0, R]))
  const small = open([floor()], LEVEL, 1)
  for (const options of [{}, { solidsMayDiffer: true }])
    assert.throws(() => small.load(world.save(), options), { code: 'too-many-balls', message: /full with 1 balls/ })
  assert.equal(small.balls.length, 0)
})

test('the function of the guide makes a world for each save, also if something is now where a crate was at its start', async () => {
  const code = pieceWith('function worldFor').replace(/^worldFor\(.*$/m, '')
  const { worldFor } = await read<{ worldFor: (solids: World['solids']) => World }>(code, 'worldFor')
  const crate = (id: string, x: number): Solid => pushed(id, [x, 0], box(-20, -20, 20, 20), { brake: 0.3 })
  for (const isOff of [false, true]) {
    const world = open([solid('early', post(0, 300)), crate('a', 0), crate('b', 100)], SLOPE, 2)
    for (const id of ['a', 'b']) {
      world.switch(id, false)
      world.jump(id, { at: [id === 'a' ? -200 : 300, 0], angle: 0 })
      world.switch(id, !(isOff && id === 'b'))
    }
    world.put(solid('late', post(100, 0)))
    // It keeps its place in the list, before the crates.
    world.put(solid('early', post(0, 0)))
    world.add(state([-200, 80, R], [0, -1, 0]))
    run(world, 10)
    assert.throws(() => open(world.solids), { code: 'place-taken' })
    const other = worldFor(world.solids)
    other.load(JSON.parse(JSON.stringify(world.save())) as never)
    const changed = worldFor(world.solids.map((one) => (one.id === 'late' ? { ...one, bounce: 0.1 } : one) as Solid))
    changed.load(world.save(), { solidsMayDiffer: true })
    for (const next of [other, changed]) {
      assert.deepEqual([next.isOn('a'), next.isOn('b')], [true, !isOff])
      assert.deepEqual([next.where('a'), next.where('b')], [world.where('a'), world.where('b')])
    }
    for (const one of [world, other]) run(one, 240)
    assert.ok(world.where('a').at[1] < -1, 'the ball has pushed it')
    assert.deepEqual([other.balls, other.where('a')], [world.balls, world.where('a')])
  }
})
