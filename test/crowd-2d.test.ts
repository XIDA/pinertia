// Crowds in a 2D world, from the side and from above: the same digits as in 3D, nothing leaves its layer, and a pile on one layer feels nothing of the other.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Shape2D, Solid2D, World, World2D, XY } from '../src/index.ts'
import { Crowds } from '../src/solver/crowd.ts'
import { crowdsIn } from '../src/solver/world.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { deepest, membersOf } from './crowd-scenes.ts'
import { box } from './pushed-shapes.ts'
import { dice, R } from './support.ts'
import { Twins } from './twin-worlds.ts'

/** Deeper than this, a player sees it, see crowd.test.ts. */
const MOST_DEEP = 0.0005
/** A 2D world has the engine of a 3D world inside. */
const engineOf = (world: World2D): World => (world as unknown as { world: RunningWorld }).world

function twinsWithCrowds(gravity: XY): Twins {
  const before = crowdsIn.make
  crowdsIn.make = () => new Crowds()
  try {
    return new Twins(gravity)
  } finally {
    crowdsIn.make = before
  }
}

const line = (path: readonly XY[], thick = 10): Shape2D => ({ is: 'wall', path, thick })
const make = (id: string, shapes: readonly Shape2D[], more: Partial<Solid2D> = {}): Solid2D => ({
  id,
  shapes,
  bounce: 0.3,
  grip: 0.3,
  ...more,
})
const tray = make('tray', [line([[-5, 900], [-5, -5], [243, -5], [243, 900]])]) // prettier-ignore

interface Scene {
  readonly gravity: XY
  readonly solids: readonly Solid2D[]
  readonly steps: number
  /** A step counts if so many balls belong to a crowd. More than 64 are on both layers. */
  readonly members: number
  /** Fast balls that come from above, on each layer. */
  readonly hasShots?: boolean
  readonly play?: (world: World2D, step: number) => void
}
const SCENES: Record<string, Scene> = {
  'falls and is shot at, from the side': {
    gravity: [0, -9.81],
    solids: [tray],
    steps: 300,
    members: 64,
    hasShots: true,
  },
  'rolls down a slope against a flipper, from above': {
    gravity: [0, -1.11],
    solids: [
      tray,
      make('bat', [line([[60, 60], [180, 60]])], { motion: { is: 'hinge', at: [60, 60], stops: [-25, 25], tipSpeed: { up: 7 } } }), // prettier-ignore
    ],
    steps: 270,
    members: 64,
    play: (world, step) => world.power('bat', step > 90 && step % 60 < 30),
  },
  'is stirred without gravity, from above': {
    gravity: [0, 0],
    solids: [
      make('room', [line([...box(-5, -5, 243, 243), [-5, -5]])]),
      make('arm', [line([[60, 119], [178, 119]])], { motion: { is: 'turn', at: [119, 119] } }), // prettier-ignore
    ],
    steps: 300,
    members: 20,
    play: (world, step) => world.aim('arm', world.moved('arm') + (step % 120 < 60 ? 2.5 : -2.5)),
  },
}

for (const [name, { gravity, solids, steps, members, hasShots, play }] of Object.entries(SCENES)) {
  /** `count`: so many balls on each of these layers. */
  const start = (layers: readonly number[]): Twins => {
    const twins = twinsWithCrowds(gravity)
    for (const solid of solids) assert.ok(twins.put(solid))
    for (const layer of layers) {
      const d = dice(7)
      for (let i = 0; i < 64; i++) {
        const at: XY = [R + 1 + 29.4 * (i % 8) + d.between(-0.9, 0.9), R + 1 + 29.4 * Math.floor(i / 8)]
        if (twins.flat.isFree(at, R, { layer })) twins.add({ at, layer })
      }
    }
    return twins
  }
  const next = (twins: Twins, layers: readonly number[], step: number): void => {
    if (hasShots && step > 100 && step % 60 === 0)
      for (const layer of layers) twins.add({ at: [80 + step / 5, 600], layer, velocity: [0.3, -10] })
    for (const world of [twins.flat, twins.hand]) {
      play?.(world as World2D, step)
      world.step()
    }
  }
  test(`a crowd ${name}: each digit is that of 3D, and nobody leaves the layer`, () => {
    const twins = start([0, 1])
    let crowds = 0
    for (let step = 0; step < steps; step++) {
      next(twins, [0, 1], step)
      twins.compare(`step ${step}`)
      if (membersOf(engineOf(twins.flat)) > members) crowds++
      const deep = deepest(engineOf(twins.flat))
      assert.ok(deep < MOST_DEEP, `step ${step}: ${deep * 1000} mm deep`)
    }
    assert.ok(crowds > 20, `only ${crowds} steps with a crowd`)
  })
}

// Today, all crowds are solved together, so the rounds of one end when the other one is settled, too.
test(
  'a crowd on another layer changes no digit of a crowd',
  { todo: 'each crowd needs its own lists and its own next tick' },
  () => {
    const scene = Object.values(SCENES)[0]!
    const start = (layers: readonly number[]): Twins => {
      const twins = twinsWithCrowds(scene.gravity)
      for (const solid of scene.solids) twins.put(solid)
      for (const layer of layers)
        for (let i = 0; i < 64; i++)
          twins.add({ at: [R + 1 + 29.4 * (i % 8) + (i % 3), R + 1 + 29.4 * Math.floor(i / 8)], layer })
      return twins
    }
    const [alone, both] = [start([0]).flat, start([1, 0]).flat]
    for (let step = 0; step < 120; step++) {
      alone.step()
      both.step()
      const seen = (world: World2D): unknown =>
        world.balls.filter(({ layer }) => layer === 0).map(({ x, y, vx, vy }) => [x, y, vx, vy])
      assert.deepEqual(seen(both), seen(alone), `step ${step}`)
    }
  },
)
