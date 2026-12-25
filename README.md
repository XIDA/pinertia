<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/XIDA/pinertia/main/docs/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/XIDA/pinertia/main/docs/logo-light.svg" width="288" alt="Pinertia">
  </picture>
</p>

**A ball in motion stays in play.** Open-source 3D physics engine for pinball and other fast-paced ball games. Precise, lightweight, and written in TypeScript.

[**Play with it**](https://xida.github.io/pinertia/) · [npm](https://www.npmjs.com/package/pinertia) · [Quick start](#quick-start) · [Guide](docs/guide.md) · [API](https://xida.github.io/pinertia/api/) · [Examples](https://github.com/XIDA/pinertia/tree/main/examples) · [For AI agents](#for-ai-agents) · [Changelog](CHANGELOG.md)

> **Early version.** Before 1.0, the API may still change: the [changelog](CHANGELOG.md) names each change.

A floor, a wall, a flipper, and a ball. The button goes down after 0.3 seconds:

```js
import { createWorld, slope, STEPS_PER_SECOND } from 'pinertia'

// Lengths in mm, speeds in m/s, angles in degrees. x points right, y up the table, and z up from the floor.
const world = createWorld()
world.gravity = slope(6.5) // a table that leans by 6.5 degrees

world.put({
  id: 'floor',
  shapes: [{ is: 'floor', outline: [[-200, 0], [200, 0], [200, 600], [-200, 600]], z: 0 }],
  bounce: 0.3,
  grip: 0.2,
})
world.put({
  id: 'wall',
  shapes: [{ is: 'wall', path: [[-200, 0], [-200, 600], [200, 600], [200, 0]], thick: 10, top: 40 }],
  bounce: 0.5,
  grip: 0.2,
})
world.put({
  id: 'flipper',
  shapes: [{ is: 'wall', path: [[0, 100], [70, 100]], thick: 18, thickEnd: 12, bottom: 3, top: 30 }],
  motion: { is: 'hinge', at: [0, 100, 0], stops: [-25, 25], tipSpeed: { up: 8 } },
  bounce: 0.5,
  grip: 0.4,
})
world.add({ at: [40, 160, 13.5] })

for (let step = 0; step < 0.6 * STEPS_PER_SECOND; step++) {
  if (step === 72) world.power('flipper', true)
  world.step()
  for (const { solid, speed, after } of world.hits) {
    const time = step / STEPS_PER_SECOND + after
    console.log(`${time.toFixed(3)} s: the ball hits the ${solid} with ${speed.toFixed(2)} m/s`)
  }
}
```

It prints:

```text
0.312 s: the ball hits the flipper with 3.23 m/s
0.323 s: the ball hits the flipper with 2.16 m/s
0.517 s: the ball hits the wall with 1.97 m/s
0.576 s: the ball hits the floor with 0.28 m/s
0.593 s: the ball hits the floor with 0.08 m/s
```

## What it is good at

- **Fast balls.** The engine works out the moment of each hit inside of a step, so a ball does not have to be slow or a wall thick.
- **Flippers.** A turning flipper is followed inside of a step, too. A press can have its exact time, also between two steps, and it changes the shot.
- **The same press gives the same shot.** The same calls give the same game, to the last bit. So you can record a game as a list of presses, and test a table without a screen.
- **Made for tables.** Walls, arcs, ramps, floors, flippers, gates, sensors, one-way walls, and bumpers are a few lines each.
- **Light.** About 63 kB after gzip in a bundle, with all shapes. No dependencies and no WebAssembly.
- **Clear about mistakes.** A wrong value is an error that names the solid and says how to repair it.

## When to use it

| Use Pinertia when | Use another engine when |
| --- | --- |
| Balls are fast, and walls are thin | Objects other than balls must tumble, or you need joints, ropes, or cloth |
| The game has flippers, bumpers, spinners, ramps, loops, or gates | Bodies pile up in towers |
| Each shot must be the same again | More than about 100 balls move at once |
| A few balls are in play | Shapes come from a mesh or a height map |

Balls are the only bodies that turn and fly freely. A solid can also be pushed around by balls, but then it only slides on its level and never turns.

A game with 60 frames in a second has 16.7 ms for each. On a desktop PC, 100 balls that fly around take about 1.5 ms of it. 100 balls that fall into one pile take about 6 ms, and up to 25 ms in the worst moments, so there a frame comes late. A phone needs longer.

## Quick start

### Install

In the folder of your project:

```sh
npm install pinertia
```

**Or, in its place, the newest state from GitHub.** All documents describe it, and it can be a little ahead of npm. Here npm builds the package on your computer, so you need Git, and Node 22.18 or newer. With npm 12, first write the line `allow-git=root` into the `.npmrc` of your project.

```sh
npm install git+https://github.com/XIDA/pinertia.git#main
```

### Run it in Node

Save the example above as `table.mjs` in your project, and run `node table.mjs`.

### Play it in a browser

The package needs nothing newer than JavaScript of 2020 (ES2020), so it is made for Chrome and Edge 80, Firefox 74, and Safari 13.1 (iOS 13.4), and all newer ones. The compiler and a test hold its code to that. It was not played in a browser that old.

A bundler such as Vite finds `pinertia` by itself. Without a bundler, tell the browser where it is, with an import map. That needs a newer browser: Chrome and Edge 89, Firefox 108, or Safari 16.4. For an older one, use a bundler, or import `pinertia.min.js` by its address. `pinertia.min.js` has both entries in one short file. Save this as `index.html` in your project, start a web server there, for example with `npx http-server`, and press the space bar:

```html
<!doctype html>
<meta charset="utf-8">
<canvas width="400" height="600"></canvas>
<script type="importmap">
  {
    "imports": {
      "pinertia": "./node_modules/pinertia/dist/pinertia.min.js",
      "pinertia/play": "./node_modules/pinertia/dist/pinertia.min.js"
    }
  }
</script>
<script type="module">
  import { createWorld, slope } from 'pinertia'
  import { Play } from 'pinertia/play'

  const world = createWorld()
  world.gravity = slope(6.5)
  const floor = { is: 'floor', outline: [[0, 0], [400, 0], [400, 600], [0, 600]], z: 0 }
  const wall = { is: 'wall', path: [[0, 0], [0, 600], [400, 600], [400, 0]], thick: 10, top: 40 }
  const bat = { is: 'wall', path: [[200, 100], [270, 100]], thick: 18, bottom: 3, top: 30 }
  const hinge = { is: 'hinge', at: [200, 100, 0], stops: [-25, 25], tipSpeed: { up: 8 } }
  world.put({ id: 'floor', shapes: [floor], bounce: 0.3, grip: 0.2 })
  world.put({ id: 'wall', shapes: [wall], bounce: 0.5, grip: 0.2 })
  world.put({ id: 'flipper', shapes: [bat], motion: hinge, bounce: 0.5, grip: 0.4 })
  const start = { at: [240, 400, 13.5] }
  const ball = world.add(start)

  addEventListener('keydown', (event) => {
    if (event.key !== ' ') return
    event.preventDefault() // or the page scrolls
    world.power('flipper', true)
  })
  addEventListener('keyup', ({ key }) => key === ' ' && world.power('flipper', false))
  addEventListener('blur', () => world.power('flipper', false)) // another window hears the key go up

  const pen = document.querySelector('canvas').getContext('2d')
  pen.lineCap = 'round'
  pen.setTransform(1, 0, 0, -1, 0, 600) // y points up on the table, and down on a canvas

  const play = new Play(world)
  let last = performance.now()
  requestAnimationFrame(function frame(now) {
    play.go(Math.min((now - last) / 1000, 0.1)) // no rush after a pause
    last = now
    const [x, y] = play.ball(ball).at
    if (y < -50) world.place(ball, start)

    pen.clearRect(0, 0, 400, 600)
    pen.strokeRect(5, -10, 390, 605) // its lower edge is open
    pen.beginPath()
    pen.arc(x, y, 13.5, 0, 7)
    pen.fill()
    const angle = (play.moved('flipper') * Math.PI) / 180
    pen.lineWidth = 18
    pen.beginPath()
    pen.moveTo(200, 100)
    pen.lineTo(200 + 70 * Math.cos(angle), 100 + 70 * Math.sin(angle))
    pen.stroke()
    pen.lineWidth = 1
    requestAnimationFrame(frame)
  })
</script>
```

## Guide

The [guide](docs/guide.md) goes through everything with short pieces of code, and the [API](https://xida.github.io/pinertia/api/) has each name with all of its fields. The [examples](https://github.com/XIDA/pinertia/tree/main/examples) are plain files:

- [flipper.html](https://github.com/XIDA/pinertia/blob/main/examples/flipper.html): two flippers for keys and touch, with smooth drawing on a canvas.
- [bumper.html](https://github.com/XIDA/pinertia/blob/main/examples/bumper.html): bumpers that kick the ball away and count.
- [table.html](https://github.com/XIDA/pinertia/blob/main/examples/table.html): a tiny complete table with a lane, a gate, bumpers, a drain, and three balls.
- [table-three.html](https://github.com/XIDA/pinertia/blob/main/examples/table-three.html): the same table in 3D, drawn with Three.js 0.188.0 from a CDN.
- [controls.js](https://github.com/XIDA/pinertia/blob/main/examples/controls.js): the keys and fingers of the two flippers, for the three pages above that have some.
- [aim.mjs](https://github.com/XIDA/pinertia/blob/main/examples/aim.mjs): finds the right moment for a shot in Node, and checks that no ball gets into a wall.

To open an example in the repository, run `npm install`, `npm run build`, and `npx http-server`, and open `examples/flipper.html` at the address that it shows.

## With other engines and libraries

Pinertia only calculates. It draws nothing, plays no sound, and reads no keys, so it goes beside any drawing library or game engine that runs JavaScript modules:

1. For each frame, call `play.go(seconds)`, as in the example above. It calls `world.step()` 240 times for each second of play. Or call that yourself.
2. Then copy `play.ball(id).at` of each ball, `play.moved(id)` of each hinge, turn, and slide, and `play.pose(id)` of what is carried or pushed, to your pictures or meshes. `turned` is for a ball with a pattern.
3. Play sounds and count points from `world.hits`, and lanes and drains from `world.crossings`, after each step.

Lengths are in mm, and x, y, and z are right-handed with z up. In Three.js, tell only the camera, with `camera.up.set(0, 0, 1)`, and take all places as they are: [table-three.html](https://github.com/XIDA/pinertia/blob/main/examples/table-three.html) does it. A library whose y must point up shows a place `[x, y, z]` at `[x, z, -y]`.

## For AI agents

[llms.txt](llms.txt) is the shortest text with which an agent can build a table, and the [guide](docs/guide.md) has all the rest. Both are in the package. Errors have a `code` and a line that starts with `Fix:`. A table can be played and checked in Node, without a screen: see [Test your game](docs/guide.md#test-your-game).

## Privacy

Pinertia collects nothing and sends nothing. It uses no network, no storage, no clock, and no random numbers, and [a test](https://github.com/XIDA/pinertia/blob/main/test/no-side-effects.test.ts) checks this in the source.

## Contributing

See [CONTRIBUTING.md](https://github.com/XIDA/pinertia/blob/main/CONTRIBUTING.md). Report a security problem as [SECURITY.md](https://github.com/XIDA/pinertia/blob/main/SECURITY.md) says.

## License

[MIT](LICENSE)
