// Many balls in a 2D world, from above and from the side. The solver keeps rows of balls, a chain of contacts for each ball, and looks at a moving solid
// again only if its speed changed. Does it forget nothing there, also on two layers, and does it save the same work as in 3D?
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, type Motion2D, type Shape2D, type Solid2D, type World2D, type XY } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { box } from './pushed-shapes.ts'
import { judgeSearch } from './search-judge.ts'
import { dice, R } from './support.ts'
import { Twins } from './twin-worlds.ts'

const VIEWS: readonly (readonly [name: string, gravity: XY])[] = [
  ['from above', [0, 0]],
  ['from the side', [0, -9.81]],
]
const [GAMES, STEPS] = process.env['LONG'] ? [12, 60] : [1, 24]

/** A 2D world has the engine of a 3D world inside. */
const engineOf = (world: World2D): RunningWorld => (world as unknown as { world: RunningWorld }).world
const solverOf = (world: World2D): SolverWorld => engineOf(world)['solver']

const line = (path: readonly XY[], thick = 10): Shape2D => ({ is: 'wall', path, thick })
const make = (id: string, shapes: readonly Shape2D[], more: Partial<Solid2D> = {}): Solid2D => ({
  id,
  shapes,
  bounce: 0.8,
  grip: 0.3,
  ...more,
})
const closed = (side: number): Shape2D => line([...box(-20, -20, side, side), [-20, -20]])

const SOLIDS: readonly Solid2D[] = [
  make('room', [closed(460)]),
  make('arm', [line([[150, 220], [290, 220]])], { motion: { is: 'turn', at: [220, 220] } }), // prettier-ignore
  make('bat', [line([[60, 60], [150, 60]])], { motion: { is: 'hinge', at: [60, 60], stops: [-25, 25], tipSpeed: { up: 7 } } }), // prettier-ignore
  make('spinner', [line([[300, 90], [380, 90]])], { motion: { is: 'hinge', at: [340, 90], tipMass: 0.3 } }), // prettier-ignore
  make('crate', [{ is: 'block', corners: box(80, 330, 120, 360), round: 2 }], { motion: { is: 'pushed', at: [100, 345], mass: 1, within: box(-15, -15, 455, 455) } }), // prettier-ignore
  make('ring', [{ is: 'arc', at: [350, 350], radius: 40, start: 0, sweep: 300, thick: 6 }], { layer: 1 }),
  make('gate', [line([[20, 200], [100, 200]])], { layer: [0, 1], decide: ({ away }) => (away[0] + away[1] > 0 ? 'pass' : 'bounce') }), // prettier-ignore
]

for (const [name, gravity] of VIEWS)
  test(`a hundred balls on two layers, ${name}: the solver forgets nothing, and each digit is that of 3D`, () => {
    for (let seed = 1; seed <= GAMES; seed++) {
      const d = dice(seed)
      const twins = new Twins(gravity)
      const { flat, hand } = twins
      const faults = judgeSearch(engineOf(flat))
      for (const solid of SOLIDS) assert.ok(twins.put(solid))
      for (const layer of [0, 1])
        for (let i = 0; i < 121; i++) {
          const at: XY = [(i % 11) * 42 + 10, Math.floor(i / 11) * 42 + 10]
          if (i % 3 !== layer && flat.isFree(at, R, { layer }))
            twins.add({ at, layer, velocity: [d.between(-3, 3), d.between(-3, 3)] })
        }
      assert.ok(flat.balls.length > 100, `${flat.balls.length} balls`)
      let [ballHits, changes] = [0, 0]
      for (let step = 0; step < STEPS; step++) {
        const { id, x, y, layer, held } = d.pick(flat.balls)
        for (const world of [flat, hand]) {
          world.aim('arm', world.moved('arm') + 1.5)
          if (step % 10 === 0) world.power('bat', step % 20 === 0)
          if (step % 6 === 0) world.hold(id, !held)
          if (step % 20 === 7) world.remove(id)
        }
        if (step % 6 === 3 && flat.isFree([x, y], R, { layer: 1 - layer })) {
          changes++
          twins.both('layer', () => flat.change(id, { layer: 1 - layer }), () => hand['changeAt' as 'change'](id, {}, ...([(1 - layer) * 1000] as unknown as []))) // prettier-ignore
        }
        // A save writes the contacts as one list, and `load` makes the chains again.
        if (step === STEPS / 2)
          for (const world of [flat, hand]) (world as World2D).load(JSON.parse(JSON.stringify(world.save())) as never)
        for (const world of [flat, hand]) world.step()
        ballHits += flat.ballHits.length
        assert.deepEqual(faults, [], `seed ${seed}, step ${step}`)
        twins.compare(`seed ${seed}, step ${step}`)
      }
      assert.ok(ballHits > 50 && changes > 0, `${ballHits} hits between balls, ${changes} changes of a layer`)
    }
  })

test('a ball that goes to another layer leaves what it touched, and the solver knows it', () => {
  const world = createWorld({ gravity: [0, -9.81] })
  world.put(make('floor', [line([[-20, 0], [400, 0]])])) // prettier-ignore
  world.put(make('shelf', [line([[-20, 100], [400, 100]])], { layer: 0 })) // prettier-ignore
  const balls = Array.from({ length: 13 }, (_, i) => world.add({ at: [i * 2.01 * R, 105 + R], bounce: 0 }))
  const faults = judgeSearch(engineOf(world))
  for (let i = 0; i < 20; i++) world.step()
  assert.ok(solverOf(world).contacts.length >= 13)
  for (const id of balls.filter((_, i) => i % 3 === 0)) assert.ok(world.change(id, { layer: 1 }))
  for (let i = 0; i < 60; i++) world.step()
  assert.deepEqual(faults, [])
  balls.forEach((id, i) => assert.equal(world.ball(id)!.y < 60, i % 3 === 0, `ball ${i}`))
})

for (const [name, gravity] of VIEWS) {
  test(`${name}, a ball looks at a mover again only if its speed changed, however often others touch it`, () => {
    /** One ball flies to and fro between two walls of the solid, 10 times in each step. How often does the other one look? */
    const looksBeside = (motion: Motion2D): number => {
      const world = createWorld({ gravity })
      world.put({ id: 'pair', shapes: [line([[-20, 10], [-20, 50]]), line([[20, 10], [20, 50]])], bounce: 1, grip: 0, motion }) // prettier-ignore
      world.add({ at: [0, 30], velocity: [10, 0] })
      world.add({ at: [0, -40] })
      const [, other] = solverOf(world).balls
      let [looks, time] = [0, 0]
      Object.defineProperty(other, 'moverTime', {
        get: () => time,
        set: (value: number) => {
          time = value
          looks++
        },
      })
      for (let i = 0; i < 10; i++) world.step()
      return looks
    }
    assert.equal(looksBeside({ is: 'turn', at: [0, 0] }), 10)
    assert.ok(looksBeside({ is: 'hinge', at: [0, 0], tipMass: 1, tipBrake: 0.01 }) > 20)
  })

  test(`${name}, a hit costs only those beside the two in the list`, () => {
    const world = createWorld({ gravity })
    world.put(make('lane', [line([[-50, -20], [-50, 20]]), line([[50, -20], [50, 20]])], { bounce: 1, grip: 0 })) // prettier-ignore
    world.add({ at: [0, 0], velocity: [14, 0], gravity: [0, 0] })
    for (let i = 0; i < 399; i++) world.add({ at: [(i % 20) * 40, 200 + 40 * Math.floor(i / 20)] })
    const solver = solverOf(world)
    let looks = 0
    for (const ball of solver.balls) {
      let time = ball.partTime
      Object.defineProperty(ball, 'partTime', { get: () => (looks++, time), set: (value: number) => (time = value) })
    }
    const { events } = solver
    for (let i = 0; i < 20; i++) world.step()
    const hits = solver.events - events
    assert.ok(hits > 10, `${hits} hits`)
    // In each step, all of them look once.
    assert.ok(looks < 20 * 400 * 3 + hits * 100, `${looks} looks for ${hits} hits`)
  })
}
