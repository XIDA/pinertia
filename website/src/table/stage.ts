// One canvas above the whole page. The page is the floor: its text lies at the height 0, and everything that stands on it is drawn here,
// with real shadows on the text. The canvas is transparent, takes no clicks, and moves with the page.
import {
  AmbientLight,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  WebGLRenderer,
} from 'three'
import { DISTANCE, LEAN } from './lens.ts'
import type { Levels } from './pace.ts'

/** The canvas is higher than the window by this share, half of it on each side, so that a fast scroll shows no empty edge before the next frame. */
const MORE = 0.3

/** What the camera sees: the tables, and the lines of the debug drawing. */
const TABLES = 0
export const LINES = 1
/** The lines of the debug drawing are drawn in two passes, in this order. What must lie above them comes after both. */
export const PASSES = [10, 11] as const
export const ABOVE = 12

/** Letters, what moves or kicks, and everything else. CSS has a color of this name for the top, and another one for the sides. */
const PAINTS = ['ink', 'coral', 'rail'] as const
type Paint = (typeof PAINTS)[number]

/** Where x = 0, y = 0 of a table is, in pixels of the page, and how many pixels a mm has. */
export interface Place {
  readonly x: number
  readonly y: number
  readonly pixels: number
}

/** Something that stands on the page. Its group is in mm. */
export interface Standing {
  readonly group: Group
  readonly place: () => Place
}

export class Stage implements Levels {
  readonly canvas: HTMLCanvasElement
  readonly paints: Readonly<Record<Paint, readonly [top: MeshBasicMaterial, side: MeshLambertMaterial, bed: MeshBasicMaterial]>>
  readonly ball: MeshPhongMaterial
  readonly stripe: MeshPhongMaterial
  /** It has no color, but it hides what is behind it. */
  readonly mask = new MeshBasicMaterial({ colorWrite: false })
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera()
  private readonly sun = new DirectionalLight('white', 2.2)
  private readonly floor: Mesh<PlaneGeometry, ShadowMaterial>
  private readonly standing: Standing[] = []
  /** Hears of each table on the screen, just before it is drawn. */
  onTable: ((group: Group) => void) | undefined
  private width = 0
  private height = 0
  level = 0
  /** At most so many pixels of the screen for one of the page. The simplest picture has no shadows, too. */
  private readonly sharpness: readonly number[]

  /** Throws if the browser has no WebGL. */
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const best = Math.min(devicePixelRatio, 2)
    this.sharpness = [best, ...[1.5, 1].filter((one) => one < best)]
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.shadowMap.enabled = true
    this.renderer.setClearColor(0, 0)
    // What lies on top has exactly the color of the page's own drawing. Only the sides and the balls get light.
    // The floor of a ramp is like glass, so one sees a ball under it, and in a loop also from below.
    const paint = () => [new MeshBasicMaterial(), new MeshLambertMaterial(), new MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false, side: DoubleSide })] as const
    this.paints = { ink: paint(), coral: paint(), rail: paint() }
    this.ball = new MeshPhongMaterial({ shininess: 60, specular: new Color('#665') })
    this.stripe = new MeshPhongMaterial({ shininess: 60, specular: new Color('#665') })
    this.floor = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial())
    this.floor.receiveShadow = true
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.radius = 3
    this.scene.add(this.floor, this.sun, this.sun.target, new AmbientLight('white', 1.7))
    this.recolor()
    this.resize()
  }

  add(standing: Standing): void {
    this.standing.push(standing)
    this.scene.add(standing.group)
  }

  /** Draws the tables, their lines, or both. */
  see(tables: boolean, lines: boolean): void {
    const { layers } = this.camera
    layers.disableAll()
    if (tables) layers.enable(TABLES)
    if (lines) layers.enable(LINES)
  }

  /** Of the canvas, in pixels of the page. */
  get size(): { readonly width: number; readonly height: number } {
    return { width: this.width, height: this.height }
  }

  /** Takes the colors from the page again, after a change between light and dark. */
  recolor(): void {
    const style = getComputedStyle(document.documentElement)
    const colorOf = (name: string): Color => new Color(style.getPropertyValue(name).trim() || 'black')
    for (const name of PAINTS) this.paints[name].forEach((material, i) => material.color.copy(colorOf(i === 1 ? `--${name}-side` : `--${name}`)))
    this.ball.color.copy(colorOf('--ball'))
    this.stripe.color.copy(colorOf('--stripe'))
    this.floor.material.color.copy(colorOf('--shadow'))
    this.floor.material.opacity = Number(style.getPropertyValue('--shadow-strength')) || 0.2
  }

  get simplest(): number {
    return this.sharpness.length
  }

  setLevel(level: number): void {
    this.level = level
    this.sun.castShadow = level < this.simplest
    this.resize()
    this.draw()
  }

  /** A canvas that changes its size is empty, so draw it at once. */
  resize(): void {
    const [width, height] = [document.documentElement.clientWidth, Math.round(innerHeight * (1 + MORE))]
    const ratio = Math.min(devicePixelRatio, this.sharpness[Math.min(this.level, this.sharpness.length - 1)]!)
    if (width === this.width && height === this.height && ratio === this.renderer.getPixelRatio()) return
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height)
    ;[this.width, this.height] = [width, height]
    const reach = Math.max(width, height) * 0.75
    const { camera } = this.sun.shadow
    ;[camera.left, camera.right, camera.top, camera.bottom, camera.near, camera.far] = [-reach, reach, reach, -reach, 10, 4 * reach]
    camera.updateProjectionMatrix()
    this.floor.scale.set(width * 1.5, height * 1.5, 1)
  }

  /** Draws the part of the page that is on the screen. */
  draw(): void {
    const { width, height, camera, sun, floor } = this
    const longest = document.documentElement.scrollHeight - height
    const top = Math.round(Math.max(0, Math.min(scrollY - (innerHeight * MORE) / 2, longest)))
    this.canvas.style.transform = `translateY(${top}px)`
    for (const { group, place } of this.standing) {
      const { x, y, pixels } = place()
      group.position.set(x, -y, 0)
      group.scale.setScalar(pixels)
      group.visible = y > top - 400 && y - pixels * 1000 < top + height + 400
      if (group.visible) this.onTable?.(group)
    }
    // A lens that is moved to the side, as in a camera for buildings: it looks straight down, so the page stays exactly as it is.
    const eye = { x: width / 2, y: -(scrollY + innerHeight * (0.5 + LEAN)), z: innerHeight * DISTANCE }
    const near = 50
    const at = near / eye.z
    camera.projectionMatrix.makePerspective(
      -eye.x * at, (width - eye.x) * at, (-top - eye.y) * at, (-top - height - eye.y) * at, near, eye.z * 1.5, camera.coordinateSystem,
    )
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.position.set(eye.x, eye.y, eye.z)
    const [middleX, middleY] = [width / 2, -(top + height / 2)]
    floor.position.set(middleX, middleY, 0)
    sun.target.position.set(middleX, middleY, 0)
    sun.position.set(middleX - 330, middleY + 420, 1100)
    this.renderer.render(this.scene, camera)
  }
}
