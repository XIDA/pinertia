// The search for the next event ends at a hit that comes right now, and the other balls look for theirs later. No bit may depend on that:
// here, the same game is played again with a solver that always lets all balls finish their search.
import assert from 'node:assert/strict'
import test from 'node:test'
import { finishSearch } from '../src/solver/next-event.ts'
import type { SavedWorld, World } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { box } from './pushed-shapes.ts'
import { dice, flipper, floor, open, post, R, solid, SLOPE, state, wall } from './support.ts'

/** In the three short ones, the list of near parts was once another one. */
const GAMES = process.env['LONG'] ? Array.from({ length: 60 }, (_, i) => i) : [9, 13, 32]
const STEPS = 240
const BALLS = 30

function crowd(seed: number): World {
  const d = dice(seed)
  const room = solid('room', wall([...box(-150, 0, 150, 500), [-150, 0]], 5, 0, 80), { bounce: 0.6 })
  const posts = [0, 1, 2, 3].map((i) => solid(`post${i}`, post(d.between(-140, 140), d.between(200, 480), d.between(5, 20))))
  const world = open([floor(), room, flipper('left', -100, 100, 1), flipper('right', 100, 100, -1), ...posts], SLOPE, BALLS)
  while (world.balls.length < BALLS) {
    const at = [d.between(-140, 140), d.between(20, 480), R + 0.01] as const
    if (world.isFree(at, R)) world.add(state(at, [d.between(-2, 2), d.between(-2, 2), 0]))
  }
  return world
}

function play(seed: number, alwaysFinish: boolean): SavedWorld[] {
  const world = crowd(seed)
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

test('a search that ends early changes no bit of a game, and none of its saves', () => {
  for (const seed of GAMES) {
    const [early, whole] = [play(seed, false), play(seed, true)]
    const step = early.findIndex((save, i) => JSON.stringify(save) !== JSON.stringify(whole[i]))
    assert.equal(step, -1, `game ${seed}: the save after step ${step} is not the same`)
  }
})
