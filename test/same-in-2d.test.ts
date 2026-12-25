// The promise of a 2D world: the same table plays the same game as in 3D, where a game writes each height and each 0 by hand. To the last digit, on
// each layer, and with everything that a 2D world has.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ALL, playTwins } from './twin-worlds.ts'

const GAMES = process.env['LONG'] ? 1200 : 60

for (const other of [1, -1, 99, -99])
  test(`random games on the layers 0 and ${other} are the same in 2D as in 3D by hand`, () => {
    const met = new Map<string, number>()
    for (let i = 0; i < GAMES / 4; i++) playTwins(1000 * other + i, 240, other, met)
    if (process.env['LONG']) for (const what of ALL) assert.ok((met.get(what) ?? 0) >= 15, `'${what}' happened only ${met.get(what) ?? 0} times`)
  }) // prettier-ignore
