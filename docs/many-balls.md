# Many balls

What one step of 1/240 s costs, in µs: the mean, and in brackets the slowest of 100 steps. At 60 frames a second, a frame has four steps, and 16,667 µs for all that a game does.

Measured in Node on one desktop computer that also did other work, so a difference of less than 10% means nothing. A phone takes several times as long.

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
