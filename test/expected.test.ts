// The engine gives exactly the values that expected/ holds, to the last bit.
// If a result changes on purpose, `behavior` in src/base/version.ts goes up, and the files in expected/ are made new.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import * as play from './expected-play.ts'

/** For each name in expected-play.ts, pairs of an input and what must come out. */
const FILES = ['numbers', 'meetings', 'rooms']

for (const file of FILES) {
  const all = JSON.parse(readFileSync(join(import.meta.dirname, `expected/${file}.json`), 'utf8')) as Record<
    string,
    [never, unknown][]
  >
  for (const [name, cases] of Object.entries(all))
    test(`${name}: ${cases.length} cases give the expected values`, () => {
      const run = play[name.split(' ')[0] as keyof typeof play] as (input: never, right: unknown) => unknown
      const wrong = cases.filter(([input, right]) => JSON.stringify(run(input, right)) !== JSON.stringify(right))
      const [first] = wrong
      if (first)
        assert.deepEqual(
          run(...first),
          first[1],
          `${wrong.length} of ${cases.length} are wrong. The first one: ${JSON.stringify(first[0])}`,
        )
    })
}
