// What a game can read back from the world: its solids as they were put, what is on, and one ball. Also after a save is loaded.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Sensor, Solid, World } from '../src/index.ts'
import { flipper, open, post, R, run, sensor, solid, state, STILL, wall } from './support.ts'

const solids = (): (Solid | Sensor)[] => [
  flipper('bat', 0, 0, 1),
  solid('target', post(200, 0)),
  sensor('eye', post(300, 0)),
  solid('door', wall([[400, 0], [440, 0]]), { motion: { is: 'slide', along: [0, 1, 0] }, decide: () => 'bounce' }), // prettier-ignore
]
const NAMES = ['bat', 'target', 'eye', 'door']
const areOn = (world: World): string[] => NAMES.filter((id) => world.isOn(id))

test('`solids` gives them back as they were put, in this order, and nobody can change them', () => {
  const given = solids()
  const world = open(given)
  assert.deepEqual(world.solids, given)
  assert.equal((world.solids[3] as Solid).decide, (given[3] as Solid).decide)
  const list = world.solids
  world.switch('target', false)
  world.aim('door', 5)
  world.step()
  assert.equal(world.solids, list, 'it makes no garbage')
  assert.throws(() => (list as Solid[]).push(solid('spoiled', post(0, 0))), TypeError)
  assert.deepEqual(world.solids, given, 'where it is now, and if it is on, is another question')
  assert.throws(() => Object.assign(world.solids[1]!, { bounce: 1 }), TypeError)
  assert.throws(() => (world.solids[1]!.shapes as unknown[]).push('spoiled'), TypeError)
  world.remove('target')
  assert.equal(list.length, 4, 'what a game got before stays as it was')
  world.put(solid('bat', post(0, 0)))
  assert.deepEqual(world.solids.map(({ id }) => id), ['eye', 'door', 'bat']) // prettier-ignore
  const again = open(world.solids)
  assert.deepEqual(again.solids, world.solids, 'they fit into another world')
})

test('`isOn` and `isPowered` say what is now, also after `load`', () => {
  const [world, other] = [open(solids()), open(solids())]
  assert.deepEqual(areOn(world), NAMES)
  world.switch('target', false)
  world.switch('eye', false)
  world.power('bat', true, 0.005)
  assert.equal(world.isPowered('bat'), true, 'also before the press comes, in the second step')
  world.step()
  assert.equal(world.isPowered('bat'), true)
  const early = world.save()
  world.step()
  assert.equal(world.isPowered('bat'), true)
  const late = world.save()
  other.load(late)
  assert.deepEqual([areOn(other), other.isPowered('bat')], [['bat', 'door'], true])
  world.power('bat', false)
  world.switch('target', true)
  world.step()
  assert.deepEqual([areOn(world), world.isPowered('bat')], [['bat', 'target', 'door'], false])
  world.load(early)
  assert.deepEqual([areOn(world), world.isPowered('bat')], [['bat', 'door'], true], 'the press of the save still waits')
  const q = world.moved('bat')
  world.step()
  assert.ok(world.isPowered('bat') && world.moved('bat') !== q)
  assert.throws(() => world.isOn('nobody'), /nobody[^]*Fix:/)
  assert.throws(() => world.isPowered('door'), /^PinertiaError: door: it has no coil[^]*Fix:/)
})

test('`isPowered` says the same before and after the presses of a step, and in the end it is true', () => {
  const times = [0, 0.001, 0.003, 0.1]
  for (const first of times)
    for (const second of times) {
      const world = open(solids())
      world.power('bat', true, first)
      world.power('bat', false, second)
      const says: boolean[] = []
      for (let i = 0; i < 40; i++) {
        says.push(world.isPowered('bat'))
        world.step()
      }
      const isUp = world.moved('bat') > 24
      assert.equal(isUp, first > second)
      assert.deepEqual([...new Set(says)], [isUp], `true after ${first} s, false after ${second} s`)
    }
})

test('a toggle with `isPowered` works while a press waits', () => {
  for (const after of [0, 0.001, 0.05]) {
    const world = open(solids())
    const toggle = (): boolean => {
      world.power('bat', !world.isPowered('bat'), after)
      return world.isPowered('bat')
    }
    assert.deepEqual([toggle(), toggle(), toggle()], [true, false, true])
    const saved = world.save()
    run(world, 20)
    assert.equal(world.isPowered('bat'), true)
    assert.equal(toggle(), false)
    world.load(saved)
    assert.equal(world.isPowered('bat'), true, 'directly after `load`')
  }
})

test('`isPowered` says so in the step of the press, too, before the coil is on', () => {
  const heard: boolean[] = []
  const world = open([...solids(), solid('bell', post(0, 200), { decide: () => (heard.push(world.isPowered('bat')), 'bounce') })])
  world.add(state([0, 200 - 5 - R - 1, R], [0, 2, 0]))
  world.power('bat', true, 0.004)
  world.step()
  assert.deepEqual(heard, [true])
})

test('`ball` gives one ball as it is in `balls`, and null when it is gone', () => {
  const world = open([], STILL, 2)
  const [first, second] = [world.add(state([0, 0, R], [1, 0, 0])), world.add(state([100, 0, R]))]
  run(world, 10)
  assert.equal(world.ball(first), world.balls[0])
  assert.equal(world.ball(second), world.balls[1])
  const saved = world.save()
  world.remove(first)
  assert.equal(world.ball(first), null)
  assert.equal(world.ball(second)?.x, 100)
  world.load(saved)
  assert.equal(world.ball(first)?.id, first)
  assert.equal(world.ball(99), null)
  assert.throws(() => world.ball('1' as never), /^PinertiaError: Ball 1: its id is no number[^]*Fix:/)
})
