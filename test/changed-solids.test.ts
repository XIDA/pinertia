// A running game goes on in a table that somebody has changed: `load` with `solidsMayDiffer`. And a last digit is no change.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Sensor, Solid, World } from '../src/index.ts'
import { randomGame } from './random-game.ts'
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
const STILL_GRAVITY = [0, 0, 0] as const
const speedOf = ({ balls: [ball] }: World): number => Math.hypot(ball!.vx, ball!.vy, ball!.vz)

test('each solid that moves goes on as it was when only its bounce changes', () => {
  const table = (bounce: number, more: Partial<Solid> = {}): Solid[] => [
    floor(),
    { ...flipper('bat', 0, 0, 1), bounce },
    solid('door', wall([[300, 0], [340, 0]]), { bounce, motion: { is: 'slide', along: [0, 1, 0] } }),
    solid('vane', wall([[300, 200], [340, 200]]), { bounce, motion: { is: 'turn', at: [300, 200, 0] } }),
    solid('lift', wall([[0, 300], [40, 300]]), { bounce, motion: { is: 'carried', at: [0, 300, 0] } }),
    pushed('pin', [0, 500], box(-10, -10, 10, 10), { r: 2, weight: 1, brake: 0.05, within: box(-300, 400, 300, 700), more: { bounce, ...more } }),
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

test('a pushed solid brings its new weight, and one that is new starts as it was put', () => {
  const pin = (weight: number): Solid => pushed('pin', [0, 0], box(-10, -10, 10, 10), { r: 2, weight, brake: 0, within: box(-300, -300, 300, 300) }) // prettier-ignore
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

test('without a change, the option changes no bit. After one, the game is a normal one', () => {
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
      const next = goOn(never, [...changed, solid(`new ${step}`, post(d.between(-200, 200), d.between(-200, 200)))])
      worlds[0] = next
      worlds[1] = open(next.solids)
      worlds[1].load(JSON.parse(JSON.stringify(next.save())))
    })
  }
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
