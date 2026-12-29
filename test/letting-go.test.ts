// A carried solid that squeezes a ball for a quarter of a second lets it pass until the two are apart. Walls stay solid for the ball.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Shape, type Solid, type Solid2D, type World, type XY, type XYZ } from '../src/index.ts'
import { PATIENCE } from '../src/world/letting-go.ts'
import { insideStep } from '../src/testing/inside-step.ts'
import { reference } from '../src/testing/reference.ts'
import { ballOf, dice, floor, open, R, run, SLOPE, solid, state, STEP, wall } from './support.ts'
import { Watch, watchFor } from '../src/testing/watch.ts'

/** Three bars through the middle, so that it is not hollow. */
const star = (id: string, [x, y]: XY, more: { readonly letsGo?: boolean } = {}): Solid => {
  const bars = [0, 60, 120].map((degrees): Shape => {
    const [dx, dy] = [28 * Math.cos((degrees * Math.PI) / 180), 28 * Math.sin((degrees * Math.PI) / 180)]
    return wall([[x + dx, y + dy], [x - dx, y - dy]]) // prettier-ignore
  })
  return solid(id, bars, { motion: { is: 'carried', at: [x, y, 0], ...more } })
}
const room = wall([[-150, -150], [150, -150], [150, 150], [-150, 150], [-150, -150]], 5, 0, 60) // prettier-ignore

/** Leads it toward the ball, or away from it with a speed below 0, in m/s. */
function hunt(physics: World, id: string, speed: number, turn = 0.75, ball = 0): void {
  const { at, angle } = physics.where(id)
  const { x, y } = physics.balls[ball]!
  const far = Math.hypot(x - at[0], y - at[1])
  const share = far > 0.1 ? (speed * STEP * 1000) / far : 0
  physics.carry(id, { at: [at[0] + (x - at[0]) * share, at[1] + (y - at[1]) * share], angle: angle + turn })
}

function inCorner(more: { readonly letsGo?: boolean } = {}): World {
  const physics = open([floor(), solid('room', room), star('it', [0, 0], more)], SLOPE)
  physics.add(state([-120, -120, R]))
  return physics
}

/** Runs until it lets the ball go. Returns how many steps it was blocked before. */
function untilFreed(physics: World, most = 1200): number {
  let blocked = 0
  for (let i = 0; i < most; i++) {
    hunt(physics, 'it', 0.3)
    physics.step()
    if (physics.blocked('it')) blocked++
    if (physics.freed.length > 0) return blocked
  }
  return NaN
}

test('a hunter at the wall lets the ball go after a quarter of a second, without a hit, and is solid again when they are apart', () => {
  const physics = inCorner()
  assert.equal(untilFreed(physics), PATIENCE)
  assert.deepEqual(physics.freed, [{ ball: 1, solid: 'it' }])
  assert.deepEqual(physics.hits, [], 'the game hears of no hit')
  // Now the ball flies through it, as if it was not there. It would have hit it with 1.5 m/s.
  physics.push(1, [1, 1.1, 0])
  const through = run(physics, 45, (step) => assert.ok(step === 0 || physics.freed.length === 0))
  assert.deepEqual(through.filter(({ solid }) => solid === 'it'), []) // prettier-ignore
  const { x, y } = ballOf(physics)
  assert.ok(x > -20 && y > -20, `the ball is at ${x}, ${y}`)
  // And back.
  physics.place(1, { ...state([x, y, R], [-1.5, -1.5, 0]) })
  assert.ok(run(physics, 120).some((hit) => hit.solid === 'it'), 'it is solid again') // prettier-ignore
})

test('each step without a squeeze takes one step of patience away, and not more', () => {
  for (const [squeezed, pause] of [
    [40, 10],
    [40, 30],
    [20, 50],
  ] as const) {
    // prettier-ignore
    const physics = inCorner()
    let patience = 0
    let pauses = 0
    for (let left: number = squeezed; physics.freed.length === 0;) {
      if (left > 0) hunt(physics, 'it', 0.3)
      physics.step()
      if (physics.blocked('it')) {
        patience++
        left--
      } else patience = Math.max(0, patience - 1)
      // Nobody leads it in the pause, so it stands still and presses nothing.
      if (left === 0 && pauses++ === pause) left = Infinity
      assert.equal(physics.freed.length, patience === PATIENCE ? 1 : 0, `${squeezed} steps, a pause of ${pause}: ${patience}`)
      assert.ok(patience <= PATIENCE)
    }
    assert.ok(pauses > pause, 'there was a pause')
  }
})

test('with `letsGo: false`, both wait until the game leads it away', () => {
  const physics = inCorner({ letsGo: false })
  assert.ok(Number.isNaN(untilFreed(physics)))
  assert.ok(physics.blocked('it'))
  run(physics, 30, () => hunt(physics, 'it', -0.5))
  assert.ok(!physics.blocked('it'))
})

test('a ball between two carried solids passes both', () => {
  const physics = open([floor(), star('left', [-70, 0]), star('right', [70, 0])])
  physics.add(state([0, 0, R]))
  const freed = new Set<string>()
  for (let i = 0; i < 480; i++) {
    for (const id of ['left', 'right']) hunt(physics, id, 0.3)
    physics.step()
    for (const { solid } of physics.freed) freed.add(solid)
  }
  assert.ok(freed.size > 0)
  assert.ok(!physics.blocked('left') && !physics.blocked('right'))
  physics.push(1, [0, 2, 0])
  run(physics, 60)
  assert.ok(ballOf(physics).y > 300, 'the ball flies away')
})

test('no freed ball gets into a wall, and no other fault, in rooms with two hunters', () => {
  let freed = 0
  for (let seed = 1; seed <= 16; seed++) {
    const d = dice(seed)
    const solids = [floor(), solid('room', room, { bounce: d.pick([0.3, 0.8]) }), star('one', [-80, 60]), star('two', [80, 60])]
    const physics = open(solids, SLOPE)
    physics.add(state([0, 0, R], [d.between(-2, 2), d.between(-2, 2), 0]))
    const [speed, turn] = [d.between(0.2, 4), d.between(-4, 4)]
    const watch = new Watch(physics)
    const fault = watchFor(watch, 2, (step) => {
      for (const id of ['one', 'two']) hunt(physics, id, speed, turn)
      freed += physics.freed.length
      if (step % 200 === 199) physics.push(1, [d.between(-2, 2), d.between(-2, 2), 0])
    })
    assert.equal(fault, undefined, `scene ${seed}`)
    const { x, y, z } = ballOf(physics)
    assert.ok(reference(room)([x, y, z] as XYZ) - R > -0.02, `scene ${seed}: in the wall`)
  }
  assert.ok(freed > 15, `only ${freed} times`)
})

test('in a crowd, it does not stand still once more for each ball', () => {
  let longest = 0
  for (let seed = 1; seed <= 6; seed++) {
    const d = dice(seed)
    const solids = [floor(), solid('room', room), star('it', [0, 60])]
    const physics = open(solids, SLOPE, 4)
    for (let i = 0; i < 4; i++) physics.add(state([-120 + i * 30, -120 + d.between(0, 40), R]))
    let blocked = 0
    const fault = watchFor(new Watch(physics), 3, (step) => {
      blocked = physics.blocked('it') ? blocked + 1 : 0
      longest = Math.max(longest, blocked)
      hunt(physics, 'it', 0.6, 1, Math.floor(step / 240) % 4)
    })
    assert.equal(fault, undefined, `scene ${seed}`)
  }
  assert.ok(longest >= PATIENCE && longest < PATIENCE + 5, `${longest} steps`)
})

test('the judge is not blind: it finds a solver that lets a ball go and does not say so', () => {
  const solids = [floor(), solid('room', room), star('it', [0, 0])]
  const physics = open(solids, SLOPE)
  physics.add(state([-120, -120, R]))
  const silent = new Proxy(physics, {
    get: (it, name) => {
      const value = name === 'freed' ? [] : Reflect.get(it, name, it)
      return typeof value === 'function' ? value.bind(it) : value
    },
  })
  const watch = new Watch(silent, { inside: () => insideStep(physics) })
  const fault = watchFor(watch, 4, () => hunt(physics, 'it', 0.3))
  assert.match(fault ?? '', /inside of it/)
})

test('a game that is saved in the quarter of a second, or while the ball passes, goes on with the same bits', () => {
  const play = (physics: World, steps: number): string[] =>
    Array.from({ length: steps }, () => {
      hunt(physics, 'it', 0.3)
      physics.step()
      return JSON.stringify([physics.balls, physics.hits, physics.where('it'), physics.blocked('it'), physics.freed])
    })
  const probe = inCorner()
  let freedAt = 0
  while (!probe.freed.length) {
    play(probe, 1)
    freedAt++
  }
  for (const at of [freedAt - 59, freedAt - 30, freedAt - 1, freedAt, freedAt + 1, freedAt + 20]) {
    const first = inCorner()
    play(first, at)
    const second = inCorner()
    second.load(JSON.parse(JSON.stringify(first.save())))
    assert.deepEqual(play(second, 200), play(first, 200), `saved ${at - freedAt} steps after the ball was freed`)
  }
})

test('a gate that only creeps on in a jam lets its ball pass as soon as one that stands still', () => {
  // A part that had to stop tries again with a twentieth of its speed. Every second step without a stop took the patience of the step before away, for ever.
  const RADIANS = Math.PI / 180
  for (const { lean, down, balls, grip, ballGrip, gravity, pace, high, post, bounce = 0.4 } of [
    { lean: 55, down: 0, balls: 3, grip: 0.8, ballGrip: 1, gravity: 0.5, pace: 0.3, high: 5, post: 35.4 },
    { lean: 65, down: 30, balls: 3, grip: 0.8, ballGrip: 0.15, gravity: 9.81, pace: 0.1, high: 200, post: 36 },
    { lean: 65, down: 30, balls: 2, grip: 0.5, ballGrip: 0.15, gravity: 9.81, pace: 0.05, high: 200, post: 36 },
    { lean: 55, down: 10, balls: 3, grip: 0.5, ballGrip: 1, gravity: 0, pace: 1, high: 5, post: 36 },
    // These pushed one ball on for up to 12 seconds, and waited in every second step.
    { lean: 65, down: 10, balls: 3, grip: 0.5, ballGrip: 1, gravity: 0, pace: 0.1, high: 5, post: 35.4, bounce: 0.3 },
    { lean: 45, down: 30, balls: 3, grip: 0.8, ballGrip: 0.5, gravity: 0, pace: 0.1, high: 5, post: 35.4, bounce: 0.6 },
    { lean: 40, down: 30, balls: 5, grip: 0.5, ballGrip: 1, gravity: 0, pace: 0.1, high: 40, post: 35.4, bounce: 0.3 },
    { lean: 40, down: 30, balls: 4, grip: 0.8, ballGrip: 0.15, gravity: 0, pace: 0.1, high: 40, post: 35.8, bounce: 0.6 },
  ]) {
    const world = createWorld({ gravity: [0, -gravity] })
    world.ballGrip = ballGrip
    const [sin, cos] = [Math.sin(lean * RADIANS), Math.cos(lean * RADIANS)]
    const face = (way: number): XY => [17.5 * (1 - cos) + way * sin, 17.5 * sin + way * cos]
    const put = (id: string, path: XY[], more: Partial<Solid2D> = {}): void =>
      world.put({ id, shapes: [{ is: 'wall', thick: 8, path }], grip, bounce, ...more })
    put('gate', [face(-10), face(120)], { motion: { is: 'carried', at: [0, 0] } })
    put('rail', [[-400, -17.5], [3000, -17.5]]) // prettier-ignore
    const x = post + (balls - 1) * 27.02
    put('post', [[x, -10], [x, high]]) // prettier-ignore
    for (let i = 0; i < balls; i++) world.add({ at: [17.65 + 27.02 * i, 0.01] })
    let steps = 0
    while (world.freed.length === 0 && steps < 1200) {
      const [atX, atY] = world.where('gate').at
      world.carry('gate', { at: [atX + pace * Math.cos(down * RADIANS), atY - pace * Math.sin(down * RADIANS)], angle: 0 })
      world.step()
      steps++
    }
    assert.ok(steps < 1.5 * PATIENCE, `leans ${lean} degrees, ${balls} balls: after ${steps} steps`)
  }
})
