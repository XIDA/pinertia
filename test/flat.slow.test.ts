// The promise of flat.test.ts on many more random tables, and for a longer time. LONG=1 plays more of them.
import { test } from 'node:test'
import { playFlat } from './flat-worlds.ts'
import { MANY } from './pushed-shapes.ts'

test('on many random flat tables, each ball has exactly its height after each step', () => {
  for (let seed = 1; seed <= 200 * MANY; seed++) playFlat(10_000 + seed, 720, new Map())
})
