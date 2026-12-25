// The judge of the search in many random games, and in crowds where jams, piles, and passages meet. With one mark of the solver removed, at least one
// of these games fails, for each of its marks.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'
import { hardCrowd } from './hard-crowd.ts'
import { MANY } from './pushed-shapes.ts'
import { randomGame } from './random-game.ts'
import { judgeSearch } from './search-judge.ts'

for (let seed = 1; seed <= 24 * MANY; seed++)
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
