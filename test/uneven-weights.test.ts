// A heavy thing that pinches light ones at a wall gives them no energy from nothing, whatever the weights are. The solve of all contacts has
// no bounce, so it can only take energy away. LONG=1 plays many more scenes.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { World, Solid, XYZ } from '../src/index.ts'
import { box, LEVEL, MANY, pushed } from './pushed-shapes.ts'
import { dice, energyOfWay, open, R, solid, state, wall } from './support.ts'

const ROOM = box(-150, -100, 150, 100)
const SPOTS = [-60, 0, 60] as const
/** The solver keeps the speed half a step away from the place, so a bounce on the floor shows as a tiny gain. */
const MOST = 1.002

const table = (more: readonly Solid[] = []): World =>
  open(
    [
      solid('floor', { is: 'floor', z: 0, outline: box(-600, -600, 600, 600) }),
      solid('room', wall([...ROOM, ROOM[0]!], 5, 0, 60)),
      ...more,
    ],
    LEVEL,
    4,
  )

/** Of everything that moves, in joules if a ball of steel has 1 kg. `heavy` is the weight of the crate. */
function energyOf(physics: World, heavy: number): number {
  const [x, y] = heavy ? physics.where('crate').velocity : [0, 0]
  return physics.balls.reduce(
    (sum, ball) => {
      const { mass, radius, sx, sy, sz, z } = ball
      const spin = (Math.hypot(sx, sy, sz) * Math.PI * radius) / 180 / 1000
      return sum + mass * (energyOfWay(physics, ball, LEVEL) + 0.2 * spin ** 2 + (9.81 * z) / 1000)
    },
    (heavy * (x ** 2 + y ** 2)) / 2,
  )
}

/** Plays a second. Says where the energy rose, or nothing. */
function rise(physics: World, heavy = 0): string | undefined {
  let last = energyOf(physics, heavy)
  for (let step = 0; step < 240; step++) {
    physics.step()
    const now = energyOf(physics, heavy)
    if (now > last * MOST + 0.001) return `step ${step}: from ${last.toFixed(2)} to ${now.toFixed(2)} J`
    last = now
  }
  return undefined
}

/** A heavy ball or crate runs into one to three light balls that lie near the wall. */
function scene(kind: 'ball' | 'crate', heavy: number, light: number, seed: number): string | undefined {
  const d = dice(seed)
  const big = d.between(13.5, 30)
  const crates =
    kind === 'ball'
      ? []
      : [
          d.next() < 0.5
            ? pushed('crate', [0, 0], [[0, 0]], { r: d.between(15, 40), weight: heavy })
            : pushed('crate', [0, 0], box(-20, -20, 20, 20), { weight: heavy }),
        ]
  const physics = table(crates)
  const speed = d.between(1, 10)
  const angle = d.between(-0.7, 0.7)
  const way: XYZ = [speed * Math.cos(angle), speed * Math.sin(angle), 0]
  if (kind === 'crate') physics.push('crate', way)
  else physics.add({ ...state([0, 0, big], way), mass: heavy, radius: big })
  for (const y of SPOTS.slice(0, 1 + (seed % 3)))
    physics.add({ ...state([d.between(60, 130), y + d.between(-15, 15), R]), mass: light })
  return rise(physics, kind === 'crate' ? heavy : 0)
}

test('a ball of weight 10 that pinches one of weight 0.1 at a wall gets no energy', () => {
  const physics = table()
  const radius = 27.034407248022035
  physics.add({ ...state([0, 0, radius], [6.244904873062329, -4.254346309929499, 0]), mass: 10, radius })
  physics.add({ ...state([77.93524075765163, -68.46502656815574, R]), mass: 0.1 })
  assert.equal(rise(physics), undefined)
})

/** Each has a seed that is hard for a solver: a wrong one makes energy there. */
const CASES = [
  ['ball', 1, 1, 0],
  ['ball', 10, 1, 0],
  ['ball', 10, 0.1, 486],
  ['ball', 20, 0.1, 1738],
  ['ball', 100, 1, 1804],
  ['ball', 100, 0.1, 0],
  ['ball', 1000, 1, 0],
  ['crate', 1, 1, 0],
  ['crate', 10, 1, 0],
  ['crate', 10, 0.1, 14],
  ['crate', 50, 0.1, 0],
  ['crate', 100, 0.1, 0],
  ['crate', 1000, 1, 0],
  ['crate', 0.001, 1, 0],
] as const

for (const [kind, heavy, light, known] of CASES) {
  test(`a ${kind} of weight ${heavy} beside balls of weight ${light} gets no energy from nothing`, () => {
    for (const seed of [known, ...Array.from({ length: 60 * MANY }, (_, i) => 5000 + i)]) {
      const fault = scene(kind, heavy, light, seed)
      assert.equal(fault, undefined, `seed ${seed}, ${fault}`)
    }
  })
}
