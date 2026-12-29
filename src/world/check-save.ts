// Refuses a save that is broken, before a world takes anything of it: each value has its type, and each number that names a place names a real one.
import { canUse } from '../base/math.ts'
import { sizeOf } from './balls.ts'
import { OLDEST, type Saved } from './saved.ts'
import type { Ball } from '../solver/world.ts'
import { ballIn, checkGame, isLevel, noSave } from '../solver/save.ts'
import { FARTHEST, MOST_LAYERS } from './check.ts'
import { heightOf, layerAt } from './solid-2d.ts'

/** One value of the type that is meant. A list with one of them is a list of any length, and one with more has exactly these. */
type Form = string | number | boolean | readonly Form[] | { readonly [name: string]: Form }

const M = 0.001
const LIST: Form = [0]
/** The names of balls may be null, and the solver knows its own part, so these two only have to be there. */
const FORM: Readonly<Record<keyof Saved, Form>> = {
  solids: { solids: [['', 0, '', 0, 0, LIST, 0]], freeParts: LIST, freeMovers: LIST },
  engine: {},
  balls: { names: [], nextId: 0 },
  off: [''],
  sensors: [['', LIST]],
  goals: [['', 0]],
  places: [['', { at: [0, 0], angle: 0 }]],
  presses: [{ id: '', on: true, after: 0 }],
  waits: [['', 0]],
  pushed: [{ id: '', place: 0, pulls: [[0, 0]] }],
}
const NAMES: Form = [{ id: 0, tag: '', held: true, ignores: [''] }]

/** No game gives so many balls a number. From about twice as many on, two would get the same one. */
const MOST_NAMES = 4e15

/** Far more solids than any table has. A larger number would only ask for memory. */
const MOST_SOLIDS = 1e6

/** The name of the first value that is not as its form says. */
function misfit(value: unknown, form: Form, name: string): string | undefined {
  if (typeof form !== 'object')
    return typeof value !== typeof form || (typeof value === 'number' && !canUse(value)) ? name : undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value) !== Array.isArray(form)) return name
  const forms = Object.values(form) as Form[]
  if (!Array.isArray(form))
    return first(Object.keys(form), (key, i) => misfit((value as Record<string, unknown>)[key], forms[i]!, `${name}.${key}`))
  const list = value as unknown[]
  if (forms.length > 1 && list.length !== forms.length) return name
  return forms.length > 0 ? first(list, (one, i) => misfit(one, forms[forms.length > 1 ? i : 0]!, `${name}[${i}]`)) : undefined
}

function first<T>(list: readonly T[], look: (one: T, i: number) => string | undefined): string | undefined {
  for (let i = 0; i < list.length; i++) {
    const found = look(list[i]!, i)
    if (found) return found
  }
  return undefined
}

const areDifferent = (list: readonly unknown[]): boolean => new Set(list).size === list.length
const isPlace = (value: number, length: number): boolean =>
  Number.isInteger(value) && value >= 0 && value < length && !Object.is(value, -0)
/** Each number from 0 on exactly once. */
const isEach = (places: readonly number[], length = places.length): boolean =>
  places.length === length && areDifferent(places) && places.every((place) => isPlace(place, length))

/** The solver divides by the size and the mass of a ball, and it keeps what comes out. */
function hasSize({ radius, mass, inverseMass, inverseInertia }: Ball): boolean {
  const right = sizeOf(radius, mass)
  return radius > 0 && mass > 0 && inverseMass === right.inverseMass && inverseInertia === right.inverseInertia
}

/** After `checkSaved`, for a 2D world: each ball and each pushed solid is on a layer, and nothing moves or turns it out of its plane. */
export function checkLayers({ engine }: Saved): void {
  const isOnLayer = (z: number): boolean => {
    const layer = layerAt(z / M)
    return Math.abs(layer) <= MOST_LAYERS && heightOf(layer) * M === z
  }
  const isGood = ({ z, radius }: Ball): boolean => isOnLayer(z) && radius / M <= FARTHEST
  if (!isLevel(engine) || !engine.balls.every((row) => isGood(ballIn(row))))
    noSave('one of its balls is on no layer, or leaves its own one')
}

/** Whether the solids are those of the world is another question, see `Solids.changed`. */
export function checkSaved(saved: Saved): void {
  const broken = misfit(saved, FORM, 'data') ?? misfit(saved.balls.names.filter((one) => one !== null), NAMES, 'data.balls.names') // prettier-ignore
  if (broken) noSave(`"${broken}" is missing or broken`)
  checkGame(saved.engine)
  const fits = (what: string, isRight: boolean): void => {
    if (!isRight) noSave(`its ${what} do not fit together`)
  }

  const { engine, pushed, balls, goals, places, presses, waits } = saved
  const { solids, freeParts, freeMovers } = saved.solids
  const motions = new Map(solids.map(([id, , motion]) => [id, motion]))
  const parts = solids.flatMap(([, , , , , partIds]) => partIds)
  const movers = solids.filter(([, , motion]) => !['', 'sensor', 'pushed'].includes(motion))
  fits(
    'solids',
    motions.size === solids.length &&
      isEach([...parts, ...freeParts]) &&
      isEach([...movers.map(([, , , , mover]) => mover), ...freeMovers], engine.movers.length) &&
      solids.every((row) => movers.includes(row) || row[4] === -1) &&
      areDifferent(solids.map(([, , , number]) => number)) &&
      solids.every(([, , , number, , , way]) => isPlace(number, MOST_SOLIDS) && Math.abs(way) === 1),
  )
  const all = (list: readonly (readonly [string, ...unknown[]])[], ...allowed: string[]): boolean =>
    list.every(([id]) => allowed.includes(motions.get(id) ?? 'none'))
  fits(
    'motions',
    all(goals, 'turn', 'slide') &&
      all([...places, ...waits], 'carried') &&
      all(presses.map(({ id }) => [id]), 'hinge') &&
      // Near 1, to take 1 away is exact. So no save that the engine made is refused.
      presses.every(({ after }) => after >= OLDEST - 1) &&
      [...saved.off, ...saved.sensors.map(([id]) => id)].every((id) => motions.has(id)),
  ) // prettier-ignore

  const { names, nextId } = balls
  const known = names.filter((one) => one !== null)
  const shapes = pushed.map(({ place }) => place)
  fits(
    'balls',
    names.length <= engine.balls.length &&
      areDifferent(known.map(({ id }) => id)) &&
      isPlace(nextId, MOST_NAMES) &&
      known.every(({ id }) => isPlace(id, nextId)) &&
      pushed.length === solids.filter(([, , motion]) => motion === 'pushed').length &&
      areDifferent(pushed.map(({ id }) => id)) &&
      all(pushed.map(({ id }) => [id]), 'pushed') &&
      areDifferent(shapes) &&
      shapes.every((place) => isPlace(place, engine.balls.length) && !names[place]) &&
      engine.balls.every((row, place) => {
        const ball = ballIn(row)
        const { active, parked } = ball
        const name = names[place]
        return name
          ? parked === name.held && active !== parked && hasSize(ball)
          : !parked && (!active || shapes.includes(place))
      }),
  ) // prettier-ignore

  const partAt = (place: number): boolean => place === -1 || isPlace(place, parts.length + freeParts.length)
  const carried = new Set(movers.flatMap(([, , , , , partIds]) => partIds))
  fits(
    'contacts',
    (engine.hops ?? []).flat().every(([part]) => part !== -1 && partAt(part as number)) &&
      engine.contacts.every(([ball, part, other]) => {
      const isBall = (place: unknown): boolean => isPlace(place as number, engine.balls.length)
      return isBall(ball) && (other === -1 ? part !== -1 && partAt(part as number) : part === -1 && isBall(other))
    }) &&
      engine.balls.map(ballIn).every(
        ({ lastPart, carrierPart, squeezedBy }) =>
          partAt(lastPart) &&
          (carrierPart === -1 || carried.has(carrierPart)) &&
          (squeezedBy === -1 || isPlace(squeezedBy, engine.movers.length)),
      ),
  ) // prettier-ignore
}
