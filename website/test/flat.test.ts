// The table that is 3D or 2D: both worlds play the same game, and the page says so only as long as it is true.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, STEPS_PER_SECOND, type World, type World2D } from 'pinertia'
import { Mesh, SphereGeometry } from 'three'
import { FLAT_CODE, FLAT_TABLE, FlatTable, flatSolids, flatWords, solidSolids, startAt } from '../src/table/flat.ts'
import { read } from './english.ts'
import { byId, Fake, fire, pageWith, wait } from './fake-page.ts'

const { flatStation } = await import('../src/table/flat-station.ts')
type FlatView = import('../src/table/flat-view.ts').FlatView

test('a ball leaves the table from wherever it starts, and both worlds agree on each place', () => {
  let longest = 0
  for (let x = FLAT_TABLE.left; x <= FLAT_TABLE.right; x += 0.5) {
    const table = new FlatTable()
    table.drop(x)
    assert.equal(table.flat.balls.length, 1, `${x} mm: there is no room`)
    let seconds = 0
    for (; table.flat.balls.length > 0; seconds += 0.1) {
      assert.ok(seconds < 6, `${x} mm: it is still there after ${seconds} s`)
      table.go(0.1)
    }
    longest = Math.max(longest, seconds)
    assert.equal(table.solid.balls.length, 0)
    assert.ok(table.compared > 0.35 * STEPS_PER_SECOND, `${x} mm: ${table.compared}`) // nothing falls 0.6 m faster
    assert.equal(table.differ, 0)
  }
  console.log(`the longest way takes ${longest.toFixed(1)} s`)
})

test('no ball starts straight above a peg or a bumper, or in a wall', () => {
  for (const { id, shapes } of flatSolids()) {
    if (id === 'sides') continue
    const [shape] = shapes as unknown as [{ path: readonly (readonly [number, number])[] }]
    const [[x]] = shape.path as [readonly [number, number]]
    for (const near of [x - 0.5, x, x + 0.5]) assert.ok(Math.abs(startAt(near) - x) >= 1, `${id}: ${startAt(near)}`)
  }
  for (const x of [-1000, 0, 480, 1000]) assert.ok(startAt(x) > 18 && startAt(x) < 462)
})

test('many balls at once are the same in both worlds, too, also when the frames come unevenly', () => {
  const table = new FlatTable()
  for (let frame = 0; frame < 1200; frame++) {
    if (frame % 6 === 0) table.drop((frame * 97.3) % 480)
    table.go([1 / 60, 1 / 144, 0.05, 1 / 240, 0.0101][frame % 5]!)
  }
  assert.ok(table.compared > 20_000, String(table.compared))
  assert.equal(table.differ, 0)
  assert.match(read(flatWords(table)), /^Two worlds play each ball, one in 3D and one in 2D\. [\d,]+ positions compared, 0 differ\.$/)
})

test('if the worlds were not the same, the page would say it', () => {
  const table = new FlatTable()
  assert.doesNotMatch(read(flatWords(table)), /\d differ/)
  table.drop(200)
  table.go(0.1)
  const [ball] = table.solid.balls
  table.solid.push(ball!.id, [0.0001, 0, 0])
  table.go(0.1)
  assert.ok(table.differ > 0)
  assert.match(read(flatWords(table)), new RegExp(` ${table.differ} differ\\.$`))
})

test('a ball that is only in one of the worlds counts as a difference', () => {
  for (const one of ['solid', 'flat'] as const) {
    const table = new FlatTable()
    table.drop(100)
    if (one === 'solid') table.solid.add({ at: [220, 615, 13.5] })
    else table.flat.add({ at: [220, 615] })
    table.go(0.2)
    assert.ok(table.differ > 0, one)
  }
})

test('a ball that is missing in one of the worlds is one difference, and the others still belong together', () => {
  for (const one of ['solid', 'flat'] as const) {
    const table = new FlatTable()
    for (const x of [100, 220, 350]) table.drop(x)
    table[one].remove(table[one].balls[0]!.id)
    table.go(1 / STEPS_PER_SECOND)
    assert.deepEqual([table.compared, table.differ], [3, 1], one)
  }
})

test('the code beside the table runs in both of its forms, and it is a part of the table', () => {
  const run = (text: string): World | World2D => new Function('createWorld', `${text}\nreturn world`)(createWorld) as World | World2D
  const solid = run(FLAT_CODE.replace(/[«»]/g, '')) as World
  const flat = run(FLAT_CODE.replace(/«[^»]*»/g, '')) as World2D
  assert.deepEqual([solid.is2D, flat.is2D], [false, true])
  for (const [world, all] of [[solid, solidSolids()], [flat, flatSolids()]] as const)
    for (const own of world.solids) assert.deepEqual({ ...own }, { ...all.find(({ id }) => id === own.id) })
  const table = new FlatTable()
  table.drop(60)
  const [start] = table.flat.balls
  assert.deepEqual([flat.balls[0]!.x, flat.balls[0]!.y], [start!.x, start!.y])
  for (let step = 0; step < STEPS_PER_SECOND; step++) {
    solid.step()
    flat.step()
    const [[a], [b]] = [solid.balls, flat.balls]
    assert.deepEqual([a!.x, a!.y], [b!.x, b!.y])
  }
})

/** The world that the switch, the code, and the picture show. All of them say the same. */
const seen = ({ part }: { readonly part: object }): '2D' | '3D' => {
  const { is2D } = part as FlatView
  assert.equal(byId('flat-2d').checked, is2D)
  assert.equal(byId('flat-3d').checked, !is2D)
  assert.equal(byId('flat').getAttribute('data-solid'), is2D ? null : '')
  // A reader for the screen does not hear what is struck out.
  for (const extra of byId('flat').children) assert.equal(extra.getAttribute('aria-hidden'), String(is2D))
  return is2D ? '2D' : '3D'
}
const choose = (id: string): void => {
  for (const one of ['flat-3d', 'flat-2d']) byId(one).checked = one === id
  fire(byId(id), 'change')
}

test('the table starts in 3D, sinks once, and stays 2D', () => {
  const { station } = pageWith((page) => {
    byId('flat').append(new Fake('s'))
    byId('flat-result').textContent = '699 positions compared, 0 differ.'
    return flatStation(page)
  })
  assert.equal(byId('flat-result').textContent, read(flatWords({ compared: 0, differ: 0 })), 'it does not go on with the number of another try')
  assert.equal(seen(station), '3D')
  station.next()
  wait(2000)
  assert.equal(seen(station), '3D')
  wait(1500)
  assert.equal(seen(station), '2D')
  for (let round = 0; round < 3; round++) {
    wait(9000)
    assert.ok(!station.part.isAwake, 'the round is over')
    station.next()
    assert.equal(seen(station), '2D')
  }
  assert.match(byId('flat-result').textContent, /positions compared, 0 differ\.$/)
})

test('what somebody has chosen stays, and the game goes on', () => {
  const { station } = pageWith(flatStation)
  station.next()
  wait(1000)
  const { table } = station.part as unknown as FlatView
  const before = table.compared
  choose('flat-2d')
  assert.equal(seen(station), '2D')
  wait(500)
  choose('flat-3d')
  wait(6000)
  assert.equal(seen(station), '3D')
  assert.ok(table.compared > before)
  assert.equal(table.differ, 0)
})

test('a press on 3D keeps it, also if it is 3D already', () => {
  const { station } = pageWith(flatStation)
  station.next()
  wait(1000)
  // The browser tells of a click, and of no change.
  fire(byId('flat-3d'), 'click')
  wait(4000)
  assert.equal(seen(station), '3D')
})

test('a stop while the table sinks leaves it flat, and not between the two', () => {
  const { station, page } = pageWith(flatStation)
  station.next()
  wait(1000)
  choose('flat-2d')
  wait(400)
  assert.notEqual(station.game().is2D, true, 'the lines are still those of the 3D world')
  page.isStill = true
  station.stop!()
  assert.equal(station.game().is2D, true)
  const { compared } = (station.part as unknown as FlatView).table
  assert.ok(byId('flat-result').textContent.includes(` ${compared.toLocaleString('en')} positions`), 'the number is the last one')
})

test('all balls share their shapes, so that they leave no memory behind', () => {
  const { station } = pageWith(flatStation)
  const shapes = new Set<unknown>()
  station.next()
  for (let i = 0; i < 40; i++) {
    wait(200)
    station.game().group.traverse((one) => one instanceof Mesh && one.geometry instanceof SphereGeometry && shapes.add(one.geometry))
  }
  assert.ok(shapes.size > 0 && shapes.size < 6, String(shapes.size))
})

test('while everything stands, the table lies flat, and only what somebody asks for moves', () => {
  const { station } = pageWith((page) => flatStation(Object.assign(page, { isStill: true })))
  assert.equal(seen(station), '2D')
  assert.ok(!station.part.isAwake)
  const { table } = station.part as unknown as FlatView
  fire(byId('flat-go'), 'click')
  assert.equal(table.flat.balls.length, 1)
  wait(4000)
  assert.equal(table.flat.balls.length, 0)
  assert.ok(!station.part.isAwake)
  choose('flat-3d')
  assert.equal(seen(station), '3D')
  assert.ok(!station.part.isAwake, 'it does not rise slowly')
})

test('a stop in the middle of the show brings no more balls', () => {
  const { station, page } = pageWith(flatStation)
  station.next()
  wait(1000)
  page.isStill = true
  station.stop!()
  wait(5000)
  assert.ok(!station.part.isAwake)
  assert.equal(seen(station), '3D', 'nothing sinks by itself any more')
})

test('a click on the table drops a ball from above that place', () => {
  const { station } = pageWith(flatStation)
  const { table } = station.part as unknown as FlatView
  fire(byId('flat-table'), 'click', { clientX: 200 })
  const { left, right } = FLAT_TABLE
  assert.equal(table.flat.balls[0]!.x, startAt(left + (right - left) / 4))
})

test('a reader for the screen hears the last number after the ball of a visitor, and nothing of the show', () => {
  const { station } = pageWith(flatStation)
  const result = byId('flat-result')
  const heard: string[] = []
  let text = ''
  Object.defineProperty(result, 'textContent', { get: () => text, set: (words: string) => { text = words; if (result.ariaLive === 'polite') heard.push(words) } })
  station.next()
  wait(9000)
  assert.ok(!station.part.isAwake)
  assert.equal(heard.length, 0)
  fire(byId('flat-go'), 'click')
  wait(4000)
  assert.equal(heard.length, 1)
  const { compared } = (station.part as unknown as FlatView).table
  assert.ok(heard[0]!.includes(`${compared.toLocaleString('en')} positions compared, 0 differ.`), heard[0])
})
