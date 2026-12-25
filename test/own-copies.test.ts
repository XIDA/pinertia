// The world keeps nothing that belongs to the game, and gives nothing away that it still needs: whatever a game does to an object or a list
// after a call, the world and its saves stay as they are.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createWorld,
  limits,
  lineOf,
  type Ball,
  type Road,
  type SavedWorld,
  type Sensor,
  type Solid,
  type XYZ,
} from '../src/index.ts'
import { gapTo, Watch } from '../src/testing.ts'
import { flipper, floor, open, post, R, SLOPE, sensor, solid, wall } from './support.ts'

/** Changes every number, text, function, and list in it, as far as it lets us. */
function spoil(value: unknown): void {
  if (typeof value !== 'object' || value === null) return
  for (const [name, inside] of Object.entries(value)) {
    spoil(inside)
    const other = typeof inside === 'number' ? inside + 7 : typeof inside === 'object' ? inside : typeof inside === 'boolean' ? !inside : 'spoiled' // prettier-ignore
    Reflect.set(value, name, other)
  }
  if (Array.isArray(value) && !Object.isFrozen(value)) {
    value.pop()
    value.unshift('spoiled')
  }
}

const square = (): [number, number][] => [[-180, 100], [180, 100], [180, 400], [-180, 400]] // prettier-ignore
const solids = (): (Solid | Sensor)[] => [
  floor(-300, -100, 300, 900),
  solid('sides', [wall([[-250, 0], [-250, 700], [250, 700], [250, 0], [-250, 0]])]), // prettier-ignore
  solid('ring', { is: 'arc', at: [0, 550], radius: 60, start: 0, sweep: 300, thick: 8, bottom: 0, top: 40 }, { bounce: { slow: 0.8, fast: 0.5 } }), // prettier-ignore
  solid('ramp', { is: 'road', path: [[-200, 420, 0], [-200, 600, 60]], width: 50, side: 20 }), // prettier-ignore
  sensor('grass', { is: 'floor', outline: [[0, 420], [100, 420], [100, 480], [0, 480]], z: 0 }, { brake: 0.2 }), // prettier-ignore
  solid('hill', { is: 'road', at: [-240, -80, 0], angle: 0, width: 30, side: 10, pieces: [{ up: 30, radius: 80 }, { go: 60 }, { up: -30, radius: 80, shift: 4 }] }), // prettier-ignore
  sensor('light', post(100, 300)),
  solid('kicker', post(-60, 300, 12), { decide: ({ speed }) => (speed > 0.2 ? 1 : 'bounce') }),
  flipper('bat', -60, 60, 1),
  solid('arm', wall([[120, 550], [180, 550]]), { motion: { is: 'turn', at: [150, 550, 0], axis: [0, 0, 1] } }), // prettier-ignore
  solid('lift', post(210, 640), { motion: { is: 'slide', along: [0, 1, 0] } }),
  solid('ghost', post(-100, 500, 10), { motion: { is: 'carried', at: [-100, 500, 0] } }),
  solid('crate', { is: 'block', corners: [[20, 180], [60, 180], [60, 220], [20, 220]], round: 2, bottom: 0, top: 30 }, { motion: { is: 'pushed', at: [40, 200, 0], mass: 1, brake: 0.1, within: square() } }), // prettier-ignore
]

/** Plays the same game with a player who leaves everything alone, or changes all that went in or came out. Returns all that it saw. */
function play(spoils: boolean): string[] {
  const seen: string[] = []
  const given: unknown[] = []
  const give = <T>(value: T): T => (given.push(value), value)
  const after = <T>(answer: T): T => {
    if (spoils) given.forEach(spoil)
    given.length = 0
    return answer
  }
  const look = (answer: unknown): void => {
    seen.push(JSON.stringify(after(answer)))
    if (spoils) spoil(answer)
  }
  const world = createWorld()
  world.gravity = give([...SLOPE]) as unknown as XYZ
  after(null)
  for (const one of solids()) look(world.put(give(one)))
  const ball = world.add(give({ at: [100, 340, R], velocity: [0.2, -1, 0], spin: [90, 0, 0], gravity: [0, -2, -9], ignores: ['red'] })) // prettier-ignore
  after(null)
  const other = world.add(give({ at: [-60, 350, R], tag: 'red' }))
  after(null)
  const third = world.add(give({ at: [-60, 380, R], velocity: [0, -1, 0] }))
  after(null)
  look(world.change(third, give({ radius: 12, gravity: [0, -1, -9], ignores: ['blue'] })))
  world.force = () => give([0.1, 0, 0]) as unknown as XYZ
  const ask = (): void => {
    look(world.balls)
    look(world.balls)
    look(world.solids)
    look(world.ball(other))
    look(world.hits)
    look(world.ballHits)
    look(world.pushedHits)
    look(world.freed)
    look(world.gravity)
    look(world.where('ghost'))
    look(world.where('crate'))
    look(world.ahead(give([0, 500, R]), give([0, -400, 0]), R))
    look(world.fit(give([240, 300, R]), R, 3, give(['ring'])))
    look(world.fit(give([0, 300, R]), R))
    look(world.fit(give([-215, -80, 10]), 9, 8))
    look(world.touching(other))
    look(world.isFree(give([-60, 350, R]), R))
    for (const place of [[-200, 500, R], [0, 610, R], [150, 565, R], [40, 240, R], [-100, 525, R], [-20, 60, R], [-210, -80, 30], [-120, -75, 60]] as const) look(world.room(give([...place]), R)) // prettier-ignore
  }
  let saved: SavedWorld | undefined
  let words = ''
  for (let step = 0; step < 240; step++) {
    if (step === 20) world.power('bat', true, 0.03)
    if (step === 60) world.place(other, give({ at: [0, 120, R], velocity: [0.5, 1, 0], spin: [0, 0, 5] }))
    after(null)
    world.push('crate', give([0.01, 0, 0]))
    world.pull('crate', give([0.5, 0.2, 0]))
    world.push(ball, give([0.001, 0, 0]))
    world.aim('arm', world.moved('arm') + 1)
    const { at, angle } = world.where('ghost')
    world.carry('ghost', give({ at: [at[0] + 0.3, at[1]], angle: angle + 1 }))
    after(null)
    if (step % 40 === 25) {
      // In the middle of the calls for the next step, so that the save holds all kinds of wishes.
      if (step === 25) {
        saved = world.save()
        words = JSON.stringify(saved)
        world.pull('crate', [1, 1, 0])
        world.load(saved)
        assert.equal(JSON.stringify(saved), words, 'a call after the save changes nothing in it')
      }
      const save = world.save()
      seen.push(JSON.stringify(save))
      world.load(save)
      if (spoils) spoil(save)
      seen.push(JSON.stringify(world.save()))
    }
    world.step()
    after(null)
    ask()
  }
  assert.equal(JSON.stringify(saved), words, 'the game that went on changes nothing in its save')
  return seen
}

test('a game may change all that it gave to a call or got from it, and the world stays as it is', () => {
  const [kind, wild] = [play(false), play(true)]
  assert.ok(kind.length > 4000)
  const first = kind.findIndex((words, i) => words !== wild[i])
  assert.equal(wild[first], kind[first], `the first difference is answer ${first}`)
})

test('each world without such an event gives an empty list that nobody else has filled', () => {
  const [one, two] = [open(), open()]
  one.step()
  two.step()
  for (const name of ['hits', 'ballHits', 'pushedHits', 'freed'] as const) {
    Reflect.set(one[name], 0, 'something')
    assert.equal(two[name].length, 0, name)
  }
  one.step()
  for (const name of ['hits', 'ballHits', 'pushedHits', 'freed'] as const) assert.equal(one[name].length, 0, name)
})

test('a list of balls that the game changed is right again at the next question', () => {
  const world = createWorld()
  const ids = [world.add({ at: [0, 200, R] }), world.add({ at: [80, 200, R] })]
  const changed = world.balls as Ball[]
  changed.reverse()
  assert.deepEqual(world.balls.map(({ id }) => id), ids) // prettier-ignore
  assert.throws(() => Object.assign(world.balls[0]!, { x: 5 }), TypeError, 'each ball in it is frozen')
})

test('a place that `carry` got cannot change afterwards, so nothing gets past the limit of the speed', () => {
  const world = open([solids().find(({ id }) => id === 'ghost')!])
  const to = { at: [-100, 501] as [number, number], angle: 0 }
  world.carry('ghost', to)
  to.at[1] = 800
  world.step()
  assert.deepEqual(world.where('ghost').at.map(Math.round), [-100, 501])
})

test('a list that asks for one place after the other gets the answer for each place', () => {
  const road = solid('road', { is: 'road', at: [0, 0, 0], angle: 0, width: 100, side: 0, pieces: [{ go: 100 }] })
  const world = open([road])
  const place: [number, number, number] = [0, 50, 0]
  world.room(place, R)
  place[0] = 70
  place[1] = -20
  assert.equal(world.room(place, R), open([road]).room(place, R))
  assert.throws(() => world.add({ at: place }), /road is there/)
})

test('the line of a road does not change with the road', () => {
  const roads: Road[] = [
    { is: 'road', path: [[0, 0, 0], [0, 100, 20]], width: 40, side: 10 }, // prettier-ignore
    { is: 'road', at: [0, 0, 0], angle: 0, width: 40, side: 10, pieces: [{ go: 100 }] },
  ]
  for (const road of roads) {
    const line = lineOf(road)
    const words = JSON.stringify(line)
    spoil(road)
    assert.equal(JSON.stringify(line), words)
  }
})

test('a judge goes on with the solids that it got, also when the game builds the next ones from the same lists', () => {
  const path: [number, number][] = [[-100, 0], [100, 0]] // prettier-ignore
  const one = solid('wall', wall(path))
  const world = open([one])
  const watch = new Watch(world, { solids: [one] })
  const gap = gapTo(one)
  path[0] = [900, 0]
  path[1] = [900, 100]
  assert.equal(gap([0, 20, 20]), 15)
  const ball = world.add({ at: [0, 30, 20], velocity: [0, -9, 0] })
  for (let i = 0; i < 20; i++) assert.equal(watch.step(), undefined)
  assert.ok(world.ball(ball)!.vy > 0, 'it came back from the wall')
})

test('a second pull changes no save from before', () => {
  const world = open([solids().find(({ id }) => id === 'crate')!])
  world.pull('crate', [1, 0, 0])
  const saved = world.save()
  const words = JSON.stringify(saved)
  world.pull('crate', [5, 0, 0])
  assert.equal(JSON.stringify(saved), words)
})

test('nobody changes the limits of the engine', () => {
  Reflect.set(limits, 'solidSpeed', 100)
  assert.equal(limits.solidSpeed, 12)
})
