// `pinertia/crowds`: a world has crowds only if its game asks for them, it takes only the real ones, and a save knows whether its world had them.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crowds } from '../src/crowds.ts'
import { createWorld, version, type SavedWorld, type World } from '../src/index.ts'
import { cup, fill, make, membersOf } from './crowd-scenes.ts'

const pile = (withCrowds: boolean): World => {
  const world = cup(withCrowds, 200)
  fill(world, 40, 200)
  return world
}
const go = (world: World, steps: number): World => {
  for (let i = 0; i < steps; i++) world.step()
  return world
}
/** Until there is a crowd. When that is depends on how the balls bounce. */
function crowded(): World {
  const world = pile(true)
  for (let i = 0; i < 400 && membersOf(world) <= 20; i++) world.step()
  assert.ok(membersOf(world) > 20, 'the test needs a crowd')
  return world
}
const copyOf = (saved: SavedWorld): SavedWorld => JSON.parse(JSON.stringify(saved)) as SavedWorld
const digitsOf = (world: World): string => JSON.stringify([world.balls, world.hits, world.ballHits])

test('only a world that asks for crowds has them, in 3D and in 2D', () => {
  const world = pile(false)
  for (let i = 0; i < 400; i++) assert.equal(membersOf(go(world, 1)), 0)
  crowded()
  assert.equal('crowds' in make(false).save(), false)
  assert.equal(make(true).save().crowds, true)
  assert.equal(createWorld({ is2D: true, crowds }).save().crowds, true)
  assert.equal('crowds' in createWorld({ is2D: true, crowds: undefined }).save(), false)
})

test('a world takes only the real `crowds` of its own version', () => {
  for (const wrong of [true, null, 'crowds', {}, { version }])
    assert.throws(() => createWorld({ crowds: wrong as never }), { code: 'bad-input', message: /its `crowds` is .*[^]*Fix: .*`pinertia\/crowds`|its `crowds` are of version/ }) // prettier-ignore
  assert.throws(() => createWorld({ crowds: { ...crowds, version: '0.1.0' } }), { code: 'bad-input', message: /are of version 0\.1\.0, and this is / }) // prettier-ignore
})

test('a save goes on with the same digits, and only into a world that has the same', () => {
  const [plain, other] = [go(pile(false), 90), crowded()]
  const [ofPlain, ofOther] = [plain, other].map((world) => copyOf(world.save())) as [SavedWorld, SavedWorld]
  const before = digitsOf(plain)
  assert.throws(() => plain.load(ofOther), { code: 'wrong-save', message: /from a world with `crowds`, and this one is without them[^]*createWorld\(\{ crowds \}\)/ }) // prettier-ignore
  assert.throws(() => other.load(ofPlain), { code: 'wrong-save', message: /from a world without `crowds`, and this one is with them[^]*createWorld\(\)/ }) // prettier-ignore
  assert.throws(() => plain.load(ofOther, { solidsMayDiffer: true }), { code: 'wrong-save' })
  for (const crowds of [false, null, 1])
    assert.throws(() => other.load({ ...ofOther, crowds: crowds as never }), { code: 'wrong-save', message: /its `crowds` is / })
  assert.equal(digitsOf(plain), before, 'nothing has changed')
  for (const [world, saved, withCrowds] of [
    [plain, ofPlain, false],
    [other, ofOther, true],
  ] as const) {
    const loaded = cup(withCrowds, 200)
    loaded.load(saved)
    assert.equal(membersOf(loaded), membersOf(world))
    for (let i = 0; i < 120; i++) assert.equal(digitsOf(go(loaded, 1)), digitsOf(go(world, 1)), `step ${i}`)
  }
})

test('a table that changed goes on with its crowds', () => {
  const world = crowded()
  const next = make(true)
  next.put({ ...world.solids[0]!, bounce: 0.5 } as never)
  next.load(copyOf(world.save()), { solidsMayDiffer: true })
  assert.equal(membersOf(next), membersOf(world))
  assert.ok(membersOf(go(next, 5)) > 20)
})

test('a save with a wrong list of members is refused', () => {
  const world = crowded()
  const saved = world.save()
  for (const crowd of [[999], ['0'], 5, [null]]) {
    const { data } = copyOf(saved) as unknown as { data: { engine: object } }
    assert.throws(() => world.load({ ...saved, data: { ...data, engine: { ...data.engine, crowd } } }), { code: 'wrong-save' }, `${crowd}`) // prettier-ignore
  }
})
