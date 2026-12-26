// The API pages show what a reader needs: the unit of each number, the fields of each object, and the words of everything public.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { apiPages, read, Writer } from '../build/api.ts'
import { COMMIT } from '../site.ts'

const ROOT = join(import.meta.dirname, '../..')
const entries = await read(ROOT)
const writer = new Writer(entries)
const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
const show = (name: string): string => plain(writer.entry(writer.entries.get(name)!, '##'))

test('a number shows its unit', () => {
  assert.match(show('Hit'), /after Seconds/)
  assert.match(show('Hit'), /speed Speed/)
  assert.match(show('Ball'), /x Mm/)
  assert.match(show('Shape'), /radius Mm/)
  assert.match(show('Motion'), /up Speed/)
  const world = plain(writer.world())
  assert.match(world, /world\.power\(id: string, on: boolean, after\?: Seconds\): void/)
  assert.match(world, /world\.room\([^)]*\): \(?Mm/)
})

test('what a sensor does not have is told in the type of both', () => {
  assert.match(show('AnySolid'), /Solid \| Sensor & \{ \[Name in Exclude<keyof Solid, keyof Sensor>\]\?: Missing<Solid\[Name\]> \}/)
})

test('an object that the engine gives shows its fields, and the judge how it is made', () => {
  assert.match(show('limits'), /solidSpeed[^]*No solid moves faster[^]*restSpeed/)
  assert.match(show('Watch'), /new Watch\(world: World \| World2D, options\?: WatchOptions<World \| World2D>\)[^]*which solids there are/)
  assert.match(show('WatchOptions'), /How far a ball may be inside of something/)
})

test('a name, a call, a field, and the world itself without words are found', () => {
  const poor = structuredClone(entries)
  const find = (list: typeof entries, name: string) => list.find((one) => one.name === name)!
  const world = find(poor, 'World')
  delete world.comment
  delete find(world.children!, 'step').signatures![0]!.comment
  delete find(world.children!, 'gravity').comment
  delete find(find(poor, 'Hit').children!, 'speed').comment
  const one = new Writer(poor)
  one.world()
  one.entry(find(poor, 'Hit'))
  assert.deepEqual(one.missing.toSorted(), ['Hit.speed', 'World', 'World.gravity', 'step'])
})

test('two shapes of the same kind have their own names, and nobody reads of a field that is never there', () => {
  const html = writer.entry(writer.entries.get('Shape')!, '##')
  assert.deepEqual([...html.matchAll(/^#### (.+)$/gm)].map(([, name]) => name), ['wall', 'arc', 'road with path', 'road with pieces', 'floor with z', 'floor without z', 'block'])
  assert.match(plain(html), /\{ is: 'wall' \| 'arc' \| 'road' with path \| 'road' with pieces \| 'floor' with z \| 'floor' without z \| 'block', … \}/)
  assert.match(html, /href="#road-with-path"[^]*href="#road-with-pieces"/)
  assert.doesNotMatch(plain(html), /undefined/)
})

/** Writes everything public, and says which tags no page shows. */
const lostOf = (writer: Writer): string[] => {
  for (const [name, entry] of writer.entries) if (name !== 'World') writer.entry(entry)
  writer.world()
  return writer.lost()
}

/** The world with this comment at one of its calls. */
const withComment = (call: string, change: (comment: NonNullable<(typeof entries)[number]['comment']>) => void) => {
  const all = structuredClone(entries)
  change(all.find(({ name }) => name === 'World')!.children!.find(({ name }) => name === call)!.signatures![0]!.comment!)
  return new Writer(all)
}

test('an example and an error of a comment are on the page', () => {
  const own = withComment('step', (comment) => {
    comment.blockTags = [
      { tag: '@throws', content: [{ kind: 'code', text: '`place-taken`' }, { kind: 'text', text: ' if a ball is <there>.' }] },
      { tag: '@example', content: [{ kind: 'code', text: "```js\nworld.step() // a & b\n```" }] },
    ]
  })
  const html = own.world()
  assert.match(html, /<p class="throws">Throws <code><a href="%BASE%\/guide\/errors\/">place-taken<\/a><\/code> if a ball is &lt;there&gt;\.<\/p>\n\n```js\nworld\.step\(\) \/\/ a & b\n```/)
  assert.deepEqual(lostOf(own), [])
})

test('a tag that the page does not show is found', () => {
  const one = withComment('step', (comment) => { comment.blockTags = [{ tag: '@remarks', content: [{ kind: 'text', text: 'Hello' }] }] })
  assert.deepEqual(lostOf(one), ['step: @remarks'])
  const all = structuredClone(entries)
  all.find(({ name }) => name === 'Hit')!.children!.find(({ name }) => name === 'speed')!.comment!.blockTags = [{ tag: '@example', content: [{ kind: 'text', text: '1' }] }]
  assert.deepEqual(lostOf(new Writer(all)), ['speed: @example'])
})

test('objects that differ only by their fields are not mixed', () => {
  assert.match(show('RoadPiece'), /\{ go: Mm; width\?: Mm \} \| \{ up: Degrees; radius: Mm[^]*#### go\n\nA straight piece\.[^]*#### up\n\nA bend\.[^]*radius Mm/)
})

test('no two things of a page have the same name in an address, so each link leads to its own', async () => {
  for (const { path, body } of await apiPages(ROOT)) {
    const headings = [...body.matchAll(/^##+ (.+)$/gm)].map(([, name]) => name!.toLowerCase().replaceAll(' ', '-'))
    const names = [...headings, ...[...body.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id!)]
    assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), [], path)
  }
})

test('each name leads to its own place in the source, in the commit of the site', () => {
  for (const [name, file] of [['limits', 'base/limits'], ['gapTo', 'testing/reference']] as const)
    assert.ok(writer.entry(writer.entries.get(name)!).includes(`/blob/${COMMIT}/src/${file}.ts#L`), name)
  assert.match(writer.world(), /src\/base\/api\.ts#L\d+" aria-label="Source of World\.gravity"/)
})

test('everything public has words', () => {
  for (const name of writer.entries.keys()) if (name !== 'World') show(name)
  writer.world()
  assert.deepEqual(writer.missing, [])
})
