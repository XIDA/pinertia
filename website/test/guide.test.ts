// Each page of the guide names exactly what its code takes from the pages before it: with less it fails, and it needs no more.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { needsOf, partsOf, startPage, urlsOf } from '../build/guide.ts'
import { withLinks } from '../build/links.ts'

const root = join(import.meta.dirname, '../..')
const parts = partsOf(readFileSync(join(root, 'docs/guide.md'), 'utf8'))
const needs = needsOf(parts)

test('a part that needs only its imports says nothing else', () => {
  const said = needs.get('A whole table')!
  assert.deepEqual([...said.matchAll(/`([^`]+)`/g)].map(([, name]) => name), ['createWorld', 'slope', 'STEPS_PER_SECOND'])
})

test('names inside of a function, of an object, and in a comment are not taken from another part', () => {
  const one = 'const flipper = 1\nconst at = 2\nconst side = 3\nconst used = 4\n'
  const other = '// flipper\nconst make = (side) => ({ at: side, of: ({ at }) => at })\n/* side */\nconsole.log(make(used).at, `a flipper of ${used}`)\n'
  const said = needsOf(new Map([['One', `\`\`\`js\n${one}\`\`\``], ['Other', `\`\`\`js\n${other}\`\`\``]])).get('Other')!
  assert.deepEqual([...said.matchAll(/`([^`]+)`/g)].map(([, name]) => name), ['used'])
})

test('a name is taken, too, if the part only sets a field of it', () => {
  const said = needsOf(new Map([['One', "```js\nconst world = {}\n```"], ['Other', "```js\nworld.ballBounce = 0.5\nworld.force = null\n```"]])).get('Other')!
  assert.match(said, /`world` from/)
})

test('a solid that another part puts into the world is named', () => {
  const said = needsOf(new Map([['One', "```js\nconst world = 1\nworld.put({\n  id: 'gate' })\n```"], ['Other', "```js\nworld.power('gate', true)\n```"]])).get('Other')!
  assert.match(said, /`world` and `gate` from/)
})

test('a link to a smaller heading of the guide goes to its place on the page of its part', () => {
  const linked = (link: string) => withLinks(`[a](${link})`, '.', urlsOf(parts), (anchor) => `#${anchor}`)
  assert.equal(linked('docs/guide.md#balls'), '[a](/pinertia/guide/balls/)')
  assert.equal(linked('docs/guide.md#large-piles-of-balls'), '[a](/pinertia/guide/balls/#large-piles-of-balls)')
  assert.equal(linked('docs/guide.md'), '[a](/pinertia/guide/units-and-axes/)')
  assert.throws(() => linked('docs/guide.md#nothing'), /which is no part of the guide/)
})

test('the page of the first steps finds every link of the README', () => {
  assert.match(startPage(root).body, /\]\(\/pinertia\/guide\/a-2d-world\/\)/)
})
