// Edited loads must agree in every saved field when the destination poses agree.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type World, type World2D } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { floor, open, solid, wall } from './support.ts'

const feel = { bounce: 0.3, grip: 0.2 }
const gate = { id: 'gate', shapes: [{ is: 'wall', path: [[-55, 40], [55, 40]], thick: 10 }], ...feel } as const

function compare(fresh: World | World2D, used: World | World2D, saved: ReturnType<World['save']>) {
  for (const w of [fresh, used]) w.load(JSON.parse(JSON.stringify(saved)), { solidsMayDiffer: true })
  for (let step = 0; step <= 20; step++) {
    if (step <= 3 || step === 20) assert.deepEqual(used.save(), fresh.save(), 'step ' + step)
    if (step < 20) {
      fresh.step()
      used.step()
    }
  }
}

for (const match of ['same', 'absent', 'different']) {
  for (const waiting of [false, true]) {
    const label = match + (waiting ? ' after waiting' : ' after idle steps')
    for (const kind of ['slide', 'turn'] as const) {
      test('edited load of a ' + kind + ': ' + label, () => {
        const table = () => {
          const w = createWorld({ gravity: [0, -1.1] })
          w.put({ id: 'roof', shapes: [{ is: 'wall', path: [[-75, 20], [-75, 125], [75, 125], [75, 20]], thick: 10 }], ...feel })
          w.put({ id: 'rest', shapes: [{ is: 'wall', path: [[300, 0], [400, 0]], thick: 10 }], ...feel })
          return w
        }
        const motion = kind === 'turn' ? { is: kind, at: [-55, 40] } as const : { is: kind, along: [0, 1] } as const
        const source = table()
        if (match === 'same') source.put({ ...gate, motion, bounce: 0.4 })
        if (match === 'different') source.put(gate)
        source.add({ at: [350, 18.5], radius: 13.5 })
        source.step()
        const fresh = table()
        const used = table()
        for (const w of [fresh, used]) w.put({ ...gate, motion })
        if (waiting) {
          used.add({ at: [0, 62] })
          for (let i = 0; i < 400 && !used.blocked('gate'); i++) {
            used.aim('gate', used.moved('gate') + (kind === 'slide' ? 0.6 : 0.5))
            used.step()
            fresh.aim('gate', used.moved('gate'))
            fresh.step()
          }
          assert.ok(used.blocked('gate'))
          assert.ok(!fresh.blocked('gate'))
        } else used.step()
        const q = fresh.moved('gate')
        assert.equal(used.moved('gate'), q)
        compare(fresh, used, source.save())
        assert.equal(used.moved('gate'), match === 'same' ? 0 : q)
      })
    }

    test('edited load of a pushed body: ' + label, () => {
      const jaw = (id: string, x: number) => solid(id, wall([[x, -50], [x, 50]]), { motion: { is: 'slide', along: [1, 0, 0] } })
      const jaws = [jaw('left', -60), jaw('right', 60), floor(300, -50, 400, 50)]
      const extra = pushed('extra', [0, 0], box(-20, -20, 20, 20))
      const source = open(jaws, [0, 0, -9.81])
      if (match === 'same') source.put({ ...extra, bounce: 0.4 })
      if (match === 'different') source.put(jaw('extra', 500))
      source.add({ at: [350, 0, 13.5], radius: 13.5 })
      source.step()
      const fresh = open([...jaws, extra])
      const used = open([...jaws, extra])
      if (waiting) {
        for (let i = 0; i < 500 && !used.blocked('extra'); i++) {
          used.aim('left', used.moved('left') + 0.4)
          used.aim('right', used.moved('right') - 0.4)
          used.step()
        }
        assert.ok(used.blocked('extra'))
      } else used.step()
      assert.deepEqual(used.where('extra'), fresh.where('extra'))
      compare(fresh, used, source.save())
    })
  }
}

test('an edited load keeps the motion of new carried and pushed solids', () => {
  const lift = solid('lift', wall([[0, 300], [40, 300]]), { motion: { is: 'carried', at: [0, 300, 0] } })
  const w = open([lift, pushed('pin', [0, 0], box(-10, -10, 10, 10))])
  w.carry('lift', { at: [1, 300], angle: 2 })
  w.push('pin', [0.3, 0, 0])
  w.step()
  const poses = () => [w.where('lift'), w.where('pin')]
  const before = poses()
  assert.ok(before.every(({ velocity }) => velocity[0] > 0))
  w.load(open([]).save(), { solidsMayDiffer: true })
  assert.deepEqual(poses(), before)
})
