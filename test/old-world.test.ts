// A table that runs for hours plays the same as a new one: no bit of a motion depends on the age of the world.
import assert from 'node:assert/strict'
import test from 'node:test'
import { Watch } from '../src/testing.ts'
import { solverOf } from './crowd-scenes.ts'
import { open, solid, state, wall } from './support.ts'

test('a ball that touches a flipper just as its motor gives the next push goes the same way in an old world', () => {
  const play = (hours: number, y: number): string => {
    const path = [[200, 200], [270, 200]] as const // prettier-ignore
    const motion = { is: 'hinge', at: [200, 200, 0], stops: [0, 50], tipSpeed: { up: 8 } } as const
    const world = open([solid('bat', wall(path, 10, 3, 30), { motion, bounce: 0, grip: 0.2 })])
    solverOf(world).time = hours * 3600
    world.add(state([201, y, 16]))
    world.power('bat', true, 0)
    world.step()
    return JSON.stringify(world.balls)
  }
  // At this height the touch and the push are 1e-13 s apart. An old clock takes them for one moment.
  const y = 223.50078422647925
  for (const hours of [1, 5, 300]) assert.equal(play(hours, y), play(0, y), `after ${hours} hours`)
})

test('the judge finds nothing in a world that has run for days', () => {
  // Beyond 16,384 s, the clock of the world rounds by more than the judge allowed for the end of a step.
  const world = open([solid('bat', wall([[200, 200], [270, 200]], 10, 3, 30), { motion: { is: 'hinge', at: [200, 200, 0], stops: [0, 50], tipSpeed: { up: 8 } } })]) // prettier-ignore
  solverOf(world).time = 1e6
  world.add(state([240, 260, 16]))
  const watch = new Watch(world)
  for (let i = 0; i < 240; i++) {
    if (i % 40 === 20) world.power('bat', true, 0.0013)
    if (i % 40 === 35) world.power('bat', false, 0.0013)
    assert.equal(watch.step(), undefined)
  }
})
