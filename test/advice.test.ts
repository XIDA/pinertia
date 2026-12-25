// What the guide says with its advice is true: how long a flipper swings, where a ball gets stuck, what a crate meets, and how a hole and a magnet hold a ball.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Answer, Hit, Solid, World } from '../src/index.ts'
import { slope } from '../src/base/slope.ts'
import { Stuck } from '../src/testing/stuck.ts'
import { pieceWith, read } from './guide.ts'
import { box, pushed } from './pushed-shapes.ts'
import {
  ballOf,
  crossed,
  dice,
  flipper,
  floor,
  near,
  open,
  R,
  run,
  sensor,
  solid,
  state,
  STEP,
  wall as fence,
} from './support.ts'

const NOTHING = [0, 0, 0] as const
const wall = (id: string, y: number, more: Partial<Solid>): Solid => ({
  id,
  shapes: [{ is: 'wall', path: [[-500, y], [500, y]], thick: 10, top: 60 }],
  bounce: 0.5,
  grip: 0.2,
  ...more,
}) // prettier-ignore

test('tipSpeed is 2 x reach x angle / time, up and down, with the round end in the reach', () => {
  const d = dice(1)
  for (let i = 0; i < 100; i++) {
    const [length, thickEnd, angle] = [d.between(30, 120), d.between(4, 20), d.between(20, 120)]
    const tipSpeed = { up: d.between(2, 11), down: d.between(1, 8) }
    const world = open([
      {
        id: 'flipper',
        shapes: [{ is: 'wall', path: [[0, 0], [length, 0]], thick: 20, thickEnd, top: 20 }], // prettier-ignore
        motion: { is: 'hinge', at: [0, 0, 0], stops: [0, angle], tipSpeed },
        bounce: 0.5,
        grip: 0.2,
      },
    ], NOTHING) // prettier-ignore
    for (const [on, speed] of [
      [true, tipSpeed.up],
      [false, tipSpeed.down],
    ] as const) {
      // prettier-ignore
      const seconds = (2 * ((length + thickEnd / 2) / 1000) * ((angle * Math.PI) / 180)) / speed
      world.power('flipper', on)
      const steps = Math.floor(seconds / STEP - 1e-6)
      for (let step = 0; step < steps; step++) world.step()
      // Evenly faster: after a share of the time, it has gone the square of this share.
      const gone = on ? world.moved('flipper') : angle - world.moved('flipper')
      assert.ok(Math.abs(gone / angle - ((steps * STEP) / seconds) ** 2) < 1e-6, `${i}: ${gone} of ${angle} degrees`)
      world.step()
      assert.ok(Math.abs(world.moved('flipper') - (on ? angle : 0)) < 1e-9, `${i}: ${world.moved('flipper')} and not at the stop`)
    }
  }
})

test('a door that gets a new place in each fourth step throws a ball four times as fast', () => {
  const fastest = (every: number): number => {
    const world = open([wall('door', 0, { motion: { is: 'slide', along: [0, 1, 0] } })], NOTHING)
    world.add({ at: [0, 18.5, 30] })
    let most = 0
    for (let step = 1; step <= 60; step++) {
      if (step % every === 0) world.aim('door', 500 * STEP * step)
      world.step()
      most = Math.max(most, world.balls[0]!.vy)
    }
    return most
  }
  assert.ok(Math.abs(fastest(1) - 0.75) < 0.01, `${fastest(1)} m/s`)
  assert.ok(Math.abs(fastest(4) - 3) < 0.01, `${fastest(4)} m/s`)
})

test('between two close walls, `decide` makes a ball far faster in one step, and a limit in its answer holds', () => {
  const fastest = (decide: (hit: Hit) => Answer): number => {
    const world = open([wall('low', -19.5, { decide }), wall('high', 19.5, { decide })], NOTHING)
    world.add({ at: [0, 0, 30], velocity: [0, 1, 0] })
    let most = 0
    for (let step = 0; step < 60; step++) {
      world.step()
      most = Math.max(most, Math.abs(world.balls[0]!.vy))
    }
    return most
  }
  assert.ok(fastest(({ speed }) => speed + 3) > 300)
  assert.equal(
    fastest(({ speed }) => Math.min(speed + 3, 10)),
    10,
  )
})

const TABLE = slope(6.5)
/** A crate that a ball does not push along. */
const HEAVY = { r: 2, mass: 2, brake: 0.3 }
/** Plays for 15 s, and says if a ball came to rest somewhere. */
function getsStuck(world: World): boolean {
  const stuck = new Stuck(world)
  for (let step = 0; step < 15 / STEP; step++) {
    world.step()
    if (stuck.look()) return true
  }
  return false
}

test('under a road with closed sides, a ball gets stuck if the upper end is open', () => {
  for (const isClosed of [false, true]) {
    const at = (y: number): number => (y * 66) / 250 - 2
    const sides = [-19, 19].flatMap((x) => [40, 80, 120, 160, 200].map((y) => fence([[x, y], [x, y + 40]], 2, 0, at(y)))) // prettier-ignore
    const end = fence([[-19, 240], [0, 252], [19, 240]], 2, 0, 55) // prettier-ignore
    const road = { is: 'road', path: [[0, 0, 0], [0, 250, 66]], width: 45, side: 22 } as const // prettier-ignore
    const world = open([floor(), solid('ramp', road), solid('walls', isClosed ? [...sides, end] : sides)], TABLE)
    world.add({ at: [5, 400, R] })
    assert.equal(getsStuck(world), !isClosed)
  }
})

test('a ball rests on the level side of a crate and between two crates, and rolls off from a point', () => {
  const level = (x: number): Solid => pushed(`level ${x}`, [x, 100], box(-20, -20, 20, 20), HEAVY)
  const point = (x: number): Solid => pushed(`point ${x}`, [x, 100], [[-20, -20], [20, -20], [20, 15], [0, 25], [-20, 15]], HEAVY) // prettier-ignore
  for (const [crates, isStuck] of [
    [[level(0)], true],
    [[point(0)], false],
    [[point(-25), point(25)], true],
  ] as const) {
    const world = open([floor(), ...crates], TABLE)
    world.add({ at: [2, 300, R] })
    assert.equal(getsStuck(world), isStuck, crates.map(({ id }) => id).join())
  }
})

test('a crate stays inside of its area without a touch, bounces from a road, and no sensor sees it', () => {
  const crate = pushed('crate', [0, 0], box(-20, -20, 20, 20), { r: 2, brake: 0, within: box(-100, -100, 100, 100), more: { bounce: 0.5 } }) // prettier-ignore
  const road = solid('road', { is: 'road', path: [[80, -200, 0], [80, 200, 60]], width: 40, side: 20 }) // prettier-ignore
  for (const [others, edge, heard] of [
    [[], 100, 0],
    [[road], 60, 1],
  ] as const) {
    const world = open([floor(), crate, sensor('mark', fence([[0, -50], [0, 50]], 30, 0, 60)), ...others], slope(40)) // prettier-ignore
    world.push('crate', [1, 0, 0])
    let [most, touches] = [0, 0]
    const seen = crossed(world, 60, () => {
      most = Math.max(most, world.where('crate').at[0])
      touches += world.pushedHits.filter(({ solid: id }) => id === 'crate').length
    })
    assert.deepEqual(seen, [])
    assert.equal(touches, heard)
    assert.ok(most > edge - 26 && most < edge - 22 + 1e-9, `${most} mm`)
    const { at, velocity } = world.where('crate')
    assert.ok(velocity[0] < -0.4, 'it came back')
    assert.equal(at[1], 0, 'the slope does not pull it')
  }
})

test('a crate that was switched off goes on with its old speed, and stands still after `jump`', () => {
  for (const jumps of [false, true]) {
    const world = open([floor(), pushed('crate', [0, 0], box(-20, -20, 20, 20), { brake: 0 })], TABLE)
    world.push('crate', [1, 0, 0])
    run(world, 5)
    world.switch('crate', false)
    run(world, 60)
    if (jumps) world.jump('crate', { at: [50, 60], angle: 0 })
    assert.ok(world.switch('crate', true))
    world.step()
    assert.deepEqual(world.where('crate').velocity, [jumps ? 0 : 1, 0])
    if (jumps) assert.deepEqual(world.where('crate').at, [50, 60])
  }
})

test('two balls leave each other with `ballBounce` times the own bounce of both', () => {
  const world = open([], NOTHING, 2)
  world.ballBounce = 0.8
  world.ballGrip = 0
  world.add({ at: [0, 0, 0], velocity: [2, 0, 0], bounce: 0.5 })
  world.add({ at: [40, 0, 0] })
  run(world, 20)
  const [first, second] = world.balls.map(({ vx }) => vx) as [number, number]
  assert.ok(near(first, 0.6, 1e-12) && near(second, 1.4, 1e-12), `${first} and ${second} m/s`)
})

test('the same flipper shoots a light ball faster than a steel ball', () => {
  const best = (mass: number): number => {
    let most = 0
    for (let wait = 20; wait < 100; wait += 4) {
      const world = open([floor(), flipper('bat', 0, 0, 1)], TABLE)
      world.add({ at: [5, 24, R], velocity: [0.3, 0, 0], mass })
      run(world, wait)
      world.power('bat', true)
      run(world, 24)
      const { vx, vy } = ballOf(world)
      most = Math.max(most, Math.sqrt(vx * vx + vy * vy))
    }
    return most
  }
  const [light, steel] = [best(0.3), best(1)]
  assert.ok(light > 1.2 * steel, `${light} and ${steel} m/s`)
})

test('the hole of the guide holds each ball for a second, and lets it go once', async () => {
  interface Hole { world: World; held: Map<number, number>; holeStep: () => void } // prettier-ignore
  const { world, held, holeStep } = await read<Hole>(`const world = createWorld()\n${pieceWith('function holeStep')}`, 'world', 'held', 'holeStep') // prettier-ignore
  world.gravity = TABLE
  world.put(floor())
  const d = dice(3)
  let [caught, left] = [0, 0]
  for (let game = 0; game < 200; game++) {
    const balls = [0, 60].map((x) => world.add(state([-200 + x, 450 + 2 * x, R], [d.between(-0.4, 0.2) - x / 100, d.between(1.6, 2.5), 0]))) // prettier-ignore
    const since = new Map<number, number>()
    for (let step = 0; step < 600; step++) {
      holeStep()
      for (const ball of held.keys()) {
        if (!since.has(ball)) {
          since.set(ball, step)
          caught++
        }
        assert.ok(step - since.get(ball)! <= 241 && world.ball(ball)!.held)
      }
      for (const { what, ball } of world.crossings) if (what === 'leave' && since.has(ball)) left++
    }
    for (const ball of balls) world.remove(ball)
  }
  assert.ok(caught > 50 && left === caught, `${caught} caught, ${left} left`)
})

test('the magnet of the guide catches a slow ball, and without its brake it does not', async () => {
  const piece = pieceWith('const magnet =').replace(/^world\.(step\(\)|force = null)$/gm, '')
  for (const brake of [4, 0]) {
    const { world, magnet } = await read<{ world: World; magnet: { x: number; y: number; brake: number } }>(
      `const world = createWorld()\n${piece}\n// ${brake}`, 'world', 'magnet') // prettier-ignore
    magnet.brake = brake
    world.gravity = TABLE
    world.put(floor())
    world.add(state([magnet.x + 95, magnet.y + 30, R], [brake ? -1 : -0.2, 0, 0]))
    let far = 0
    run(world, 1200, (step) => {
      const { x, y } = ballOf(world)
      if (step > 720) far = Math.max(far, Math.sqrt((x - magnet.x) ** 2 + (y - magnet.y) ** 2))
    })
    assert.ok(brake ? far < 2 : far > 30, `brake ${brake}: up to ${far} mm away`)
  }
})
