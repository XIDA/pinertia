// Rule callbacks must see the same step after a load as during uninterrupted play.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'

test('a rule cannot read a stale hit on a different wall after a save', () => {
  const w = createWorld({ is2D: true })
  const wall = (x: number) => ({ is: 'wall', path: [[x, 0], [x + 100, 0]], thick: 4 } as const)
  w.put({ id: 'first', shapes: [wall(0)], bounce: 1, grip: 0 })
  w.put({ id: 'second', shapes: [wall(200)], bounce: 1, grip: 0, decide: () => w.hits.length ? 'pass' : 'bounce' })
  w.add({ at: [50, 30], velocity: [0, -6] })
  const id = w.add({ at: [250, 55], velocity: [0, -6] })
  w.step()
  assert.equal(w.hits[0]?.solid, 'first')
  const saved = w.save()
  w.step()
  const speed = w.ball(id)!.vy
  w.load(saved)
  w.step()
  assert.equal(speed, w.ball(id)!.vy)
  assert.ok(speed > 0)
})

/** A slide goes up below a roof until the ball between them stops it. */
function blockedSlide() {
  const roof = { id: 'roof', shapes: [{ is: 'wall', path: [[-60, 130], [60, 130]], thick: 10 }], bounce: 0.3, grip: 0.2 } as const
  const slide = { id: 'slide', shapes: [{ is: 'wall', path: [[-60, 40], [60, 40]], thick: 10 }], bounce: 0.3, grip: 0.2, motion: { is: 'slide', along: [0, 1] } } as const // prettier-ignore
  const w = createWorld({ gravity: [0, -1.1] })
  for (const solid of [roof, slide]) w.put(solid)
  w.add({ at: [0, 65] })
  for (let i = 0; i < 400 && !w.blocked('slide'); i++) {
    w.aim('slide', w.moved('slide') + 0.6)
    w.step()
  }
  assert.ok(w.blocked('slide'))
  const again = () => w.load(JSON.parse(JSON.stringify(w.save())))
  return { w, slide, again }
}

test('a game that asks between two steps hears after a load, too, that a solid had to wait', () => {
  const { w, again } = blockedSlide()
  again()
  assert.ok(w.blocked('slide'))
  w.switch('slide', false)
  again()
  assert.ok(w.blocked('slide'))
  w.step()
  assert.ok(!w.blocked('slide'))
})

test('a solid that takes the place of one that had to wait did not wait itself, before and after a load', () => {
  const { w, slide, again } = blockedSlide()
  w.put({ ...slide, bounce: 0.1 })
  assert.ok(!w.blocked('slide'))
  again()
  assert.ok(!w.blocked('slide'))
})

test('a broken save, in which a solid that is gone had to wait, does not stop the game', () => {
  const { w, again } = blockedSlide()
  const { movers } = (w.save().data as { engine: { movers: unknown } }).engine
  w.remove('slide')
  const saved = JSON.parse(JSON.stringify(w.save()))
  saved.data.engine.movers = JSON.parse(JSON.stringify(movers))
  w.load(saved)
  w.step()
  again()
})
