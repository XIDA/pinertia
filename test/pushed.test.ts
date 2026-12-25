// Solids that balls push: what they do when they meet a ball, a wall, a bat, or each other, against known answers.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Sensor, Solid, PushedHit, XY, XYZ } from '../src/index.ts'
import { box, LEVEL, MANY, pushed, randomOutline } from './pushed-shapes.ts'
import { ballOf, dice, flipper, floor, near, open, post, R, run, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'
import { shareAt, lossOf } from '../src/base/rubber.ts'
import { WatchPushed } from './watch-pushed.ts'

const square = box(-20, -20, 20, 20)
const smooth = { bounce: 0.5, grip: 0 }
const velocityOf = (physics: World, id = 'it'): XY => physics.where(id).velocity as XY

/** Runs and collects what the solids touch. `at` counts from the first step. */
function touchesOf(physics: World, steps: number, before?: () => void): PushedHit[] {
  const seen: PushedHit[] = []
  for (let i = 0; i < steps; i++) {
    before?.()
    physics.step()
    seen.push(...physics.pushedHits.map((touch) => ({ ...touch, after: touch.after + i * STEP })))
  }
  return seen
}

test('a ball gives its push to a solid of any weight, at the exact moment', () => {
  for (const weight of [0.2, 0.5, 1, 3, 10]) {
    const physics = open([pushed('it', [0, 0], square, { mass: weight, more: smooth })])
    physics.add(state([-60, 5, 20], [2, 0, 0]))
    const [hit] = run(physics, 10)
    assert.ok(hit && hit.solid === 'it' && near(hit.speed, 2, 1e-9))
    // 60 mm less its half (20), its rounding (5), and the ball.
    assert.ok(near(hit.after, (60 - 25 - R) / 2000, 1e-9), `after ${hit.after}`)
    assert.ok(near(hit.place[0], -25, 1e-9) && near(hit.away[0], -1, 1e-12))
    const speed = (2 * 1.5) / (1 + weight)
    assert.ok(near(velocityOf(physics)[0], speed, 1e-9), `weight ${weight}: ${velocityOf(physics)[0]} and not ${speed}`)
    assert.ok(near(ballOf(physics).vx, 2 - speed * weight, 1e-9))
  }
})

test('it never turns, rises, or falls, and the slope does not pull it', () => {
  const it = pushed('it', [0, 0], square)
  const physics = open([floor(), it], SLOPE)
  physics.add(state([-60, 19, 60], [3, 0, -3]))
  run(physics, 100)
  const { at, angle } = physics.where('it')
  assert.ok(at[0] > 20 && angle === 0 && physics.moved('it') === 0)
  const still = open([floor(), it], SLOPE)
  run(still, 240)
  assert.deepEqual(still.where('it').at, [0, 0])
})

test('its brake stops it after the right way', () => {
  const physics = open([pushed('it', [0, 0], square, { brake: 1.5 / 9.81 })], LEVEL)
  physics.push('it', [0.9, 1.2, 0])
  run(physics, 300)
  const { at, velocity } = physics.where('it')
  // v² / 2a, and one half step more or less.
  assert.ok(near(Math.hypot(...at), (1.5 ** 2 / 3) * 1000, 4), String(at))
  assert.deepEqual(
    velocity.map((speed) => Math.abs(speed)),
    [0, 0],
  )
  assert.ok(near(at[1] / at[0], 4 / 3, 1e-9), 'on a straight way')
})

test('its brake is a share of its weight, also when gravity changes, and a slope does not pull it', () => {
  const physics = open([pushed('it', [-900, 0], square, { brake: 0.1 })])
  /** What it loses in 0.1 s, in m/s². */
  const loss = (gravity: XYZ): number => {
    physics.gravity = gravity
    physics.push('it', [2 - velocityOf(physics)[0], 0, 0])
    run(physics, 24)
    return (2 - velocityOf(physics)[0]) * 10
  }
  assert.ok(near(loss(LEVEL), 0.981, 1e-9))
  assert.ok(near(loss([0, 0, -9.81 * 0.165]), 0.981 * 0.165, 1e-9), 'on the Moon')
  assert.ok(near(loss([0, -8.5, -4.9]), 0.49, 1e-9), 'only what presses it on the table counts')
  assert.equal(loss(STILL), 0, 'in space it slides on')
  assert.equal(loss([0, 0, 9.81]), 0, 'and also when gravity lifts it off')
  assert.equal(velocityOf(physics)[1], 0)
})

test('a pull lasts for one step, and its brake works against it', () => {
  const physics = open([pushed('it', [0, 0], square, { brake: 0.1 })], LEVEL)
  physics.pull('it', [0, 0.98, 0])
  physics.step()
  assert.deepEqual(velocityOf(physics), [0, 0], 'weaker than its brake')
  physics.pull('it', [0, 2.981, 5])
  physics.step()
  assert.ok(near(velocityOf(physics)[1], 2 * STEP, 1e-12), String(velocityOf(physics)[1]))
  physics.step()
  assert.ok(near(velocityOf(physics)[1], (2 - 0.981) * STEP, 1e-12), 'after that, there is only its brake')
  assert.throws(() => physics.pull('it', [NaN, 0, 0]), /Fix:/)
  assert.throws(() => physics.push('it', [Infinity, 0, 0]), /Fix:/)
  assert.throws(() => physics.push('nobody', [1, 0, 0]), /Fix:/)
  assert.throws(() => physics.pull('nobody', [1, 0, 0]), /Fix:/)
})

test('pulls of one step add up, and their order changes no bit', () => {
  const pulls: XYZ[] = [[0.1, 1e9, 0], [0.2, 7.3, 0], [0.3, -1e9, 0], [-0.7, 1e-3, 0]] // prettier-ignore
  const after = (list: readonly XYZ[]): XY => {
    const physics = open([pushed('it', [0, 0], square)], LEVEL)
    for (const by of list) physics.pull('it', by)
    physics.step()
    return velocityOf(physics)
  }
  const right = after(pulls)
  assert.ok(near(right[0], -0.1 * STEP, 1e-15) && near(right[1], 7.301 * STEP, 1e-8), `${right}`)
  for (let first = 0; first < 4; first++) {
    const turned = [...pulls.slice(first), ...pulls.slice(0, first)]
    assert.deepEqual([after(turned), after(turned.toReversed())], [right, right])
  }
})

test('a pull that no number can hold stops with its name and a repair, and a smaller one keeps it on its table', () => {
  const pullWith = (by: number): World => {
    const physics = open([pushed('it', [0, 0], square)], LEVEL)
    physics.add(state([60, 0, R]))
    for (let i = 0; i < 5; i++) {
      physics.pull('it', [by, by / 3, 0])
      physics.pull('it', [by, by / 3, 0])
      physics.step()
    }
    return physics
  }
  assert.throws(() => pullWith(1.7e308), /^PinertiaError: it: it was pulled so hard[\s\S]*Fix: pull less/)
  for (const by of [1e4, 1e6, 1e100, 1e160]) {
    const { at, velocity } = pullWith(by).where('it')
    assert.ok([...at, ...velocity].every(Number.isFinite) && at.every((x) => Math.abs(x) <= 1000), `${by}: at ${at}`)
  }
})

test('a jump ends a pull that waits for its step', () => {
  const physics = open([pushed('it', [0, 0], square)], LEVEL)
  physics.pull('it', [5, 0, 0])
  physics.switch('it', false)
  physics.jump('it', { at: [0, 0], angle: 0 })
  physics.switch('it', true)
  physics.step()
  assert.deepEqual(velocityOf(physics), [0, 0])
})

test('a pull that waits for its step is in a saved game', () => {
  const make = (): World => open([pushed('it', [0, 0], square, { brake: 0.1 })], LEVEL)
  const [one, two] = [make(), make()]
  one.pull('it', [5, 3, 0])
  two.load(JSON.parse(JSON.stringify(one.save())))
  for (const physics of [one, two]) run(physics, 2)
  assert.ok(velocityOf(one)[0] > 0)
  assert.deepEqual(two.where('it'), one.where('it'))
})

test('a saved game with a missing number is refused, and the running game goes on with its solids', () => {
  const make = (): World => open([pushed('it', [0, 0], square)], LEVEL)
  const [one, two] = [make(), make()]
  for (const physics of [one, two]) physics.push('it', [-3, 0, 0])
  const broken = JSON.parse(JSON.stringify(two.save()).replace('-3', 'null'))
  assert.throws(() => two.load(broken), /^PinertiaError: This saved game: "vx" of ball 1 [^]*Fix:/)
  for (const physics of [one, two]) run(physics, 2)
  assert.deepEqual(two.save(), one.save())
})

test('it bounces from walls with the bounce of the wall, and never leaves its area', () => {
  const within = box(-150, -100, 150, 1000)
  const sides = solid('sides', wall([[100, -200], [100, 200]], 5), { bounce: 0.6, tag: 'wall' }) // prettier-ignore
  const physics = open([sides, pushed('it', [0, 0], square, { within })])
  physics.push('it', [2, 0, 0])
  const [first, second] = touchesOf(physics, 12)
  assert.ok(first && second && physics.pushedHits.length === 0)
  assert.deepEqual([first.solid, first.other, first.otherTag], ['it', 'sides', 'wall'])
  assert.deepEqual([second.solid, second.other, second.otherTag], ['sides', 'it', ''])
  assert.ok(near(first.after, (95 - 25) / 2000, 1e-9) && near(first.speed, 2, 1e-9) && near(first.away[0], -1, 1e-12))
  assert.ok(near(first.place[0], 95, 1e-9) && near(second.away[0], 1, 1e-12))
  assert.ok(near(velocityOf(physics)[0], -1.2, 1e-9))
  const seen = touchesOf(physics, 200)
  assert.deepEqual(new Set(seen.map(({ other }) => other)), new Set(['it', 'sides']), 'nobody hears of the edge of the area')
  assert.ok(physics.where('it').at[0] >= -125 - 1e-3)
  physics.push('it', [0, -3, 0])
  let lowest = 0
  touchesOf(physics, 60, () => (lowest = Math.min(lowest, physics.where('it').at[1])))
  assert.ok(lowest < -65 && lowest > -75, String(lowest))
})

test('balls do not feel the area of a pushed solid', () => {
  const physics = open([pushed('it', [0, 0], square, { within: box(-50, -50, 50, 50) })])
  physics.add(state([-100, 40, 20], [5, 0, 0]))
  assert.deepEqual(run(physics, 12), [])
  assert.equal(physics.isFree([50, 40, 20], R), true)
})

test('it stays in its area after a load, too', () => {
  const build = (): World => open([pushed('it', [0, 0], square, { within: box(-50, -50, 50, 50) })])
  const physics = build()
  physics.push('it', [1, 0, 0])
  physics.step()
  const loaded = build()
  loaded.load(physics.save())
  let farthest = 0
  for (let i = 0; i < 60; i++) {
    physics.step()
    loaded.step()
    assert.deepEqual(loaded.where('it'), physics.where('it'))
    farthest = Math.max(farthest, loaded.where('it').at[0])
  }
  // The area less its half (20) and its rounding (5).
  assert.ok(near(farthest, 25, 5) && farthest < 25 + 1e-3, String(farthest))
})

test('a hard hit on rubber bounces less, from a ball and from another pushed solid', () => {
  for (const fast of [0.8, 0.4]) {
    const more = { bounce: { slow: 0.8, fast }, grip: 0 }
    const share = (speed: number): number => shareAt(0.8, lossOf(more.bounce), speed)
    const physics = open([pushed('a', [0, 0], [[0, 0]], { r: 20, more })]) // prettier-ignore
    physics.add(state([-50, 0, R], [5, 0, 0]))
    run(physics, 10)
    const ball = ballOf(physics)
    assert.ok(near(physics.where('a').velocity![0] - ball.vx, 5 * share(5), 1e-6))
    physics.put(pushed('b', [300, 0], [[0, 0]], { r: 20, more: { ...more, bounce: 0.3 } })) // prettier-ignore
    const { velocity } = physics.where('a')
    run(physics, 30)
    const apart = physics.where('b').velocity![0] - physics.where('a').velocity![0]
    assert.ok(near(apart, velocity![0] * share(velocity![0]), 1e-6), `${apart} m/s`)
  }
})

test('two pushed solids keep their push together, whatever they weigh', () => {
  const d = dice(77)
  let met = 0
  for (let i = 0; i < 300; i++) {
    const [one, two] = [randomOutline(d), randomOutline(d)]
    const [m1, m2] = [d.between(0.2, 10), d.between(0.2, 10)]
    const bounce = d.next()
    const solids = [
      pushed('one', [-60, 0], one.corners, { r: one.r, mass: m1, more: { bounce, grip: 0 } }),
      pushed('two', [60, d.between(-40, 40)], two.corners, { r: two.r, mass: m2, more: { bounce: 0, grip: 0 } }),
    ]
    let physics: World
    try {
      physics = open(solids)
    } catch {
      continue
    }
    const v: XY = [d.between(1, 6), d.between(-1, 1)]
    physics.push('one', [...v, 0])
    const [touch] = touchesOf(physics, 16)
    if (!touch) continue
    met++
    const [a, b] = [velocityOf(physics, 'one'), velocityOf(physics, 'two')]
    for (const axis of [0, 1] as const) assert.ok(near(m1 * a[axis] + m2 * b[axis], m1 * v[axis], 1e-9), `${i}`)
    const apart = (a[0] - b[0]) * touch.away[0] + (a[1] - b[1]) * touch.away[1]
    assert.ok(near(apart, bounce * touch.speed, 1e-9), `${i}: ${apart} apart after ${touch.speed}, bounce ${bounce}`)
  }
  assert.ok(met > 150, `${met} met`)
})

test('a bat throws a pushed solid, and a heavy one less', () => {
  const speeds: number[] = []
  for (const weight of [0.5, 1, 3]) {
    const solids: Solid[] = [flipper('bat', 0, 0, 1), pushed('it', [50, 30], [[0, 0]], { r: 14, mass: weight })]
    const physics = open(solids)
    const watch = new WatchPushed(physics, solids)
    physics.power('bat', true)
    for (let k = 0; k < 30; k++) assert.equal(watch.step(), undefined, `weight ${weight}, step ${k}`)
    speeds.push(Math.hypot(...velocityOf(physics)))
  }
  assert.ok(speeds[0]! > speeds[1]! && speeds[1]! > speeds[2]! && speeds[2]! > 1, speeds.join(', '))
})

test('nothing is ever inside of anything in rooms full of balls, bats, arms, arcs, and pushed solids', () => {
  let [touches, deepest, strained] = [0, 0, 0]
  for (let seed = 0; seed < 6 * MANY; seed++) {
    const d = dice(900 + seed)
    const within = box(-245, -245, 245, 245)
    const fixed: Solid[] = [
      floor(-300, -300, 300, 300),
      solid('room', wall([...box(-250, -250, 250, 250), [-250, -250]], 5, 0, 200), { bounce: 0.5, tag: 'wall' }),
      solid('ring', { is: 'arc', at: [140, 140], radius: 45, start: d.between(0, 360), sweep: d.between(60, 300), thick: 8, bottom: 0, top: 40 }), // prettier-ignore
      solid('round', { is: 'arc', at: [-150, 150], radius: 95, start: 90, sweep: 90, thick: 10, bottom: 0, top: 40 }),
      flipper('left', -100, -150, 1),
      flipper('right', 100, -150, -1),
      solid('arm', wall([[-50, 0], [50, 0]], 4), { motion: { is: 'turn', at: [0, 0, 0] } }), // prettier-ignore
      solid('post', post(-100, 0, 8), { bounce: 0.9 }),
    ]
    const solids = [...fixed]
    const physics = open(fixed, SLOPE, 6)
    for (let i = 0; solids.length < fixed.length + 6 && i < 200; i++) {
      const { corners, r } = randomOutline(d)
      const more = { bounce: d.next(), grip: d.between(0, 0.5) }
      const options = { r, mass: d.between(0.2, 10), brake: d.pick([0, 0.05]), within, more }
      const it = pushed(`p${i}`, [d.between(-200, 200), d.between(-200, 200)], corners, options)
      try {
        physics.put(it)
        solids.push(it)
      } catch {
        // It would start inside of something.
      }
    }
    for (let i = 0; i < 400 && physics.balls.length < 6; i++) {
      const at: XYZ = [d.between(-200, 200), d.between(-200, 200), R]
      if (physics.isFree(at, R)) physics.add({ ...state(at, [d.between(-3, 3), d.between(-3, 3), 0]), mass: d.pick([0.3, 1, 3]) })
    }
    const watch = new WatchPushed(physics, solids)
    const turn = d.between(-3, 3)
    for (let k = 0; k < 240; k++) {
      if (k % 40 === 0) physics.power('left', k % 80 === 0)
      if (k % 30 === 0) physics.power('right', k % 60 === 0)
      physics.aim('arm', physics.moved('arm') + turn)
      if (k % 60 === 0) for (const { id } of physics.balls) physics.push(id, [d.between(-3, 3), d.between(-3, 3), 0])
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${k}`)
      touches += physics.pushedHits.length
    }
    deepest = Math.max(deepest, watch.deepest, watch.watch.deepest)
    strained += watch.watch.strained
  }
  assert.ok(touches > 50, `${touches} touches`)
  assert.ok(strained <= 5 * MANY, `the solver gave up ${strained} times`)
  assert.ok(deepest < 0.0105)
})

test('a ground changes the brake of a rolling ball, and never that of a pushed solid', () => {
  const LONG = box(-3000, -3000, 9000, 3000)
  const ground = (id: string, x0: number, x1: number, brake: number): Sensor =>
    ({ id, sensor: true, brake, shapes: [{ is: 'floor', outline: box(x0, -500, x1, 500), z: 0 }] }) // prettier-ignore
  const table = { ...floor(-3000, -3000, 9000, 3000), brake: 0.03, grip: 0.5 }
  const brakes = (x: number): [number, number] => {
    const it = pushed('it', [x, 0], square, { brake: 0.05, within: LONG })
    const physics = open([ground('sand', 500, 1000, 0.3), it, table, ground('ice', 1000, 1500, 0)], LEVEL)
    physics.push('it', [1, 0, 0])
    physics.add(state([x, 200, R], [1, 0, 0], [0, 180_000 / R / Math.PI, 0]))
    // Not from the first step on: there the ball only gets half of the push that presses it on the table.
    physics.step()
    const before = [velocityOf(physics)[0], ballOf(physics).vx] as const
    run(physics, 24)
    return [before[0] - velocityOf(physics)[0], before[1] - ballOf(physics).vx].map((v) => v / 0.1 / 9.81) as [number, number]
  }
  for (const [x, balls] of [
    [0, 0.03],
    [510, 0.3],
    [1010, 0],
  ] as const) {
    const [shape, ball] = brakes(x)
    assert.ok(near(shape, 0.05, 1e-6) && near(ball, balls, 0.0005), `at ${x}: ${shape} and ${ball}`)
  }
})

test('when a game pushes it downhill in each step, it lies still from the tangent of the slope on, and a ball from 5/7 of it', () => {
  const [, down, onto] = SLOPE
  const slides = (brake: number): boolean => {
    const physics = open([pushed('it', [0, 0], square, { brake })], SLOPE)
    for (let i = 0; i < 240; i++) {
      physics.push('it', [0, down * STEP, 0])
      physics.step()
    }
    return velocityOf(physics)[1] < -0.001
  }
  const rolls = (brake: number): boolean => {
    const physics = open([{ ...floor(), brake, grip: 0.5 }], SLOPE)
    physics.add(state([0, 0, R]))
    run(physics, 240)
    return ballOf(physics).vy < -0.001
  }
  const tangent = down / onto
  for (const [moves, limit] of [
    [slides, tangent],
    [rolls, (tangent * 5) / 7],
  ] as const) {
    assert.equal(moves(limit * 0.98), true)
    assert.equal(moves(limit * 1.02), false)
  }
})
