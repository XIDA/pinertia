// A hold hides speed until the next step. A push between steps still belongs to the saved body.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ballIn } from '../src/solver/save.ts'
import type { Saved } from '../src/world/saved.ts'
import { pushed } from './pushed-shapes.ts'
import { open, solid, wall } from './support.ts'

const feel = { bounce: 1, grip: 0 }
const pin = pushed('pin', [0, 0], [[0, 0]], { r: 10, brake: 0, more: feel })
const rails = [-15.02, 15.02].map((y) => solid(String(y), wall([[-300, y], [300, y]], 5), feel))
const far = solid('far', wall([[500, -100], [500, 100]]), feel)

function held(steps: number, push: number) {
  const w = open([...rails, pin])
  w.push('pin', [0, 10, 0])
  for (let i = 0; i < steps; i++) w.step()
  if (push) w.push('pin', [push, 0, 0])
  const { engine, pushed } = w.save().data as Saved
  const body = ballIn(engine.balls[pushed[0]!.place]!)
  assert.deepEqual([body.held, body.squeezedBy, body.vx], [true, -1, push])
  if (steps === 2) assert.equal(body.vy, 0)
  return w
}

for (const steps of [1, 2]) {
  test('a push after held step ' + steps + ' survives an edit', () => {
    const original = held(steps, 1)
    const saved = original.save()
    const normal = open([...rails, pin])
    normal.load(saved)
    const option = open([...rails, pin])
    option.load(saved, { solidsMayDiffer: true })
    const edited = open([pin])
    edited.load(saved, { solidsMayDiffer: true })
    const absent = held(steps, 1)
    absent.load(open(rails).save(), { solidsMayDiffer: true })
    const replaced = held(steps, 1)
    replaced.load(open([...rails, { ...far, id: 'pin' }]).save(), { solidsMayDiffer: true })
    const worlds = [original, normal, option, absent, replaced]
    for (const w of worlds) for (const rail of rails) w.remove(rail.id)
    for (let i = 1; i <= 20; i++) {
      for (const w of [...worlds, edited]) {
        w.step()
        assert.deepEqual(w.where('pin'), original.where('pin'))
        assert.equal(w.where('pin').velocity[0], 1)
        assert.ok(Math.abs(w.where('pin').at[0] - i * 1000 / 240) < 1e-8)
      }
    }
  })

  test('no sideways drift or escape without a new push after held step ' + steps, () => {
    const w = open([...rails, pin, far])
    w.load(held(steps, 0).save(), { solidsMayDiffer: true })
    for (let i = 0; i < 20; i++) {
      w.step()
      const { at: [x, y] } = w.where('pin')
      assert.equal(x, 0)
      assert.ok(Math.abs(y) <= 0.020001)
    }
  })
}

test('a ball trapped between the held pin and a wall stays on its side', () => {
  const end = solid('end', wall([[31.01, -40], [31.01, 40]]), feel)
  const source = held(2, 1)
  source.put(end)
  const id = source.add({ at: [18.005, 0, 20], radius: 8 })
  const edited = open([...rails, pin, end, far])
  edited.load(source.save(), { solidsMayDiffer: true })
  let moved = false
  for (let i = 0; i < 20; i++) {
    for (const w of [source, edited]) {
      w.step()
      const { x, y } = w.ball(id)!
      const { at: [px, py] } = w.where('pin')
      if (w === edited && x !== 18.005) moved = true
      assert.ok(px < x && x <= 18.02 && Math.abs(y) <= 2.03)
      assert.ok(Math.hypot(x - px, y - py) >= 17.99)
    }
  }
  assert.ok(moved)
})
