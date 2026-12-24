// Draws the ways of balls into the page itself, under everything that stands on it. In mm, with y up, as on the table.
import type { XY } from 'pinertia'

const SVG = 'http://www.w3.org/2000/svg'

/** The points of a line for SVG, whose y points down. */
export const pointsOf = (way: readonly XY[]): string => way.map(([x, y]) => `${x.toFixed(1)},${(-y).toFixed(1)}`).join(' ')

/** The same for a path of several pieces. */
export const pathOf = (pieces: readonly (readonly XY[])[]): string => pieces.filter((piece) => piece.length > 1).map((piece) => `M${pointsOf(piece)}`).join('')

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
