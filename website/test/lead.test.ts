// Which table plays, and when its next round comes: a page of tables that are 600 pixels high and 1,000 apart, with a clock of its own.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Lead, type Leader } from '../src/table/lead.ts'

class Table implements Leader {
  rounds = 0
  stops = 0
  left = 0
  readonly part: { isAwake: boolean; isOver: boolean; stays?: number } = { isAwake: false, isOver: false }
  readonly long: number
  constructor(long = 2000) {
    this.long = long
  }
  next(): void {
    this.rounds++
    this.start()
  }
  stop(): void {
    this.stops++
  }
  start(): void {
    this.left = this.long
    this.part.isAwake = true
  }
}

/** The window shows 800 pixels, and the middle of the first table is the middle of the window. A frame comes every 20 ms while something moves. */
function page(tables: Table[], isPaused = false, high = 600) {
  let now = 0
  let calls: { at: number; act: () => void }[] = []
  const sight = {
    now: () => now,
    scrolled: 0,
    height: 800,
    isBusy: false,
    see: (one: Table, isWhole: boolean) => {
      const more = isWhole ? 150 : 0
      const top = 400 - high / 2 + tables.indexOf(one) * 1000 - sight.scrolled
      return { from: Math.max(0, top - more), to: Math.min(800, top + high + more), high }
    },
    later: (act: () => void, ms: number) => calls.push({ at: now + ms, act }),
  }
  const lead = new Lead<Table>(sight, isPaused)
  for (const table of tables) lead.add(table)
  const wait = (ms: number): void => {
    for (const end = now + ms; now < end; now += 20) {
      const due = calls.filter(({ at }) => at <= now)
      calls = calls.filter(({ at }) => at > now)
      for (const { act } of due) act()
      lead.look()
      for (const table of tables) if (table.part.isAwake && lead.runs(table) && (table.left -= 20) <= 0) table.part.isAwake = false
    }
  }
  return { lead, sight, wait, scroll: (to: number) => { sight.scrolled = to; lead.hear() } }
}

test('the table in the middle plays round after round, with a rest between them, and no other one moves', () => {
  const [a, b] = [new Table(), new Table()]
  const { wait } = page([a, b])
  wait(300)
  assert.equal(a.rounds, 0, 'somebody may only scroll past')
  wait(200)
  assert.equal(a.rounds, 1)
  wait(3000)
  assert.equal(a.rounds, 1, 'a result stays')
  wait(1000)
  assert.deepEqual([a.rounds, b.rounds], [2, 0])
})

test('a ball that only rolls to and fro does not hold up the next round, and it is not stopped before that', () => {
  const table = new Table(60_000)
  const { wait } = page([table])
  wait(3000)
  assert.equal(table.rounds, 1)
  table.part.isOver = true
  wait(1400)
  assert.deepEqual([table.rounds, table.part.isAwake], [1, true])
  wait(200)
  assert.equal(table.rounds, 2)
})

test('a table that leaves the middle stands still, and goes on when it comes back', () => {
  const [a, b] = [new Table(5000), new Table()]
  const { wait, scroll } = page([a, b])
  wait(1000)
  const { left } = a
  scroll(1000)
  wait(1000)
  assert.equal(a.left, left)
  assert.equal(b.rounds, 1)
  scroll(0)
  wait(1000)
  assert.ok(a.left < left)
  assert.equal(a.rounds, 1)
})

test('between two tables, the last one goes on, and nothing plays when no table is there', () => {
  const [a, b] = [new Table(), new Table()]
  const { wait, scroll, lead } = page([a, b])
  scroll(500)
  wait(500)
  assert.equal(lead.now, undefined)
  scroll(0)
  wait(20)
  scroll(500)
  assert.equal(lead.now, a)
  scroll(780)
  assert.equal(lead.now, b)
})

test('the table that somebody touches comes first, until they scroll on', () => {
  const [a, b] = [new Table(), new Table()]
  const { wait, scroll, lead } = page([a, b])
  // The controls of the second table are on the screen already, and the first one is still nearer to the middle.
  scroll(420)
  wait(2500)
  lead.ask(b)
  b.start()
  wait(500)
  assert.ok(lead.runs(b) && !lead.runs(a))
  assert.ok(b.left < 2000)
  scroll(100)
  wait(20)
  assert.ok(lead.runs(a))
})

test('after a pause nothing moves, a table that somebody touches plays only that, and the pause stays', () => {
  const [a, b] = [new Table(), new Table()]
  const { wait, lead } = page([a, b])
  wait(1000)
  lead.toggle()
  assert.ok(!lead.isRunning)
  const { left } = a
  wait(5000)
  assert.equal(a.left, left)
  lead.ask(a)
  a.start()
  assert.ok(lead.isRunning, 'the button can stop it')
  wait(10_000)
  assert.deepEqual([a.part.isAwake, a.rounds, lead.isPaused, lead.isRunning], [false, 1, true, false])
  lead.toggle()
  wait(100)
  assert.equal(a.rounds, 2)
})

test('the button stops a table that somebody has started during a pause', () => {
  const a = new Table()
  const { wait, lead } = page([a], true)
  wait(5000)
  assert.equal(a.rounds, 0)
  lead.ask(a)
  a.start()
  wait(100)
  lead.toggle()
  const { left } = a
  wait(5000)
  assert.deepEqual([a.left, lead.isPaused], [left, true])
})

test('nobody is there: it stops, and goes on with the next sign', () => {
  const a = new Table()
  const { wait, lead } = page([a])
  wait(70_000)
  const { rounds } = a
  wait(60_000)
  assert.equal(a.rounds, rounds)
  assert.ok(rounds > 10)
  lead.hear()
  wait(100)
  assert.equal(a.rounds, rounds + 1)
})

test('a value that somebody changes again and again starts no round before they rest', () => {
  const a = new Table()
  const { wait, lead } = page([a])
  for (let i = 0; i < 20; i++) {
    lead.ask(a)
    wait(400)
  }
  assert.equal(a.rounds, 0)
  wait(1400)
  assert.equal(a.rounds, 1)
})

test('a finger that rests on a slider starts no round either', () => {
  const a = new Table()
  const { wait, lead, sight } = page([a])
  lead.ask(a)
  sight.isBusy = true
  wait(10_000)
  assert.equal(a.rounds, 0)
  sight.isBusy = false
  wait(1400)
  assert.equal(a.rounds, 0, 'it rests from the moment when the finger goes up')
  wait(1700)
  assert.equal(a.rounds, 1)
})

test('a table that comes to the middle does not wait for the rest of another one', () => {
  const [a, b] = [new Table(1000), new Table()]
  let now = 0
  const calls: { at: number; act: () => void }[] = []
  const sight = { now: () => now, scrolled: 0, height: 800, isBusy: false, see: (one: Table) => ((one === a) === (sight.scrolled === 0) ? { from: 100, to: 700, high: 600 } : { from: 0, to: 0, high: 600 }), later: (act: () => void, ms: number) => calls.push({ at: now + ms, act }) }
  const lead = new Lead<Table>(sight, false)
  lead.add(a)
  lead.add(b)
  // No frame comes on its own here, because nothing moves: only the timers.
  const until = (end: number): void => {
    for (; now < end; now += 10) for (const one of calls.filter(({ at }) => at === now)) one.act()
  }
  lead.look()
  until(500)
  assert.equal(a.rounds, 1)
  a.part.isAwake = false
  lead.look()
  sight.scrolled = 1000
  lead.look()
  until(1000)
  assert.equal(b.rounds, 1)
})

test('the button lets the table go on at once, also if its round had to stop', () => {
  const a = new Table()
  const { wait, lead } = page([a])
  wait(1000)
  lead.toggle()
  a.part.isAwake = false
  wait(3000)
  lead.toggle()
  assert.equal(a.rounds, 2)
})

test('a wish for less motion stops everything, also a table that somebody has asked', () => {
  const a = new Table()
  const { wait, lead } = page([a], true)
  lead.ask(a)
  a.start()
  wait(100)
  lead.calm(true)
  assert.deepEqual([lead.isPaused, lead.runs(a)], [true, false])
  lead.calm(false)
  assert.ok(lead.runs(a))
})

test('a table that is higher than the window plays, too', () => {
  const a = new Table()
  const { wait } = page([a], false, 1500)
  wait(500)
  assert.equal(a.rounds, 1)
})

test('a table may ask for a longer rest', () => {
  const a = new Table()
  const { wait } = page([a])
  wait(500)
  a.part.stays = 6000
  wait(2000 + 5800)
  assert.equal(a.rounds, 1)
  wait(400)
  assert.equal(a.rounds, 2)
})

test('a pause of the visitor stays when the wish for less motion comes and goes', () => {
  const { lead } = page([new Table()])
  lead.calm(true)
  assert.ok(lead.isPaused)
  lead.calm(false)
  assert.ok(!lead.isPaused)
  lead.toggle()
  for (const isCalm of [true, false]) lead.calm(isCalm)
  assert.ok(lead.isPaused)
  lead.toggle()
  assert.ok(!lead.isPaused)
})

test('a pause stops every table, and also the one that somebody has played since then and left', () => {
  const [a, b] = [new Table(), new Table()]
  const { lead, wait, scroll } = page([a, b])
  wait(500)
  lead.toggle()
  assert.deepEqual([a.stops, b.stops], [1, 1])
  lead.ask(a)
  a.start()
  wait(100)
  scroll(300)
  wait(100)
  assert.deepEqual([a.stops, b.stops], [2, 1], 'its button must not say that it plays')
})

test('a pause from before the way to another page counts as one of the visitor', () => {
  const { sight } = page([new Table()])
  const lead = new Lead<Table>(sight, false, true)
  assert.ok(lead.isPaused)
  for (const isCalm of [true, false]) lead.calm(isCalm)
  assert.ok(lead.isPaused)
})
