// The judge of the search in many random games, and in crowds where jams, piles, and passages meet. With one mark of the solver removed, at least one
// of these games fails, for each of its marks.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'
import { hardCrowd } from './hard-crowd.ts'
import { MANY } from './pushed-shapes.ts'
import { randomGame } from './random-game.ts'
import { judgeSearch } from './search-judge.ts'

// In the last one, a ball that a jam holds meets one that can still move.
for (const seed of [...Array.from({ length: 24 * MANY }, (_, i) => i + 1), ...(MANY > 1 ? [] : [74])])
  test(`crowd ${seed}: the solver forgets nothing`, () => {
    let faults: string[] = []
    hardCrowd(seed, (world) => (faults = judgeSearch(world)))
    assert.deepEqual(faults, [])
  })

for (let seed = 100; seed < 100 + 20 * MANY; seed++)
  test(`random game ${seed}: the solver forgets nothing`, () => {
    const worlds = [createWorld(), createWorld()]
    const faults = judgeSearch(worlds[0]!)
    randomGame(seed, worlds)
    assert.deepEqual(faults, [])
  })
