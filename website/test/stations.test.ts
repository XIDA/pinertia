// What the stations of the homepage say is true: they are played here without a picture.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, STEPS_PER_SECOND } from 'pinertia'
import { Play } from 'pinertia/play'
import { gapTo, Watch } from 'pinertia/testing'
import { Holds } from '../src/table/holds.ts'
import { atNextPicture, isOnTarget, isOver, LENGTHS, NORMAL, PRESSES, SHOT_TABLE, ShotTable, shotWords, SHOW, TARGET } from '../src/table/shot.ts'
import { LENGTH, Tape } from '../src/table/tape.ts'
import { firstSpeed, fly, ManyShots, manyWords, RADIUS, slowerIn, SPEEDS, START, THICK, wallAt } from '../src/table/thin.ts'
import { chanceOf } from './play-hero.ts'

test('one millisecond moves the shot, and more time moves it more', () => {
  const table = new ShotTable()
  const at = (ms: number): number => table.shot(ms / 1000).arrives!
  for (let ms = 1004; ms < 1058; ms++) assert.ok(at(ms + 1) - at(ms) > 1, `from ${ms} ms on, it moves by ${at(ms + 1) - at(ms)} mm`)
  const open = Array.from({ length: 2001 }, (_, i) => PRESSES.first + i / 10000).filter((press) => isOnTarget(table.shot(press)))
  console.log(`the target is open for ${(open.length / 10).toFixed(1)} ms, from ${open[0]} to ${open.at(-1)}`)
  assert.ok(open.length > 40 && open.length < 120, 'the target is hard to hit, but it can be hit')
  assert.ok(isOnTarget(table.shot(PRESSES.normal)), 'the first shot hits it')
})

test('a shot is the same whether it starts at the save or at the beginning', () => {
  const [one, other] = [new ShotTable(), new ShotTable()]
  other.reset()
  other.world.power('flipper', true, 1.0361)
  let arrives: number | undefined
  for (let step = 0; step < 2 * STEPS_PER_SECOND; step++) {
    other.world.step()
    arrives ??= other.world.hits.find(({ solid }) => solid === 'back')?.place[0]
  }
  const off = Math.abs(one.shot(1.0361).arrives! - arrives!)
  assert.ok(off < 0.01, `it arrives ${off} mm beside it`)
})

test('the next picture of a screen is never before the press', () => {
  assert.equal(atNextPicture(1), 1)
  for (const press of [0.9001, 1.0361, 1.0999]) {
    const next = atNextPicture(press)
    assert.ok(next >= press && next - press < 1 / 60)
  }
})

test('no ball goes through the thin wall, at any speed that the slider offers', () => {
  for (let speed = SPEEDS.least; speed <= SPEEDS.most; speed++) {
    const { way, hit } = fly(speed, -400, 200)
    assert.ok(way.every(({ x }) => x <= 200 - RADIUS - THICK / 2 + 0.001), `${speed} m/s`)
    assert.ok(hit.time >= (hit.step - 1) / STEPS_PER_SECOND && hit.time <= hit.step / STEPS_PER_SECOND)
    assert.ok(Math.abs(hit.speed - speed) < 0.001)
  }
})

test('in a window of any width, the first ball shows why a look only at the end of each step is not enough', () => {
  for (let width = 280; width < 3600; width += 10) {
    const speed = firstSpeed(width)
    const { isSeen, hit } = fly(speed, START, wallAt(width))
    assert.ok(!isSeen && hit.step > 1 && speed < 80, `${width} mm: ${speed} m/s, step ${hit.step}`)
  }
})

test('a flight ends where the ball comes back to its start', () => {
  for (const speed of [5, 60, 113, 300]) {
    const { way, hit } = fly(speed, START, wallAt(330))
    const { time, x } = way.at(-1)!
    const back = (wallAt(330) - RADIUS - THICK / 2 - START) / (speed * 0.8 * 1000)
    assert.equal(x, START)
    assert.ok(Math.abs(time - (hit.time + back)) < 1e-5, `${speed} m/s: ${time} s`)
  }
})

test('many shots at the thin wall: each hits it, none goes through, and all of it is in the picture', () => {
  for (const most of [120, 600]) {
    const many = new ManyShots(most, chanceOf(11))
    const shots = Array.from({ length: 2000 }, () => many.shoot())
    for (const { from, to, isThrough } of shots) {
      assert.ok(to && !isThrough, `from ${from}`)
      assert.ok(Math.abs(to[0] + RADIUS + THICK / 2) < 0.001, `it is at the wall: ${to}`)
      for (const [x, y] of [from, to]) assert.ok(x >= -most && x < 0 && Math.abs(y) < 60, `${x}, ${y}`)
    }
    assert.match(manyWords(shots, 0.5), /^2,000 shots, one after the other\. 2,000 hits\. 0 balls through\. That was \d+ seconds of game, and your device needed 0\.50 seconds for it\.$/)
  }
  // It counts what happened, and not what should happen.
  assert.match(manyWords([{ from: [-9, 0], to: undefined, isThrough: true, steps: 240 }]), /^1 shots.* 0 hits\. 1 balls through\.$/)
})

test('a faster ball is always shown faster, and the slowest one needs a few seconds', () => {
  for (let width = 280; width < 3600; width += 40) {
    const shown = (speed: number): number => fly(speed, START, wallAt(width)).hit.time * slowerIn(width)
    assert.ok(shown(SPEEDS.least) > 2 && shown(SPEEDS.least) < 5, `${width} mm: ${shown(SPEEDS.least)} s`)
    assert.ok(shown(SPEEDS.most) < shown(60) / 4)
  }
})

test('the flippers of the slider: a longer one always shoots farther to the left, and the ball leaves the table', () => {
  let last = Infinity
  for (let length = LENGTHS.least; length <= LENGTHS.most; length++) {
    const { arrives, later } = new ShotTable({ ...NORMAL, length }).shot(PRESSES.normal)
    assert.ok(arrives !== null && arrives < last, `${length} mm: ${arrives} after ${last}`)
    assert.ok(later.at(-1)![1] < SHOT_TABLE.low, `${length} mm: it ends at ${later.at(-1)}`)
    last = arrives
  }
})

test('the show of the first station misses, and 1 ms later it hits', () => {
  const table = new ShotTable()
  assert.deepEqual(SHOW.map((press) => isOnTarget(table.shot(press))), [false, true])
  assert.ok(Math.abs(SHOW[1] - SHOW[0] - 0.001) < 1e-9)
})

test('the game on the tape plays, goes over the ramp, and is the same again in every bit', () => {
  const tape = new Tape()
  tape.play()
  assert.equal(tape.end, LENGTH)
  const highest = Math.max(...Array.from({ length: LENGTH }, (_, i) => i).filter((i) => i % 20 === 0).map((i) => { tape.seek(i); return tape.world.balls[0]!.z }))
  assert.ok(highest > 60, `the ball was ${highest.toFixed(0)} mm high`)
  for (const from of [0, 7, 333, 1201]) {
    tape.seek(from)
    const [again, same] = [tape.again, tape.same]
    while (tape.now < LENGTH) tape.step()
    assert.equal(tape.again - again, LENGTH - from)
    assert.equal(tape.same - same, LENGTH - from)
  }
})

test('the game on the tape is worth a look: it meets all bumpers and both flippers, and goes on until the end', () => {
  const tape = new Tape()
  tape.play()
  tape.seek(0)
  const met: { step: number; solid: string }[] = []
  while (tape.now < LENGTH) {
    tape.step(() => {
      tape.world.step()
      for (const { solid } of tape.world.hits) met.push({ step: tape.now, solid })
    })
  }
  const names = new Set(met.map(({ solid }) => solid))
  for (const name of ['bumper 1', 'bumper 2', 'bumper 3', 'left', 'right']) assert.ok(names.has(name), `it never meets ${name}: change LAUNCH in src/table/tape.ts`)
  assert.ok(met.some(({ step, solid }) => step > LENGTH - 2 * STEPS_PER_SECOND && solid.startsWith('bumper')), 'nothing happens at the end: change LAUNCH in src/table/tape.ts')
})

test('the ball on the tape is turned as the engine would draw it, also after a way back', () => {
  const tape = new Tape()
  const play = new Play(tape.world)
  const turned: string[] = []
  for (let step = 0; step < 400; step++) {
    // After whole steps, the engine draws the moment just before the last one.
    const before = tape.turned
    play.go(1 / STEPS_PER_SECOND, (advance) => tape.step(advance))
    turned[tape.now] = String(tape.turned)
    const engine = play.ball(tape.world.balls[0]!.id)!.turned
    const isSame = Math.abs(engine.reduce((sum, one, i) => sum + one * before[i]!, 0))
    assert.ok(isSame > 1 - 1e-9, `step ${tape.now}: ${engine} and ${before}`)
  }
  for (const step of [399, 50, 200]) {
    tape.seek(step)
    assert.equal(String(tape.turned), turned[step])
  }
})

test('another press changes the game from there on, and the new one is known, too', () => {
  const tape = new Tape()
  tape.play()
  const before = JSON.stringify(tape.way(0, LENGTH))
  tape.seek(500)
  tape.press('left', true, 0.001)
  assert.equal(tape.end, 500)
  while (tape.now < LENGTH) tape.step()
  assert.notEqual(JSON.stringify(tape.way(0, LENGTH)), before)
  tape.seek(450)
  const { again, same } = tape
  while (tape.now < LENGTH) tape.step()
  assert.equal(tape.same - same, tape.again - again)
})

test('what the page says of a shot is what the ball does', () => {
  const table = new ShotTable()
  const gapOf = gapTo(table.world.solids.find(({ id }) => id === 'flipper')!)
  for (let ms = 700; ms <= 1300; ms += 1.7) {
    const press = ms / 1000
    const { arrives, isMet } = table.shot(press)
    const seen = new ShotTable()
    seen.reset()
    seen.world.power('flipper', true, press)
    let [really, met]: [number | null, boolean] = [null, false]
    // Longer than any shot is shown.
    for (let step = 1; step < 4 * STEPS_PER_SECOND && really === null; step++) {
      seen.world.step()
      const { x, y, z, radius } = seen.world.balls[0]!
      if (step / STEPS_PER_SECOND >= press) met ||= seen.world.hits.some(({ solid }) => solid === 'flipper') || gapOf([x, y, z], seen.world.moved('flipper')) - radius < 0.001
      really = seen.world.hits.find(({ solid }) => solid === 'back')?.place[0] ?? null
      if (isOver(seen.world.balls[0]!.y, step / STEPS_PER_SECOND, press)) break
    }
    assert.equal(arrives === null, really === null, `${ms} ms`)
    assert.equal(isMet, met, `${ms} ms`)
  }
  const wordsAt = (press: number): string => shotWords(table.shot(press), table.shot(press + 0.001), table.shot(atNextPicture(press)))
  assert.match(wordsAt(1.036), /would arrive/)
  assert.match(wordsAt(1.085), /would not reach the back wall at all/)
  for (const press of [1.09, 1.1, 1.12]) assert.match(wordsAt(press), /is late: .* does not reach/)
  assert.match(wordsAt(1.3), /too late/)
  assert.match(wordsAt(0.9821), /less than 0\.1 mm farther to the/)
  for (const press of [0.3, 0.7, 0.87]) assert.match(wordsAt(press), /too early/)
})

test('a button that was held when somebody went back goes up at the end of the old game', () => {
  const tape = new Tape()
  tape.press('left', true)
  for (let step = 0; step < 100; step++) tape.step()
  assert.ok(tape.world.moved('left') > 20)
  tape.letGo()
  tape.seek(0)
  while (tape.now < 100) tape.step()
  assert.ok(tape.world.moved('left') > 20, 'the old game is the same')
  assert.equal(tape.same, 100)
  while (tape.now < 160) tape.step()
  assert.ok(tape.world.moved('left') < -20, 'nobody holds it now')
})

test('a button goes up again also when somebody goes back before the press has happened', () => {
  for (const isOther of [false, true]) {
    const tape = new Tape()
    for (let step = 0; step < 100; step++) tape.step()
    tape.press('left', true, 0.02)
    for (let step = 0; step < 2; step++) tape.step()
    if (isOther) {
      tape.seek(101)
      tape.press('right', true)
    }
    tape.letGo()
    tape.seek(60)
    while (tape.now < 200) tape.step()
    assert.ok(tape.world.moved('left') < -20, 'nobody holds it')
  }
})

test('a press that was none leaves the old game as it was', () => {
  const tape = new Tape()
  tape.play()
  const before = JSON.stringify(tape.way(0, LENGTH))
  tape.seek(700)
  const known = tape.known()
  tape.press('right', true)
  for (let step = 0; step < 40; step++) tape.step()
  assert.equal(tape.end, 740)
  tape.return(known)
  assert.deepEqual([tape.now, tape.end], [700, LENGTH])
  assert.equal(JSON.stringify(tape.way(0, LENGTH)), before)
  const { again, same } = tape
  while (tape.now < LENGTH) tape.step()
  assert.equal(tape.same - same, tape.again - again)
})

test('a flipper stays up until the last one lets go', () => {
  const holds = new Holds()
  assert.equal(holds.set('left', true, 'key'), true)
  assert.equal(holds.set('left', true, 1), false)
  assert.equal(holds.set('left', false, 1), false)
  assert.equal(holds.set('left', false, 'key'), true)
  assert.equal(holds.set('left', false, 'key'), false, 'nobody holds it')
  assert.ok(holds.isFree)
  holds.set('right', true, 2)
  holds.clear()
  assert.equal(holds.set('right', false, 2), false, 'it is forgotten')
})

test('the judge finds no fault on the tables of the stations', () => {
  const tape = new Tape()
  const watch = new Watch(tape.world)
  let step = 0
  const { world } = tape
  for (; step < 6 * STEPS_PER_SECOND; step++) {
    if (step % 90 === 0) for (const side of ['left', 'right'] as const) world.power(side, step % 180 === 0)
    assert.equal(watch.step(), undefined, `step ${step}`)
    if (world.balls[0]!.y < 20) break
  }
  assert.ok(step > 200)
  const shots = new ShotTable()
  const other = createWorld()
  other.gravity = shots.world.gravity
  for (const solid of shots.world.solids) other.put(solid)
  other.add({ at: [-215, 243, 13.5] })
  other.power('flipper', true, TARGET.x > 0 ? 1.03 : 1)
  const judge = new Watch(other)
  for (let i = 0; i < 1.4 * STEPS_PER_SECOND; i++) assert.equal(judge.step(), undefined)
})
