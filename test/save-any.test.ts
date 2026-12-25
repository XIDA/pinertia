// Random games that are saved at random steps and go on in a new world. Nothing may differ from the game that nobody saved, not even the sign of a 0.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'
import { randomGame } from './random-game.ts'
import { dice, open, STILL } from './support.ts'

const GAMES = process.env['LONG'] ? 600 : 12

test('a game goes on with the same bits in a world with the same solids in any order, through JSON, at any step', () => {
  let saves = 0
  for (let seed = 1; seed <= GAMES; seed++) {
    const worlds = [createWorld(), createWorld()]
    const d = dice(1000 + seed)
    randomGame(seed, worlds, () => {
      if (d.next() > 0.1) return
      const [never, often] = worlds.map((world) => world.save())
      assert.deepEqual(often, never, `game ${seed}`)
      const saved = JSON.stringify(often)
      const { solids } = worlds[1]!
      if (d.next() < 0.7) worlds[1] = open(d.next() < 0.5 ? solids : solids.toReversed(), STILL, 99)
      // It is in use already.
      assert.equal(worlds[1]!.solids.length, solids.length)
      worlds[1]!.save()
      worlds[1]!.load(JSON.parse(saved))
      assert.deepEqual(worlds[1]!.solids, solids)
      saves++
    })
  }
  assert.ok(saves > GAMES * 10)
})
