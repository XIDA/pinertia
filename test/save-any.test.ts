// Random games that go through JSON at random steps. Nothing may differ from the game that nobody saved, not even the sign of a 0.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'
import { randomGame } from './random-game.ts'
import { dice } from './support.ts'

const GAMES = process.env['LONG'] ? 600 : 12

test('a game goes on with the same bits through JSON, at any step', () => {
  let saves = 0
  for (let seed = 1; seed <= GAMES; seed++) {
    const worlds = [createWorld(), createWorld()]
    const d = dice(1000 + seed)
    randomGame(seed, worlds, () => {
      if (d.next() > 0.1) return
      const [never, often] = worlds.map((world) => world.save())
      assert.deepEqual(often, never, `game ${seed}`)
      const saved = JSON.stringify(often)
      worlds[1]!.load(JSON.parse(saved))
      saves++
    })
  }
  assert.ok(saves > GAMES * 10)
})
