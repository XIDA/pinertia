// The search for the next event ends at a hit that comes right now, and the other balls look for theirs later. No bit may depend on that:
// here, the same game is played again with a solver that always lets all balls finish their search.
import assert from 'node:assert/strict'
import test from 'node:test'
import { finishSearch } from '../src/solver/next-event.ts'
import type { SavedWorld, Solid, World } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { box } from './pushed-shapes.ts'
import { dice, flipper, floor, open, post, R, solid, SLOPE, state, wall } from './support.ts'

const ALL = process.env['LONG'] ? Array.from({ length: 60 }, (_, i) => i) : null
const STEPS = 240
const BALLS = 30

/** Two bends that end in the middle of the crowd, and a floor that leans. */
const ROADS: Solid = solid('roads', [
  { is: 'road', at: [-100, 200, 0], angle: 90, width: 60, side: 15, pieces: [{ up: 360, radius: 60, shift: 70 }, { go: 20 }] },
  { is: 'road', at: [80, 150, 0], angle: 90, width: 70, side: 0, pieces: [{ go: 20 }, { up: 150, radius: 50 }] },
  { is: 'floor', outline: [[-140, 60, 0], [140, 60, 0], [140, 120, 12], [-140, 120, 12]] }, // prettier-ignore
])

function crowd(seed: number, more: readonly Solid[]): World {
  const d = dice(seed)
  const room = solid('room', wall([...box(-150, 0, 150, 500), [-150, 0]], 5, 0, 80), { bounce: 0.6 })
  const posts = [0, 1, 2, 3].map((i) => solid(`post${i}`, post(d.between(-140, 140), d.between(200, 480), d.between(5, 20))))
  const world = open(
    [floor(), room, flipper('left', -100, 100, 1), flipper('right', 100, 100, -1), ...posts, ...more],
    SLOPE,
    BALLS,
  )
  while (world.balls.length < BALLS) {
    const at = [d.between(-140, 140), d.between(20, 480), R + 0.01] as const
    if (world.isFree(at, R)) world.add(state(at, [d.between(-2, 2), d.between(-2, 2), 0]))
  }
  return world
}

function play(seed: number, more: readonly Solid[], alwaysFinish: boolean): SavedWorld[] {
  const world = crowd(seed, more)
  const { solver } = world as unknown as { solver: SolverWorld }
  if (alwaysFinish) solver.onMoved = () => finishSearch(solver)
  const d = dice(seed)
  return Array.from({ length: STEPS }, (_, i) => {
    if (i % 48 === 0) for (const side of ['left', 'right']) world.power(side, i % 96 === 0)
    if (i % 40 === 0) for (const { id } of world.balls) world.push(id, [d.between(-3, 3), d.between(-3, 3), 0])
    world.step()
    return world.save()
  })
}

/** Without `finishSearch`, the list of near parts is another one in these games. */
for (const [where, more, games] of [
  ['on a table', [], [9, 13, 32]],
  ['on bends and a floor that leans', [ROADS], [16, 44, 55]],
] as const)
  test(`a search that ends early changes no bit of a game ${where}, and none of its saves`, () => {
    for (const seed of ALL ?? games) {
      const [early, whole] = [play(seed, more, false), play(seed, more, true)]
      const step = early.findIndex((save, i) => JSON.stringify(save) !== JSON.stringify(whole[i]))
      assert.equal(step, -1, `game ${seed}: the save after step ${step} is not the same`)
    }
  })
