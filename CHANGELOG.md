# Changelog

## 0.1.0

In work, and not released yet. The first version:

- Balls in 3D that roll, spin, bounce, and hit each other, of any weight and with a radius from 0.5 mm on. The moment of each hit is worked out inside of a step.
- Solids from walls, arcs, roads, floors, and blocks, with bounce, rubber, grip, and brakes.
- Roads that bend up and down exactly round: loops, half pipes, ramps, and hills, with a floor that can get wider or narrower on its way. `lineOf` gives the finished line of each road, to draw it. Floors that lean.
- Flippers and gates that balls push back, with presses at an exact time.
- Solids that a game moves: turning, sliding, or anywhere.
- Solids that balls push around.
- Sensors, grounds such as sand and ice, one-way walls, and bumpers.
- Own gravity, forces, held balls, and balls that go through each other.
- Hits with their time, place, and speed.
- Questions: free places, free space, and what is ahead.
- Saves that go on exactly, and recordings that stay valid for the same `behavior`.
- `pinertia/testing`: a judge that finds a ball inside of a solid, for tests of games.

Known limits:

- A road bends exactly round only up and down. To a side, it turns at the points of a `path`. A solid that balls push cannot be where one bends.
- Gravity acts once in each step. A ball that swings between two high walls without any friction loses a third of its height in a minute by that.
- A pushed solid with a `brake` can gain a little energy when it turns around at the border of its area and hits another one in the same
  step: 0.001 J, once in 180 long scenes. `test/pushed-braked.slow.test.ts` plays this scene.
