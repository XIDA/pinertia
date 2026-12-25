// Brings the homepage to life: one canvas, one clock, and the tables that stand on the page. A table is built when the visitor comes near it.
import { Clock } from './clock.ts'
import { codeStation } from './code-station.ts'
import { firstScreen } from './first-screen.ts'
import type { Side } from './hero.ts'
import { loopStation } from './loop-station.ts'
import { LoopTable } from './loop.ts'
import { find, isCalm, type Page, type Station } from './page.ts'
import { shotStation } from './shot-station.ts'
import { Stage, type Place } from './stage.ts'
import { Tape } from './tape.ts'
import { tapeStation } from './tape-station.ts'
import { wallStation } from './wall-station.ts'

const root = document.documentElement

function start(): void {
  // The page may have given up already.
  root.dataset['stage'] = 'wait'
  const stage = new Stage(find<HTMLCanvasElement>('stage'))
  const clock = new Clock(stage)
  const page: Page = { stage, clock }
  const stations: Station[] = []

  // Where each table stands in the page. Measured only when the page changes, and not for each picture.
  const measures: (() => void)[] = []
  const stand = (station: Station, area?: Element): void => {
    const { part } = station
    let place: Place
    const measure = (): void => {
      const { x, y, pixels } = station.corner(part.element.getBoundingClientRect())
      place = { x: x + scrollX, y: y + scrollY, pixels }
    }
    measures.push(measure)
    measure()
    stations.push(station)
    stage.add({ group: part.group, place: () => place })
    clock.add(part, area)
  }
  const first = firstScreen(page)
  stand(first)
  root.dataset['stage'] = 'on'

  /* The other tables */
  const builders: Readonly<Record<string, (ready: (station: Station) => void) => void>> = {
    shot: (ready) => ready(shotStation(page)),
    wall: (ready) => ready(wallStation(page)),
    // Its first game takes a moment, so it is played in pieces.
    tape: (ready) => {
      const tape = new Tape()
      clock.work((isLate) => {
        if (!tape.play(isLate)) return false
        ready(tapeStation(page, tape))
        return true
      })
    },
    // The table in one piece, and its first ball in another one.
    loop: (ready) => {
      let table: LoopTable | undefined
      clock.work(() => {
        if (!table) {
          table = new LoopTable()
          return false
        }
        ready(loopStation(page, table))
        return true
      })
    },
    code: (ready) => ready(codeStation(page)),
  }
  const near = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue
        near.unobserve(target)
        builders[target.id]!((station) => {
          stand(station, target)
          ;(target as HTMLElement).dataset['live'] = ''
          shows.set(station.part.element, station)
          seen.observe(station.part.element)
          // Somebody who has tried it already needs no show.
          for (const type of ['pointerdown', 'click', 'keydown'])
            target.addEventListener(type, (event) => (event.target as Element).closest('button, input') && seen.unobserve(station.part.element))
          clock.wake()
        })
      }
    },
    { rootMargin: '150% 0%' },
  )
  /* Each one shows itself once, when it comes to the screen. */
  const shows = new Map<Element, Station>()
  const seen = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue
        seen.unobserve(target)
        if (!isCalm.matches && !first.isPaused) shows.get(target)!.show!()
        clock.wake()
      }
    },
    { threshold: 0.6 },
  )
  for (const id of Object.keys(builders)) near.observe(find(id))

  /* The keys belong to the table that is on the screen. */
  const KEYS: Readonly<Record<string, Side>> = { ArrowLeft: 'left', ArrowRight: 'right' }
  const isUp = ({ part }: Station): boolean => {
    const { top, bottom } = part.element.getBoundingClientRect()
    return Math.min(bottom, innerHeight) - Math.max(top, 0) > Math.min(innerHeight, bottom - top) * 0.5
  }
  const held = new Map<Side, Station>()
  addEventListener('keydown', (event) => {
    const side = KEYS[event.key]
    if (!side || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if ((event.target as Element).closest('input, textarea, select, pre')) return
    const station = stations.find((one) => one.press && isUp(one))
    if (!station) return
    held.set(side, station)
    seen.unobserve(station.part.element)
    station.press!(side, true, event)
  })
  const letGo = (side: Side, event: Event): void => {
    held.get(side)?.press!(side, false, event)
    held.delete(side)
  }
  addEventListener('keyup', (event) => KEYS[event.key] && letGo(KEYS[event.key]!, event))
  addEventListener('blur', (event) => [...held.keys()].forEach((side) => letGo(side, event)))

  /* The page has another size, or its text needs other room. */
  const measure = (): void => {
    if (clock.isOff) return
    stage.resize()
    for (const one of stations) one.resize?.()
    for (const one of measures) one()
    clock.redraw()
    clock.wake()
  }
  new ResizeObserver(measure).observe(document.body)
  addEventListener('resize', measure)
  void document.fonts.ready.then(measure)

  /* A small script in the page changes between light and dark. */
  new MutationObserver(() => {
    stage.recolor()
    clock.wake()
  }).observe(root, { attributeFilter: ['data-theme'] })

  /* A browser may take the picture away, for example when the computer slept. Then the page shows its own drawings until it comes back. */
  stage.canvas.addEventListener('webglcontextlost', () => {
    root.dataset['stage'] = 'off'
    clock.isOff = true
  })
  stage.canvas.addEventListener('webglcontextrestored', () => {
    root.dataset['stage'] = 'on'
    clock.isOff = false
    measure()
  })
}

try {
  start()
} catch (error) {
  // Without WebGL, the page is still complete: words, outlines, and the lines of the first shots.
  root.dataset['stage'] = 'off'
  console.warn('The tables need WebGL.', error)
}
