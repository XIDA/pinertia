// Draws the ways of balls into the page itself, under everything that stands on it. In mm, with y up, as on the table.
import type { XY } from 'pinertia'

const SVG = 'http://www.w3.org/2000/svg'

/** In a tenth of a mm, and for SVG, whose y points down. */
const tenths = ([x, y]: XY): XY => [Math.round(x * 10), Math.round(-y * 10)]

/** The points of a line for SVG. */
export const pointsOf = (way: readonly XY[]): string => way.map((point) => tenths(point).map((one) => one / 10).join(',')).join(' ')

/** The same for a path of several pieces. Each point is written as the way from the one before: these numbers are shorter, and the page loads less. */
export function pathOf(pieces: readonly (readonly XY[])[]): string {
  let last: XY = [0, 0]
  const step = (point: XY): string => {
    const [x, y] = tenths(point)
    const from = last
    last = [x, y]
    return `${(x - from[0]) / 10},${(y - from[1]) / 10}`
  }
  return pieces.filter((piece) => piece.length > 1).map((piece) => `m${piece.map(step).join(' ')}`).join('')
}

/** The same line with fewer points: each one that is left out lies at most `by` mm beside it, which nobody sees. The point that lies farthest beside the straight line between two others stays, and then the same for both halves (Douglas and Peucker, 1973). 0.1 is chosen: the page writes no smaller numbers. */
export function thinned(way: readonly XY[], by = 0.1): XY[] {
  const [first, last] = [way[0], way.at(-1)]
  if (!first || !last || way.length < 3) return [...way]
  const [x, y] = [last[0] - first[0], last[1] - first[1]]
  const square = x * x + y * y
  let far = 0
  let most = by
  way.forEach((point, i) => {
    const [dx, dy] = [point[0] - first[0], point[1] - first[1]]
    const share = square > 0 ? Math.min(1, Math.max(0, (dx * x + dy * y) / square)) : 0
    const beside = Math.hypot(dx - share * x, dy - share * y)
    if (beside > most) [far, most] = [i, beside]
  })
  return far ? [...thinned(way.slice(0, far + 1), by).slice(0, -1), ...thinned(way.slice(far), by)] : [first, last]
}

/** Uses the element with this name in `parent`, or makes it. */
export function drawn<K extends keyof SVGElementTagNameMap>(parent: Element, kind: K, name: string, values: Readonly<Record<string, string | number>>): SVGElementTagNameMap[K] {
  let element = parent.querySelector<SVGElementTagNameMap[K]>(`:scope > [data-name="${name}"]`)
  if (!element) {
    element = document.createElementNS(SVG, kind)
    element.dataset['name'] = name
    parent.append(element)
  }
  for (const [key, value] of Object.entries(values)) element.setAttribute(key, String(value))
  return element
}
