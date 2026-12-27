// A changed table must not supply old contact memory to a pushed solid from a save.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { ballIn } from '../src/solver/save.ts'
import type { Saved } from '../src/world/saved.ts'
import { box, pushed } from './pushed-shapes.ts'
import { open, solid, wall } from './support.ts'

const jaw = (id: string, x: number) => solid(id, wall([[x, -50], [x, 50]]), { motion: { is: 'slide', along: [1, 0, 0] }, tag: id })
const solids = [jaw('left', -60), jaw('right', 60), pushed('it', [0, 0], box(-20, -20, 20, 20))]
const far = solid('far', wall([[500, -50], [500, 50]]))

function squeeze(w: World) {
  for (let k = 0; k < 480 && !w.blocked('it'); k++) {
    w.aim('left', w.moved('left') + 0.4)
    w.aim('right', w.moved('right') - 0.4)
    w.step()
  }
  assert.ok(w.blocked('it'))
}

function heldBy(w: World) {
  const data = w.save().data as Saved
  const place = data.pushed.find(({ id }) => id === 'it')!.place
  const mover = ballIn(data.engine.balls[place]!).squeezedBy
  return mover < 0 ? undefined : data.solids.solids.find((row) => row[4] === mover)![0]
}

for (const change of ['none', 'wall', 'mover']) {
  test('loading before and after a squeeze with change: ' + change, () => {
    const source = open(solids)
    const initial = source.save()
    squeeze(source)
    const squeezed = source.save()
    assert.equal(heldBy(source), 'right')
    const target = change === 'mover' ? [jaw('extra', 500), ...solids] : solids
    const used = open(target)
    if (change === 'mover') {
      const index = (w: World) => (w.save().data as Saved).solids.solids.find(([id]) => id === 'right')![4]
      assert.notEqual(index(used), index(source))
    }
    for (const saved of [initial, squeezed]) {
      const fresh = open(target)
      if (saved === initial) squeeze(used)
      if (change === 'wall') {
        if (saved === initial) used.put(far)
        fresh.put(far)
      }
      for (const w of [fresh, used]) {
        const copy = JSON.parse(JSON.stringify(saved))
        if (change === 'none') w.load(copy)
        else w.load(copy, { solidsMayDiffer: true })
      }
      const kept = saved === squeezed && change === 'none'
      assert.equal(fresh.blocked('it'), kept)
      assert.equal(heldBy(fresh), kept ? 'right' : undefined)
      for (let i = 0; i <= 2; i++) {
        assert.equal(used.blocked('it'), fresh.blocked('it'))
        assert.equal(heldBy(used), heldBy(fresh))
        assert.deepEqual(used.save(), fresh.save())
        if (i < 2) {
          used.step()
          fresh.step()
        }
      }
    }
  })
}

for (const replacement of [false, true]) {
  const kind = replacement ? 'a different motion' : 'no matching solid'
  test('a pushed solid keeps its destination pose but forgets the squeeze with ' + kind, () => {
    const w = open(solids)
    squeeze(w)
    const pose = w.where('it')
    const source = open(solids.slice(0, 2))
    if (replacement) source.put(jaw('it', 300))
    w.load(source.save(), { solidsMayDiffer: true })
    assert.deepEqual(w.where('it'), pose)
    assert.ok(w.isOn('it'))
    assert.equal(w.blocked('it'), false)
    assert.equal(heldBy(w), undefined)
    w.step()
    assert.equal(w.blocked('it'), false)
  })

  test('a slide keeps its destination position but forgets the wait with ' + kind, () => {
    const w = open(solids)
    squeeze(w)
    assert.ok(w.blocked('right'))
    const position = w.moved('right')
    const source = open([solids[0]!, solids[2]!])
    if (replacement) source.put(solid('right', wall([[300, -50], [300, 50]])))
    w.load(source.save(), { solidsMayDiffer: true })
    assert.equal(w.moved('right'), position)
    assert.ok(w.isOn('right'))
    assert.equal(w.blocked('right'), false)
    w.step()
    assert.equal(w.blocked('right'), false)
  })
}

test('an edited load preserves a new solid placed and switched off in the destination', () => {
  const w = open(solids)
  w.switch('it', false)
  w.jump('it', { at: [0, 80], angle: 0 })
  w.switch('right', false)
  const pose = w.where('it')
  w.load(open([]).save(), { solidsMayDiffer: true })
  assert.deepEqual(w.where('it'), pose)
  assert.equal(w.isOn('it'), false)
  assert.equal(w.isOn('right'), false)
})
