// The outline of a table as SVG, made when the site is built. It lies in the page under the 3D picture, and stays if there is none.
import { lineOf, type Solid } from 'pinertia'
import { pointsOf } from './lines.ts'

/** A wall is a line with round ends, and SVG draws exactly that. */
export function printOf(solids: readonly Solid[], skip: readonly string[] = ['floor', 'fence', 'end']): string {
  return solids
    .filter(({ id, sensor }) => !skip.includes(id) && !sensor)
    .flatMap(({ shapes, motion, tag }) => {
      const at = motion && 'at' in motion ? motion.at : undefined
      const angle = motion?.is === 'hinge' ? (motion.stops?.[0] ?? 0) : 0
      const turn = at && angle ? ` transform="rotate(${-angle} ${at[0]} ${-at[1]})"` : ''
      const kind = motion ? 'moves' : tag === 'bumper' ? 'moves' : 'stands'
      return shapes.map((shape) => {
        if (shape.is === 'wall') {
          const [first] = shape.path
          const way = shape.path.length === 1 ? `M${first![0]},${-first![1]}h0` : `M${pointsOf(shape.path)}`
          return `<path class="${kind}" d="${way}" stroke-width="${shape.thick}"${turn} />`
        }
        if (shape.is === 'arc') {
          const { at: [x, y], radius, start, sweep, thick } = shape
          const point = (angle: number): string => `${(x + radius * Math.cos((angle * Math.PI) / 180)).toFixed(1)},${(-(y + radius * Math.sin((angle * Math.PI) / 180))).toFixed(1)}`
          return `<path class="${kind}" d="M${point(start)}A${radius},${radius} 0 ${sweep > 180 ? 1 : 0} 0 ${point(start + sweep)}" stroke-width="${thick}" />`
        }
        if (shape.is === 'road') return `<path class="road" d="M${pointsOf(lineOf(shape).map(({ at: [x, y] }) => [x, y]))}" stroke-width="${shape.width}" />`
        return ''
      })
    })
    .join('')
}
