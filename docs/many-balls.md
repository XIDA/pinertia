# Many balls

What one step of 1/240 s costs, in µs: the mean, and in brackets the slowest of 100 steps. At 60 frames a second, a frame has four steps, and 16,667 µs for all that a game does.

Measured in Node on one desktop computer that also did other work, so a difference of less than 10% means nothing. A phone takes several times as long.

What makes many balls cheap costs one ball a little: with a pause before each frame, as in a real game, its step takes 1 to 2% longer than in 0.14.0. That was measured on its own, with both versions in turns.

## Spread out

The balls roll on a table that leans, and hit each other and the walls.

| Balls | 0.12.0 | 0.14.0 | After 0.14.0 |
|---|---|---|---|
| 1 | 3.5 (15) | 3.6 (14) | 3.7 (17) |
| 6 | 12.8 (40) | 11.1 (41) | 11.8 (40) |
| 40 | 69.6 (123) | 61.9 (100) | 52.7 (108) |
| 100 | 257 (338) | 206 (262) | 149 (200) |
| 300 | 1,817 (2,546) | 1,290 (1,528) | 692 (769) |
| 1,000 | 17,238 (19,540) | 11,819 (13,502) | 4,282 (5,249) |

## Among 30 flippers

| Balls | 0.12.0 | 0.14.0 | After 0.14.0 |
|---|---|---|---|
| 1 | 17.3 (30) | 17.7 (34) | 15.8 (38) |
| 6 | 44.0 (93) | 35.4 (79) | 34.0 (77) |
| 40 | 414 (912) | 250 (394) | 215 (381) |
| 100 | 1,354 (2,470) | 773 (1,198) | 582 (957) |
| 300 | 7,063 (9,952) | 3,767 (5,325) | 2,503 (3,376) |
| 1,000 | 28,488 (45,040) | 19,672 (29,208) | 8,473 (14,439) |

## In 2D

The same room with the same balls, all three in one run of `node bench/many-2d.ts`. All balls get a push of up to 1 m/s four times in a second. The room grows with the number of balls.

| Balls | 3D, on a floor | 2D, from above | 2D, from the side |
|---|---|---|---|
| 1 | 8.3 (29) | 4.4 (17) | 6.3 (19) |
| 6 | 14.1 (34) | 4.3 (11) | 7.0 (30) |
| 40 | 47.8 (81) | 23.0 (44) | 65.1 (204) |
| 100 | 94.8 (135) | 41.0 (70) | 1,188 (4,822) |
| 300 | 360 (517) | 204 (295) | 25,826 (60,677) |
| 1,000 | 3,040 (4,376) | 1,582 (2,325) | not measured |

From above, a step takes about half the time, because no ball touches a floor. From the side, all balls fall on one heap, and each push shakes it. So this is a pile, and it costs as much as one in 3D.

## In a pile

A pile that lies still, only the mean:

| Balls | 0.12.0 | 0.14.0 | After 0.14.0 |
|---|---|---|---|
| 1 | 2.8 | 2.9 | 3.0 |
| 6 | 13.9 | 13.0 | 13.6 |
| 40 | 65.0 | 39.2 | 38.0 |
| 100 | 343 | 111 | 111 |

A pile that falls together:

| Balls | 0.12.0 | 0.14.0 | After 0.14.0 |
|---|---|---|---|
| 6 | 51.4 (186) | 51.0 (182) | 53.8 (161) |
| 40 | 757 (3,007) | 485 (2,196) | 485 (2,042) |
| 100 | 15,281 (40,505) | 5,502 (27,238) | 5,355 (26,175) |
| 300 | not measured | 120,896 (191,412) | 115,270 (185,459) |

A pile is what costs most: each push goes on to all balls that touch, and is solved again until all of them agree. So 300 balls that fall on one heap are far too slow for a game today, and 300 that roll are not.
