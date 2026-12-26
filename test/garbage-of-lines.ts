// Counts the bytes that `debugLines` leaves in a picture. garbage.test.ts runs it in a process of its own.
import { steer, table90 } from './debug-table.ts'
import { garbageOf } from './garbage.ts'
import { dice, R } from './support.ts'
import { debugLines } from '../src/debug.ts'
import { createWorld, STEPS_PER_SECOND, type World, type World2D, type XYZ } from '../src/index.ts'
import { Play } from '../src/play.ts'

/** 60 balls in a small box. They lie on the floor in rows and touch each other. */
function pile(): World {
  const corners = [[-200, -200], [200, -200], [200, 200], [-200, 200]] as const // prettier-ignore
  const world = createWorld({ gravity: [0, -3, -9.3] })
  const more = { bounce: 0.2, grip: 0.4 }
  world.put({ id: 'floor', shapes: [{ is: 'floor', outline: corners, z: 0 }], ...more })
  world.put({ id: 'sides', shapes: [{ is: 'wall', path: [...corners, corners[0]], thick: 10, top: 60 }], ...more })
  for (let i = 0; i < 60; i++) world.add({ at: [-170 + (i % 11) * 29, -170 + Math.floor(i / 11) * 29, R] })
  return world
}

/**
 * After so many pictures, all balls of the table start somewhere else. How much a picture leaves depends on what the balls touch, and in one game that is
 * chance: three times as many contacts with the boat are 25% more bytes. Not with a new table each time: then V8 forgets the functions that it has built.
 */
const GAME = 100
function throwAll(world: World, d: ReturnType<typeof dice>): void {
  for (const { id } of world.balls) {
    const [at, velocity] = [
      [d.between(-230, 230), d.between(150, 740), R],
      [d.between(-1, 1), d.between(-1, 1), 0],
    ]
    const [to, by] = (world.is2D ? [at.slice(0, 2), velocity.slice(0, 2)] : [at, velocity]) as unknown as [XYZ, XYZ]
    if (world.isFree(to, R, id)) world.place(id, { at: to, velocity: by })
  }
}

/** Draws a game in pictures of four steps. The function tells how many contacts so many pictures show. */
function drawing(world: World | World2D, asks: 'play' | 'world'): (pictures: number) => number {
  const drawn = new Play(world as World)
  const d = dice(1)
  const isTable = world.solids.length > 2
  let k = 0
  return (pictures) => {
    let contacts = 0
    for (let i = 0; i < pictures; i++) {
      if (isTable && i % GAME === 0) throwAll(world as World, d)
      drawn.go(4.001 / STEPS_PER_SECOND, (step) => {
        if (isTable) steer(world, k++)
        step()
      })
      const lines = debugLines(asks === 'play' ? drawn : world)
      for (let one = 0; one < lines.length; one++) if (lines[one]!.kind === 'contact') contacts++
    }
    return contacts
  }
}

// They stay until the end, as the table of a page does. V8 forgets a function that it has built for a table that is gone.
const scenes = [
  ['a `Play`', drawing(table90(false), 'play'), 2000],
  ['a world', drawing(table90(false), 'world'), 2000],
  ['a 2D `Play`', drawing(table90(true), 'play'), 2000],
  ['a 2D world', drawing(table90(true), 'world'), 2000],
  ['60 balls that touch', drawing(pile(), 'play'), 250],
] as const
for (let i = 0; i < 4; i++) for (const [, draw, pictures] of scenes) draw(pictures)
const counted: [name: string, bytes: number, contacts: number][] = []
for (const [name, draw, pictures] of scenes) {
  let contacts = 0
  const bytesOf = await garbageOf(() => (contacts = draw(pictures)))
  // Also what the engine leaves when `debugLines` asks it.
  counted.push([name, bytesOf(({ url }) => url.endsWith('/src/debug.ts'), true) / pictures, contacts / pictures])
}
console.log(JSON.stringify(counted))
