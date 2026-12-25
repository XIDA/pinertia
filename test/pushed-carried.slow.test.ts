// Pushed solids against everything that the game moves: carried solids on any way, arms with arcs, slow bats, and floors above them.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Shape, Solid, XY, XYZ } from '../src/index.ts'
import { box, LEVEL, MANY, pushed, randomOutline, round, type PushedOptions } from './pushed-shapes.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { ballOf, dice, flipper, floor, near, open, R, run, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'
import { WatchPushed } from './watch-pushed.ts'

const ROOM = box(-250, -250, 250, 250)
const room = solid('room', wall([...ROOM, ROOM[0]!], 5, 0, 60))
const within = box(-244, -244, 244, 244)
const closed = (corners: readonly XY[], r = 4): Shape => wall([...corners, corners[0]!], r, 0, 40)
const carried = (id: string, shape: Shape | readonly Shape[], at: XY, letsGo: boolean): Solid =>
  solid(id, shape, { motion: { is: 'carried', at: [...at, 0], letsGo }, bounce: 0.4, tag: 'hunter' })

/** Puts some random ones into the free places of a table. */
function fill(physics: World, d: ReturnType<typeof dice>, count: number, options: PushedOptions = {}): Solid[] {
  const placed: Solid[] = []
  for (let i = 0; placed.length < count && i < 300; i++) {
    const { corners, r } = randomOutline(d)
    const more = { bounce: d.next(), grip: 0.2 }
    const at: XY = [d.between(-190, 190), d.between(-190, 190)]
    const it = pushed(`p${i}`, at, corners, { r, mass: d.between(0.2, 10), brake: 0.03, within, more, ...options })
    try {
      physics.put(it)
      placed.push(it)
    } catch {
      // Another place.
    }
  }
  return placed
}

test('a carried solid that hunts and turns never gets into a pushed one', () => {
  let touches = 0
  for (let seed = 0; seed < 8 * MANY; seed++) {
    const d = dice(3100 + seed)
    const shape = d.pick([closed(round(5, 40)), closed(box(-35, -20, 35, 20)), wall([[-50, 0], [50, 0]], 5, 0, 40)]) // prettier-ignore
    const hunter = carried('hunter', shape, [0, 0], false)
    const solids = [room, hunter]
    const physics = open(solids, SLOPE, 2)
    const others = fill(physics, d, 5)
    const watch = new WatchPushed(physics, [...solids, ...others])
    const [turn, speed] = [d.between(-2, 2), d.between(1, 9)]
    for (let k = 0; k < 160; k++) {
      const { at, angle } = physics.where('hunter')
      const [x, y] = physics.where(others[Math.floor(k / 40) % others.length]!.id).at
      const far = Math.hypot(x - at[0], y - at[1])
      const share = far > speed ? speed / far : 0
      physics.carry('hunter', { at: [at[0] + (x - at[0]) * share, at[1] + (y - at[1]) * share], angle: angle + turn })
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${k}`)
      touches += physics.pushedHits.filter(({ otherTag }) => otherTag === 'hunter').length
    }
  }
  assert.ok(touches > 20, `${touches} touches`)
})

test('an arm with an arc, a ring with a gap, and a sliding hook never get into a pushed one', () => {
  let touches = 0
  for (let seed = 0; seed < 8 * MANY; seed++) {
    const d = dice(3300 + seed)
    const [start, sweep] = [d.between(0, 360), d.between(90, 330)]
    const arc: Shape = { is: 'arc', at: [40, 0], radius: d.between(30, 60), start, sweep, thick: 10, bottom: 0, top: 40 }
    const isSlide = seed % 2 === 1
    const arm = solid('arm', arc, { motion: isSlide ? { is: 'slide', along: [0, 1, 0] } : { is: 'turn', at: STILL } })
    const solids = [room, arm]
    const physics = open(solids, SLOPE, 2)
    const others = fill(physics, d, 6)
    const watch = new WatchPushed(physics, [...solids, ...others])
    const speed = d.between(1, 5)
    for (let k = 0; k < 160; k++) {
      const q = physics.moved('arm')
      physics.aim('arm', isSlide ? Math.max(-100, Math.min(100, q + (k % 80 < 40 ? speed : -speed))) : q + speed)
      if (k % 40 === 0) for (const { id } of others) physics.push(id, [d.between(-2, 2), d.between(-2, 2), 0])
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${k}`)
      touches += physics.pushedHits.length
    }
  }
  assert.ok(touches > 100, `${touches} touches`)
})

test('two of them on one slow bat never stop the game', () => {
  let strained = 0
  for (let seed = 0; seed < 5 * MANY; seed++) {
    const d = dice(5178 + seed)
    const bat = flipper('bat', 0, 0, 1, { tipSpeed: { up: d.between(1, 3), down: 1 }, tipMass: d.pick([0.1, 0.3]) })
    const solids: Solid[] = [bat, solid('wall', wall([[80, -100], [80, 200]], 5, 0, 60))] // prettier-ignore
    const physics = open(solids, LEVEL)
    for (const x of [22, 52]) {
      const weight = d.pick([1, 3, 10])
      const it = pushed(`x${x}`, [x, 40 + d.between(0, 5)], round(2, 6, d.between(0, 3)), { r: 7, mass: weight, brake: 0.1 })
      physics.put(it)
      solids.push(it)
    }
    const watch = new WatchPushed(physics, solids)
    for (let k = 0; k < 160; k++) {
      if (k % 30 === 0) physics.power('bat', k % 60 === 0)
      for (const id of ['x22', 'x52']) physics.pull(id, [0, -6, 0])
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${k}`)
    }
    strained += watch.watch.strained
  }
  assert.ok(strained <= 5 * MANY, `${strained} steps were too busy`)
})

test('a carried solid that squeezes one at a wall goes through it after a quarter of a second, and it is there again after that', () => {
  const physics = open([room, carried('hunter', closed(box(-20, -20, 20, 20)), [0, 0], true), pushed('it', [180, 0], [[0, 0]], { r: 20, within })]) // prettier-ignore
  let passedAt = -1
  for (let k = 0; k < 300 && passedAt < 0; k++) {
    const { at } = physics.where('hunter')
    physics.carry('hunter', { at: [Math.min(200, at[0] + 2), 0], angle: 0 })
    physics.step()
    if (physics.where('hunter').at[0] > 195) passedAt = k
  }
  assert.ok(passedAt > 60 && passedAt < 240, `after ${passedAt} steps`)
  for (let k = 0; k < 100; k++) {
    physics.carry('hunter', { at: [physics.where('hunter').at[0] - 3, 0], angle: 0 })
    physics.step()
  }
  const [{ at: hunter }, { at: it }] = [physics.where('hunter'), physics.where('it')]
  assert.ok(it[0] - hunter[0] > 44, `${it[0]} and ${hunter[0]}`)
  physics.push('it', [-2, 0, 0])
  const seen: string[] = []
  for (let k = 0; k < 240; k++) {
    physics.step()
    seen.push(...physics.pushedHits.filter(({ solid }) => solid === 'it').map(({ otherTag }) => otherTag))
  }
  assert.ok(seen.includes('hunter'), 'they meet again')
})

test('ramps and raised floors stop it, and it slides under what is higher', () => {
  const ramp = solid('ramp', { is: 'road', path: [[0, 0, 0], [0, 200, 80]], width: 60, side: 10 }, { tag: 'ramp' }) // prettier-ignore
  const plate = (z: number): Solid =>
    solid('plate', { is: 'floor', z, outline: box(100, -50, 200, 50) as XY[] }, { bounce: 0.5, tag: 'plate' })
  const lift = (z: number): World => open([floor(), ramp, plate(z), pushed('it', [-100, 100], [[0, 0]], { r: 15 })])
  const physics = lift(20)
  physics.push('it', [2, 0, 0])
  const by: string[] = []
  for (let k = 0; k < 60; k++) {
    physics.step()
    by.push(...physics.pushedHits.filter(({ solid }) => solid === 'it').map(({ otherTag }) => otherTag))
  }
  assert.deepEqual(by, ['ramp'])
  assert.ok(physics.where('it').at[0] < -45)
  for (const [z, stops] of [
    [20, true],
    [45, false],
  ] as const) {
    const table = lift(z)
    table.switch('it', false)
    table.jump('it', { at: [60, 0], angle: 0 })
    table.switch('it', true)
    table.push('it', [2, 0, 0])
    run(table, 60)
    assert.equal(table.where('it').at[0] < 90, stops, `a plate at ${z} mm`)
  }
})

test('a ball lies on top of one, rides along, and falls when it is gone', () => {
  const gravity: XYZ = [0, 0, -9.81]
  const physics = open([floor(), pushed('it', [0, 0], box(-30, -30, 30, 30), { to: 25, mass: 5 })], gravity)
  physics.add(state([0, 0, 25 + R]))
  run(physics, 60)
  assert.ok(near(ballOf(physics).z, 25 + R, 1e-6))
  assert.deepEqual(physics.touching(ballOf(physics).id), ['it'])
  physics.push('it', [0.2, 0, 0])
  run(physics, 60)
  const [ball, it] = [ballOf(physics), physics.where('it')]
  assert.ok(ball.x > 1 && ball.x < it.at[0] && near(ball.z, 25 + R, 1e-6), `${ball.x} on ${it.at[0]}`)
  physics.switch('it', false)
  run(physics, 60)
  assert.ok(near(ballOf(physics).z, R, 0.5))
})

test('a slow carried part pushes back a solid that a force holds against it, also after it had to stop', () => {
  for (const pull of [2, 10, 50])
    for (const speed of [0.05, 0.3]) {
      const bar = carried('bar', wall([[-60, 0], [60, 0]], 5, 0, 40), [0, 0], false) // prettier-ignore
      const physics = open([bar, pushed('it', [0, 60], [[0, 0]], { r: 20 })], LEVEL)
      const go = (steps: number): void => {
        for (let k = 0; k < steps; k++) {
          const [x, y] = physics.where('bar').at
          physics.carry('bar', { at: [x, y + speed * STEP * 1000], angle: 0 })
          physics.pull('it', [0, -pull, 0])
          physics.step()
        }
      }
      go(120)
      if (!(physics instanceof RunningWorld)) throw new Error('This is no world of this engine.')
      physics['solver'].movers[0]!.slowed = 0
      const from = physics.where('bar').at[1]
      go(240)
      const way = physics.where('bar').at[1] - from
      assert.ok(way > speed * 1000 * 0.9, `${pull} m/s², ${speed} m/s: only ${way} mm in a second`)
    }
})

test('a gate that had to stop for a pushed solid at a wall goes on when the wall is gone', () => {
  for (const weight of [0.2, 2, 10]) {
    const gate = solid('gate', wall([[-60, 0], [60, 0]]), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
    const it = pushed('it', [0, 40], [[-20, 0], [20, 0]], { r: 15, mass: weight, brake: 0.3 }) // prettier-ignore
    const physics = open([floor(), gate, solid('stop', wall([[-60, 80], [60, 80]])), it], SLOPE) // prettier-ignore
    const go = (steps: number): void => {
      for (let k = 0; k < steps; k++) {
        physics.aim('gate', physics.moved('gate') + 0.1 * STEP * 1000)
        physics.step()
      }
    }
    go(240)
    assert.ok(physics.blocked('gate') && physics.blocked('it'), 'it is squeezed between gate and wall')
    const from = physics.moved('gate')
    physics.switch('stop', false)
    go(240)
    assert.ok(physics.moved('gate') - from > 95, `weight ${weight}: only ${physics.moved('gate') - from} mm in a second`)
    assert.equal(physics.blocked('it'), false)
  }
})
