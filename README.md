<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/XIDA/pinertia/main/docs/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/XIDA/pinertia/main/docs/logo-light.svg" width="288" alt="Pinertia">
  </picture>
</p>

**A ball in motion stays in play.** Open-source 3D and 2D physics engine for pinball and other fast-paced ball games. Deterministic, precise, lightweight, and written in TypeScript.

Your game reads the buttons, draws the table, and plays the sounds. Pinertia moves the balls and says what they hit.

[**Play with it**](https://xida.github.io/pinertia/) · [Quick start](#quick-start) · [Examples](https://xida.github.io/pinertia/examples/) · [Guide](docs/guide.md) · [API](https://xida.github.io/pinertia/api/) · [npm](https://www.npmjs.com/package/pinertia) · [Changelog](CHANGELOG.md)

> **Early version.** Before 1.0, the API may still change: the [changelog](CHANGELOG.md) names each change.

## See it work

Each of these is a table on the website, and you can try to break it:

- [**One millisecond changes the shot.**](https://xida.github.io/pinertia/#shot) A press counts at its exact time, also between two frames of the screen.
- [**A wall of 0.1 mm stops a ball at 300 m/s.**](https://xida.github.io/pinertia/#wall) By default, the engine works out the moment of each hit, so a ball does not have to be slow or a wall thick.
- [**Go back, and the same game plays again.**](https://xida.github.io/pinertia/#tape) From the same start, the same calls give the same game, to the last bit. So you can [save, load, and record](docs/guide.md#save-load-and-record) it.
- [**Start too low, and the ball falls out of the loop.**](https://xida.github.io/pinertia/#loop) Ramps, hills, half pipes, and loops bend exactly round, and nothing holds the ball in them.

About 80 kB after gzip in a bundle, with all shapes. No dependencies. For browsers and Node.

## Quick start

### Install

In the folder of your project:

```sh
npm install pinertia
```

**Or, in its place, the newest state from GitHub.** All documents describe this state, and it can be ahead of npm: the changelog says what each version brought. Here npm builds the package on your computer, so you need Git, and Node 22.18 or newer. With npm 12, first write the line `allow-git=root` into the `.npmrc` of your project.

```sh
npm install git+https://github.com/XIDA/pinertia.git#main
```

### Run it in Node

A floor, a wall, a flipper, and a ball that rolls down to it. When do you press the button? Save this as `table.mjs` in your project, and run `node table.mjs`:

```js
import { createWorld, slope, STEPS_PER_SECOND } from 'pinertia'

// Lengths in mm, speeds in m/s, angles in degrees. x points right, y up the table, and z up from the floor.
const world = createWorld({ gravity: slope(6.5) }) // a table that leans by 6.5 degrees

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
world.add({ at: [30, 200, 13.5] })
const start = world.save()

for (const ms of [410, 420, 421, 430]) {
  world.load(start) // the same ball, once more
  world.power('flipper', true, ms / 1000) // the button goes down so many seconds from now
  for (let step = 0; step < STEPS_PER_SECOND; step++) {
    world.step()
    for (const { solid, place } of world.hits)
      if (solid === 'wall') console.log(`Press at ${ms} ms: the ball hits the wall at x = ${place[0].toFixed(0)} mm`)
  }
}
```

It prints:

```text
Press at 410 ms: the ball hits the wall at x = -81 mm
Press at 420 ms: the ball hits the wall at x = -34 mm
Press at 421 ms: the ball hits the wall at x = -29 mm
Press at 430 ms: the ball hits the wall at x = 18 mm
```

Press at 421 ms instead of 420 ms, and the ball lands about 5 mm further to the right. Try other times, another `tipSpeed`, or a steeper table.

### Play it in a browser

Save this as `index.html` in your project, start a web server there, for example with `npx http-server`, and press the space bar. The import map tells the browser where the engine is: `pinertia.min.js` has both entries in one short file. A bundler such as Vite finds `pinertia` by itself and needs no map.

```html
<!doctype html>
<meta charset="utf-8">
<p>Press the space bar, and hit the wall at the top. Points: <output>0</output></p>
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

  const world = createWorld({ gravity: slope(6.5) })
  const floor = { is: 'floor', outline: [[0, 0], [400, 0], [400, 600], [0, 600]], z: 0 }
  const wall = { is: 'wall', path: [[0, 0], [0, 600], [400, 600], [400, 0]], thick: 10, top: 40 }
  const bat = { is: 'wall', path: [[200, 100], [270, 100]], thick: 18, bottom: 3, top: 30 }
  const hinge = { is: 'hinge', at: [200, 100, 0], stops: [-25, 25], tipSpeed: { up: 8 } }
  world.put({ id: 'floor', shapes: [floor], bounce: 0.3, grip: 0.2 })
  world.put({ id: 'wall', shapes: [wall], bounce: 0.5, grip: 0.2 })
  world.put({ id: 'flipper', shapes: [bat], motion: hinge, bounce: 0.5, grip: 0.4 })
  const start = { at: [240, 400, 13.5] }
  const ball = world.add(start)

  const play = new Play(world)
  let last = performance.now()
  const since = (time) => Math.min((time - last) / 1000, 0.1) // no rush after a pause

  // The buttons: a press counts at its exact time, not at the next frame.
  const press = (on, event) => world.power('flipper', on, play.after(since(event.timeStamp)))
  addEventListener('keydown', (event) => {
    if (event.key !== ' ') return
    event.preventDefault() // or the page scrolls
    press(true, event)
  })
  addEventListener('keyup', (event) => event.key === ' ' && press(false, event))
  addEventListener('blur', (event) => press(false, event)) // another window hears the key go up

  // The rules: this runs once for each step, and a frame can have several of them.
  let points = 0
  function rules(step) {
    step()
    for (const { solid, away } of world.hits) if (solid === 'wall' && away[1] < 0) points += 10 // away from the top
    if (world.ball(ball).y < -50) world.place(ball, start)
  }

  const pen = document.querySelector('canvas').getContext('2d')
  const score = document.querySelector('output')
  pen.lineCap = 'round'
  pen.setTransform(1, 0, 0, -1, 0, 600) // y points up on the table, and down on a canvas

  requestAnimationFrame(function frame(now) {
    play.go(since(now), rules)
    last = now
    score.textContent = points

    // The picture: where everything is at this moment, also between two steps.
    pen.clearRect(0, 0, 400, 600)
    pen.strokeRect(5, -10, 390, 605) // its lower edge is open
    const [x, y] = play.ball(ball).at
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

An import map needs Chrome and Edge 89, Firefox 108, or Safari 16.4. The package itself needs nothing newer than JavaScript of 2020 (ES2020), so with a bundler, or if you import `pinertia.min.js` by its address, it is made for Chrome and Edge 80, Firefox 74, and Safari 13.1 (iOS 13.4), and all newer ones. The compiler and a test hold its code to that. It was not played in a browser that old.

## While the game runs

You can change the world between any two steps. These lines go on with the table from [Run it in Node](#run-it-in-node):

```js
const ball = world.add({ at: [0, 300, 13.5] }) // one more ball, and its number
world.place(ball, { at: [0, 400, 13.5] }) // somewhere else, at once, where it lies still
world.hold(ball, true) // it stays there, as in a hole
world.step()
world.hold(ball, false) // it may go again
world.push(ball, [0, 1, 0]) // 1 m/s faster, up the table
world.change(ball, { mass: 2 }) // twice as heavy

world.gravity = slope(10) // a steeper table
world.put({ id: 'post', shapes: [{ is: 'wall', path: [[100, 300]], thick: 20, top: 40 }], bounce: 0.8, grip: 0.2 })
world.switch('post', false) // gone, until you switch it on again
world.remove('post') // gone for good

const before = world.save() // everything that moves, as plain data
world.step()
world.load(before) // back to that moment, to the last bit
```

And you can ask it at any time:

| You want to know | Ask |
| --- | --- |
| Where a ball is, and how fast | `world.ball(ball)`, or `world.balls` for all of them |
| Which solids the balls hit in the last step, where, and how fast | `world.hits` |
| Which balls hit each other | `world.ballHits` |
| Which balls went into a sensor or out of it, such as a lane or a drain | `world.crossings` |
| Where the flipper stands, in degrees | `world.moved('flipper')` |
| What a ball would hit first on a straight way, if all else stood still | `world.ahead(from, by, radius)` |

A wrong call is an error that says how to repair it.

## With other engines and libraries

Pinertia only calculates, so it goes beside any drawing library or game engine that runs JavaScript modules. `Play` from `pinertia/play` keeps it in time with your frames. The page in [Play it in a browser](#play-it-in-a-browser) does all four steps:

1. **Press.** Call `world.power(id, on, after)` when a button goes down or up. `play.after` makes the `after` from the time of the event, so the press counts at its exact time, to a microsecond.
2. **Go on.** Call `play.go(seconds, rules)` once for each frame, with the time since the last one. It does the steps that are due, 240 for each second.
3. **Count.** `play.go` calls your `rules(step)` once for each step. Call `step()` there, and then read `world.hits` for points and sounds, and `world.crossings` for lanes and drains. After `play.go`, only those of the last step are left.
4. **Draw.** Copy `play.ball(id).at` of each ball, `play.moved(id)` of each hinge, turn, and slide, and `play.pose(id)` of what is carried or pushed, to your pictures or meshes. `turned` is for a ball with a pattern.

Without a screen, call `world.step()` yourself, as in the first example.

Lengths are in mm, and x, y, and z are right-handed with z up. A 2D world has only x and y, and there y may also point down, as on a canvas. In Three.js, tell only the camera, with `camera.up.set(0, 0, 1)`, and take all places as they are: [table-three.html](https://github.com/XIDA/pinertia/blob/main/examples/table-three.html) does it. A library whose y must point up shows a place `[x, y, z]` at `[x, z, -y]`.

## Examples

[Play them in your browser](https://xida.github.io/pinertia/examples/), and then take what you need. Each one is a plain file:

- **Two flippers** for keys and touch, with smooth drawing on a canvas: [flipper.html](https://github.com/XIDA/pinertia/blob/main/examples/flipper.html), with [controls.js](https://github.com/XIDA/pinertia/blob/main/examples/controls.js) for the keys and fingers.
- **Bumpers** that kick the ball away and count: [bumper.html](https://github.com/XIDA/pinertia/blob/main/examples/bumper.html).
- **A tiny complete table** with a lane, a gate, bumpers, a drain, and three balls: [on a canvas](https://github.com/XIDA/pinertia/blob/main/examples/table.html), or [in 3D](https://github.com/XIDA/pinertia/blob/main/examples/table-three.html) with Three.js 0.188.0.
- **A tiny 2D table**, seen from above, with a bridge, a gate, and an island: [on a canvas](https://github.com/XIDA/pinertia/blob/main/examples/table-2d.html).
- **The right moment for a shot**, found in Node, with a check that no ball gets into a wall: [aim.mjs](https://github.com/XIDA/pinertia/blob/main/examples/aim.mjs).

The [guide](docs/guide.md) goes through everything with short pieces of code, and the [API](https://xida.github.io/pinertia/api/) has each name with all of its fields.

## Used by

<a href="https://games.xida.net/pinhall/"><img src="https://games.xida.net/pinhall/icon.svg" width="72" height="72" alt="Logo of PinHall"></a>

**[PinHall](https://games.xida.net/pinhall/)**: One hall, every kind of pinball table. Each table is a different 3D pinball game with its own world, goal, and rules. Play anywhere, right in your browser.

**[Jingle Balls](https://games.xida.net/jingle-balls/)**: An older Christmas pinball game of ours, in 2D. Play three balls on a table full of snowflakes, candy canes, and glowing lights, right in your browser.

## When to use it

| Use Pinertia when | Use another engine when |
| --- | --- |
| Balls are fast, and walls are thin | Objects other than balls must tumble, or you need joints, ropes, or cloth |
| The game has flippers, bumpers, spinners, ramps, loops, or gates | Bodies pile up in towers |
| Each shot must be the same again | More than about 100 balls move at once |
| A few balls are in play | Shapes come from a mesh or a height map |

A game without heights, seen from above or from the side, opens [a 2D world](docs/guide.md#a-2d-world) with `createWorld({ gravity: [0, -9.81] })`. Its calls are the same, and the last number of each place and speed is missing. More about it is in [2D](https://github.com/XIDA/pinertia/blob/main/docs/2d.md).

Balls are the only bodies that turn and fly freely. A solid can also be pushed around by balls, but then it only slides on its level and never turns.

A game with 60 frames in a second has 16.7 ms for each. On a desktop PC, 100 balls that fly around take about 1.5 ms of it. 100 balls that fall into one pile take about 3 ms, and up to 13 ms in the worst moments. A phone needs longer. For large piles, the optional [`pinertia/crowds`](docs/guide.md#large-piles-of-balls) can save time. Leave crowds off in narrow tubes. Balls can pass each other or escape through a wall.

## For AI agents

[llms.txt](llms.txt) is the shortest text with which an agent can build a table, and the [guide](docs/guide.md) has all the rest. Both are in the package. Errors have a `code` and a line that starts with `Fix:`. A table can be played and checked in Node, without a screen: see [Test your game](docs/guide.md#test-your-game).

## Privacy

Pinertia collects nothing and sends nothing. It uses no network, no storage, no clock, and no random numbers, and [a test](https://github.com/XIDA/pinertia/blob/main/test/no-side-effects.test.ts) checks this in the source.

## Made with Pinertia

Your game runs on Pinertia? The [brand page](https://github.com/XIDA/pinertia/blob/main/docs/brand.md) has a badge for it, and the logo and the icon.

## Contributing

See [CONTRIBUTING.md](https://github.com/XIDA/pinertia/blob/main/CONTRIBUTING.md). Report a security problem as [SECURITY.md](https://github.com/XIDA/pinertia/blob/main/SECURITY.md) says.

## License

[MIT](LICENSE)
