// llms.txt is never older than the source: what the tool writes into it is there already, and it stays short enough to be read as a whole.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { llmsOf } from '../build/llms.ts'

const ROOT = join(import.meta.dirname, '../..')
const text = readFileSync(join(ROOT, 'llms.txt'), 'utf8').replaceAll('\r\n', '\n')

test('llms.txt has the description, the install, and every public name as they are now', async () => {
  assert.equal(text, await llmsOf(ROOT), 'llms.txt is old. Fix: run `npm run llms` in website/.')
})

test('llms.txt is short', () => {
  // About 3,000 tokens. Chosen: a longer one belongs into the guide. The last 1,000 letters are for the 2D world and for `debugLines`.
  assert.ok(text.length < 13_000, `${text.length} characters`)
})
