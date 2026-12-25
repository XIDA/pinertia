// What a game can read back from the world: its solids as they were put, what is on, and one ball. Also after a save is loaded.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Sensor, Solid, World } from '../src/index.ts'
import { flipper, open, post, R, run, sensor, solid, state, STEP, STILL, wall } from './support.ts'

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
  world.step()
  assert.equal(world.isPowered('bat'), false, 'the press comes in the second step')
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
  assert.deepEqual([areOn(world), world.isPowered('bat')], [['bat', 'door'], false], 'the press of the save still waits')
  const q = world.moved('bat')
  world.step()
  assert.ok(world.isPowered('bat') && world.moved('bat') !== q)
  assert.throws(() => world.isOn('nobody'), /nobody[^]*Fix:/)
  assert.throws(() => world.isPowered('door'), /^PinertiaError: door: it has no coil[^]*Fix:/)
})

test('`isPowered` is the coil at that moment: before the press, in the middle of its step, after it, and after `load`', () => {
  const heard: boolean[] = []
  // The ball meets the bell after about 2 ms of the step.
  const bell = solid('bell', post(0, 200), { decide: () => (heard.push(world.isPowered('bat')), 'bounce') })
  const world = open([...solids(), bell])
  const id = world.add(state([0, 200 - 5 - R - 4, R], [0, 2, 0]))
  for (const [on, after, inside] of [
    [true, 0.004, false],
    [false, 0.004, true],
    [true, 0.0005, true],
    [false, 0.0005, false],
    [true, 0, true],
  ] as const) {
    world.place(id, state([0, 200 - 5 - R - 4, R], [0, 2, 0]))
    world.power('bat', on, after)
    assert.equal(world.isPowered('bat'), !on, 'before the step')
    const saved = world.save()
    world.step()
    assert.equal(world.isPowered('bat'), on, 'after the step')
    world.load(saved)
    assert.equal(world.isPowered('bat'), !on, 'the press of the save still waits')
    world.step()
    assert.equal(world.isPowered('bat'), on, 'after `load` and the step')
    assert.deepEqual(heard.splice(0), [inside, inside], `${on} after ${after} s`)
  }
})

test('of two presses, `isPowered` follows the one whose time has come', () => {
  const world = open(solids())
  world.power('bat', true, 2.5 * STEP)
  world.power('bat', false, 4.5 * STEP)
  const says = Array.from({ length: 6 }, () => (world.step(), world.isPowered('bat')))
  assert.deepEqual(says, [false, false, true, true, false, false])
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
