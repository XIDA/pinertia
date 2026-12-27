# Design of the website

Why the site looks and behaves as it does, and how it was made. Read this before you change something that a visitor sees. How to build it, and which file does what, stands in the [README](README.md).

A decision may change when there is a better reason than the one beside it. Then change this page in the same commit. `test/design.test.ts` checks the files, colors, headings, and fixed texts named here. It does not check the rest.

## The idea

- **The page is the table.** The floor of the table is the page itself. A ball rolls over real text, and its shadow falls on real words.
- **Show it, do not say it.** Each heading is a claim, and the table beside it lets the visitor try to break it. Nothing is a video: the engine of the same commit runs in the browser, and the sentences about a result are made from its numbers.
- **A drawing office, not an arcade.** Ink on paper, thin lines, and one warm color. Pinball mostly comes dark and with neon. This engine is about precision, so its page looks like a technical drawing that came to life.
- **Words first.** All words are plain HTML. They are there at once, a search engine reads them, and they are true without a script. The 3D picture comes on top when the browser has time.

## What each change must keep

| Rule | Why |
| --- | --- |
| The tables run the real engine from `../src`, and use only what the package exports, as a game does. No copy, no recording, and no ball that only looks like physics | The site is there to show the engine. A faked part would make all others worthless |
| The engine works out each result, when the site is built or in the browser. A typed number needs a test (`test/words.test.ts`), or a measurement that is named here | Numbers grow old, and visitors check them |
| If something is drawn slower, thicker, or simpler than it is, the page says so | Same reason. The wall station names both of its factors |
| Coral only for what moves, kicks, or can be pressed, and for the line that belongs to the visitor | It tells without words where to look and what to touch. If everything is coral, nothing is. The lines of the debug drawing are blue, because they must be seen on coral, too |
| A finger that swipes scrolls the page, wherever it starts. Only an example that somebody has started takes all touches. The tables take only the keys ←, →, A, D, and Space. Where no demo is in sight, Space scrolls, and the other keys that scroll always do | Nobody may be trapped by a game that they did not ask for |
| With "reduce motion", nothing moves by itself. One button, the same at each demo, stops everything for everybody, and it stays stopped until somebody presses it again | Some people get sick from it |
| A table plays by itself until somebody touches it, and then it is theirs. No value under a hand changes, and no shot that somebody made is replaced by one that they did not make. While the table plays itself, it says so | The page shows what one can do. It must never look as if the visitor did what the page did |
| A slow device gets a simpler picture, never another game | The same shot must be the same everywhere |
| Nothing comes from another server. No cookies, no trackers | Privacy without a banner, and the site works as long as its own server does |
| Without the engine, the homepage has at most 250 kB after compression in each language, and most of it is Three.js. `npm run check` says how much it is now, and fails above that. The engine has a limit of its own, in `test/size.test.ts`, so neither of the two can hide behind the other. The code of all stations below the first one comes only when the visitor is near them, and that of the debug drawing with the first press of its button. Both count apart, with at most 20 kB. About 80 kB come first, with all words and a drawing of the first table. The rest follows when the browser has time. The letters of Turkish that English does not have come on top, with 30 kB | It has to open on a phone, and the words must be there before the picture. The languages cost about 5 kB in each page: the menu, the links between ten pages, and the part that puts numbers into sentences. Each visitor gets the texts of one language. The lines that the build draws have no point that nobody sees, which saves 12 kB. A new station that does not fit loads its code when the visitor comes near, as all below the first one do, or takes the place of another one. All of them share one file with Three.js, because in two pieces it is 4 kB larger |
| Each word of the homepage stands in `src/locales`, and each language has all of them | A page that is half in English looks broken, and a word in a script is one that nobody translates. The tests find both |
| Each fact has one source | See [The documentation](#the-documentation) |

## How it looks

**Colors.** Coral and ink came from the logo. The homepage takes its colors from `src/styles/home.css`, and the canvas reads them there. Dark mode is the same scene with paper and ink exchanged, not a second design. The homepage and the documentation share one choice of light or dark.

**To change the accent**, change all of these, and then take the pictures again. The test finds most of them:

- `--coral`, `--coral-side`, `--ball`, `--press`, and `--on-press` in `src/styles/home.css`, light and dark. `--press` needs at least 4.5 to 1 on `--paper`.
- The accents and the Play button in `src/styles/docs.css`, and `public/favicon.svg`.
- Both logos in `docs/`, and in `src/components/Home.astro` the two lines that exchange the colors of the logo.
- The examples have their own colors, because each of them is one file.

| Name | Light | Dark | For |
| --- | --- | --- | --- |
| `--paper` | `#f1f4f8` | `#10151c` | The page |
| `--ink` | `#17202b` | `#f1f4f8` | Words, and the letters of the logo |
| `--coral` | `#e2492f` | `#ff6b4a` | What moves or kicks. With 3.6 to 1 on light paper, it is too weak for small words |
| `--press` | `#c23a22` | `#ff6b4a` | The same meaning for words, links, and buttons: 4.9 to 1 |
| `--soft` | `#4a596c` | `#a7b3c2` | Words that come second: hints, legends, the footer |
| `--rail` | `#7c8a9d` | `#5b6a7d` | What stands still: rails, lanes, the loop, and the track of a slider |
| `--line` | `#c4cdd8` | `#2f3b49` | Edges |
| `--debug` | `#1457d9` | `#6fb1ff` | Only the debug drawing: all shapes |

**Type.** Atkinson Hyperlegible Next for words, and its Mono for code, values, and keys. It was made so that similar letters cannot be mixed up, it has a character of its own, and its license is open. It has no letters for Chinese, Japanese, and Korean. Those come from the system of the visitor, because a font for one of them is larger than the whole page. Latin letters and digits stay in our own. Bold is for headings, results, and values. Sizes grow with the window, and on a very large screen the whole page grows.

**Space.** Much paper, few boxes. No feature cards, no pictures of people, no glass, no glow, no gradients. The only icons are the mark of the site, that of GitHub, and those of six buttons that everybody knows: languages, pause, light or dark, the code, copy, and three dots for the menu. A seventh one is not known, so it is a drawing of what one sees: a ball on the floor, with the arrow of its speed. Edges are thin lines, and corners are hardly round. The only shadows are those of the tables, because there they say how high something stands.

**The bar** is one line at the top of the whole page, in each language and at every width, and it is there to find a place. At its left end stands the mark of the site, which leads back to the top. On the first screen of a phone it is not there, because the logo stands below it. Then come the parts of the page, and a coral line slides to the one that one sees. On the right stand only the version of the engine, small and pale, the documentation, and the three dots of the menu. There is no line between things there, because the room between them says enough. The version leads to what is new in it. It stands there because somebody who comes back looks for it first, and it is the first thing that goes into the menu when there is little room. It also stands at the end of each page, and in the documentation beside the icons. The site takes it from the engine that it runs, so it is always right. It once had eight more things on the right: the API, the examples, npm, GitHub, the languages, light and dark, the debug drawing, and pause. That was too much to look at. The API and the examples are parts of the documentation, and stand at the side of each of its pages. Whoever wants npm copies the command. The debug drawing and pause act on the demos, so they stand there.

**The menu** is always there, because it has what somebody needs once: the source code, light and dark, and the languages. Its lines are short: "Source code" with the mark of GitHub, "Dark mode", and "Language". On a dark page, it is "Light mode": like its icon, the line says what one press gives. "Theme" said nothing, and "Change between light and dark" was a sentence. Above them stand the links that have no room in the bar now. A thin line stands only between things of another kind: the parts of this page, another place, and what changes the page. A link closes it. Light and dark leaves it open, so one sees what it does. The languages open below their own line, which also names the language of the page, for whoever can read only that word. All of it but the links without room is in the page itself, so it also opens without a script.

A script measures the words of the bar, because they have another width in each language. First the version goes into the menu, then the letters get a little smaller, and only then a link goes there. It runs before the browser paints the bar, so nothing in it jumps when the page comes. Each name has room for its bold form from the start, so where all of them have room, none of them moves while one scrolls. Things go into the menu in a fixed order, so the bar never has holes, also if a short name would still fit. The part that one sees stays longest, then the documentation, and then the parts next to the first one. On the first screen, the documentation stays longest. So in English, a phone of 390 pixels has room for five parts beside it. Without a script, a narrow window shows only the documentation and the menu. A ball that rolls to the part would be a ball that only looks like physics, and dots at the side would have no names.

The mark of GitHub may lead to a repository, in one color and unchanged.

**The two buttons of a demo** are the debug drawing and pause, one component for all of them (`src/components/DemoButtons.astro`). They stand above the upper right corner of its table, where one looks for the buttons of a video, and outside of it, so they never hide a ball. The first screen is all table, so there they stand at the upper right of the words that say how to play. They are the same two buttons everywhere: a press counts for all demos, and all of them say the same. So nobody has to stop eight tables one by one, and what one has stopped stays stopped further down.

**Stations.** Words and controls on one side, the table on the other, and one of them is turned so that the page has a rhythm. Two stations are wide, because a flight and a loop are long. In a window of 1440 x 900, a click in the bar shows a whole station with its controls. On a phone, the order is words, table, controls, so the table is directly above the thumb.

**Camera and light.** The camera looks straight down through a lens that is moved to the side, as in photographs of buildings. So the height 0 is exactly the page, to the pixel, and everything higher leans away and shows its front. A normal camera would tilt the words. The canvas lies above the words and draws no floor, only shadows. So whatever stands on words hides them, and a painted floor would hide the whole page. The light comes from the upper left, always. What lies on top has the plain color of the page's own drawing without any light on it, so letters look printed. Only the sides and the ball get light. The floor of a road is like glass, so one sees a ball under it.

**The ball** is coral with one white stripe. Without the stripe, nobody could see that it turns.

**Lines** mean the same in each station: thick coral is yours or now, thin ink is all others, and dotted is what would have been. They lie in the page under the 3D picture. Only the way through the loop stands in space, because one sees it from the side.

**The logo** is one picture of a game: the ball comes from the last i, flies over the word, and lies in the open bow of the P, ready to be sent out. Each stroke has one thickness and round ends, and that is what a `wall` and an `arc` of the engine are. So the letters are solids, and the swoosh is the way of a new ball. All three dots of the word are there, because without one of them an i reads as an l or a 1. Its first form had the ball on the last i, and the swoosh went the other way. It changed when the P of the icon and the P of the word became the same one. `src/table/logo.ts` has the same numbers as `docs/logo-light.svg` and `docs/logo-dark.svg`: change all three.

**The icon** is that P alone, because the word is far too long for a tab of a browser: `public/favicon.svg`, a P whose bow is open at its foot, as a lane that sends the ball out. The ball lies in the gap, in coral, as in the word. It has one thickness and round ends, as the word has, and at 16 pixels its lines lie on whole pixels. Its first form was open at the right side, with the ball above, and many read an F: without its roof and its right shoulder, a P is two arms and a dot. So 23 more were drawn. All that are open at the side or at the top read as an F, an r, or a b. The outline of the mark was compared with those of about 3,500 known logos, and none was close. That is not a search for trademarks.

**Pictures.** `public/share.png`, for shared links, is the first screen in dark, without its bar and cards, 1280 x 640, with the same room on all four sides. Dark, because the ball and the flippers glow on it, and it stands out in a chat that is light as well as in one that is dark. That is the size that GitHub asks for, and the same file is the picture of the repository there. Apps cut its edges, so all words stand in its middle. The picture says what Pinertia is, and so does the description below it. So the title of a shared homepage is the slogan, and does not say the same a third time. A shared page of the documentation has the name of the engine in its title, because many apps show no other. `public/pictures/` has the examples as they run. They are screenshots, so take them again when their tables or colors change.

**For the games of others.** [docs/brand.md](../docs/brand.md) has the badge "Made with Pinertia", the logo, the icon, and the colors, for whoever wants to show what their game runs on. `build/brand.ts` makes all files of it from the logo and the icon, at each build. So nothing has to be drawn again, and no old copy lies around. The words in the badge are paths, because an `<img>` loads no font. A link to a file saves it: shown alone in a tab, a logo for dark pages is white on white. It asks for nothing and has no rules, only tips: all of it is under the MIT license, as the engine is, and a badge is a thank you.

## The first screen

One sees a table that one can play at once, and reads what it is: name, one line, slogan, how to get it, and a list of the controls.

- **Letters sink when they are hit.** The ball is the dot of the i, so the logo gives its size, and no gap between the letters lets it through. In a trial with 400 balls, 264 got stuck on letters that stay up, 79 on letters that only kick, and none on letters that sink. It also gives the game a goal: hit all eight. The lights over the flippers count them, one for each letter, so no sentence has to.
- **The new ball** leaves the dot of the last i, grows along the swoosh, and lands in the open bow of the P, as in the logo. The engine rolls it there, so it has to start with its spin. The P is a gate: it lies flat in the paper while the ball comes, and stands up around it. Then the ball hops out at the open foot, so one sees at once that the table is 3D. It gets no push to the side: at the edge of a phone, it would fall beside the flippers.
- **The table plays itself until somebody plays.** Without that, the ball was lost after 1.8 seconds, and a visitor saw an empty table. The one who plays is not good on purpose (`src/table/bot.ts`): it misses some balls, but not before it has hit one, and its first shot goes where a letter is, because a visitor looks at the page for a few seconds only. It lets each ball go after 30 seconds, so the way of the new ball comes back, and nobody watches a machine that needs no help. It knows only where the ball is and how fast it falls, and presses the same two flippers as a visitor. Where it plays, the page says "Demo. Your turn!" in the place of the goal, and the keys light up with it, which shows what they do. The space bar has a line of its own, so it lights up alone, and not with the two arrows. A key that lights up keeps its size, or the words beside it would jump.
- **The first press takes over at once,** with the ball that is in play. It never waits for a new one, and the flipper under the hand is the visitor's from the first millisecond. While a button is held, the table moves neither of the two. The letters stand up again, because nobody should win with what the machine has hit. A finger may only want to scroll, so with a finger the turn begins when it goes up, but a letter that its shot has hit until then stays down. After a whole ball without a press, the table plays itself again. A clock would be worse: it would take the flippers from somebody who waits for a ball that is still up.
- **A lost ball rolls under a plate.** The opening below the flippers is one ball high, and there is no hole to look into. The plate has the color of the page and hides the ball, which still rolls there in the engine. When the last bit of it is gone, the next one comes.
- **Text lies beside the flippers**, like the cards on a real table. If there is less room, it gets shorter in steps, and then moves below the table. The controls stay beside the flippers for as long as they fit. Both texts begin at the same height. The keys that stand there always play, also while everything stands, so nothing in the list changes when one presses pause. No language has a layout of its own: the page measures the words, and the same steps work for all. The lights make room for the goal, so it may be longer than in English. On a phone on its side, only the command stays there, and the goal stands with the controls, because it has no room under the lights. Until the table stands, a low screen hides the text that would lie on the line.
- **The main button is the command itself.** One press copies `npm install pinertia`. A button that first opens a box with this command would be one more press for nothing. The same component stands in the part "Get it".
- **Its code opens below it,** and not inside of it: the first screen is a table that fills the window, so whatever grows in it would build another table around a ball that rolls.
- **One sees all of its walls.** A wall leans away from the middle of the picture, so its top is farther out than its foot. `heroLayout` leaves room for that at the bar and at both sides. The front of the plate is higher than the rails, because a ball rolls under it. So the walls beside the plate rise from the height of the rails to that of the front, and all corners meet. Only the picture rises: above each rail of this table, a ball hits a fence that nobody sees, so that it does not hop out.
- **The window is the table.** `heroLayout` in `src/table/hero.ts` makes a table in mm for each size. Two fixed tables would be easier to test, so the tests play it in 23 windows. A bumper stands only where a ball has room on every side. In a gap of its own size, a ball would lie for ever.
- **No points, no sound.** It is a front door and not a game. What the table hits while it plays itself does not count, and winning is told by the lights, which blink, and two words.
- **It goes to sleep** after a minute without any sign of a visitor, as the tables below do, but it plays its last balls to the end. No laptop gets warm for an empty room.
- **It gets more exciting only through what the ball does.** No effect that shows no value of the engine, no solid on words, and no level edge where a ball can lie for ever.

## The overview

Before the stations stands a list of what the engine does. Its heading is only a name, "Features", because that is the word that somebody looks for, and the only heading of the page that is no claim. The line below it says for whom the engine is: "For steel balls, marbles, rubber balls, and more". It names what the engine is made for, and not what it is not made for: that would only grow old with a next version, and nobody comes to read it. The list has twelve lines, because somebody who looks for one thing reads a list, and does not play five tables to find it. Each line has a few words, a value, and a link to the station or to the page of the guide that shows it.

- **A value is a result, not a promise.** The build works out each number from the tables of the stations, a test compares it with them, or the browser finds it. Three come from this visit: what ten balls cost on this device, how fast it played the recorded game, and the last hit on the first screen. Before that, and without a script, words stand in their place that are true everywhere. A line without a number says in a few words what one gets.
- **Each line fits into one,** in every language, in a window from 1280 px on. A value that wraps breaks the rhythm of the whole list. So both of its halves are as short as they can be.
- No icons, no boxes, and no adjectives. A line that has nothing to show does not belong here. The line about 2D says "2D ball games", and what works today, not what comes. The line under the logo names both, "3D and 2D physics engine": what a game shows and what its author writes decides that, even if the engine calculates in 3D. That it is faster for a flat game stands nowhere, because it is not.
- Below the stations stands an honest list: when to use this engine, and when another one.

## The stations

| Heading | What it proves | What the visitor does | What keeps it honest |
| --- | --- | --- | --- |
| One millisecond changes the shot | A press counts at its exact time inside of a step | Rolls a ball and presses, or drags the time | The time comes from the two events of the browser. If the page stood still in between, the try does not count, and the page says it |
| A wall of 0.1 mm stops a ball at 300 m/s | Continuous collision detection | Drags the speed, shoots 1,000 balls | In each window, it starts with a speed at which a look at the end of each step would miss the wall |
| Go back, and the same game plays again | The same calls give the same bits | Drags the time back, presses a flipper there | Each step that plays again is compared in every bit, and counted |
| Start too low, and the ball falls out of the loop | Roads that bend up, and nothing holds the ball | Drags the height of the start | The way is drawn before the ball starts. The page names the height without any loss, too |
| Most of each frame is left for your game | The steps are cheap, also with many balls | Holds the button to add balls until the engine takes half of a frame, or lets them pile up | The time is measured on the device of the visitor. Only before that, and without a script, the page names the one of the README. The slowest four steps in a row stand beside the mean, and a clock that counts too coarsely gives no number. The try ends by the time and not by a number of balls, and says so |
| A flipper is plain data | The API is numbers in an object | Drags three numbers in the code | The code on the page is the one of the first station, and the line shows the whole way of the ball until it leaves the table or lies still |
| Leave out the third number, and it is 2D | The same calls make a 2D world, and a ball does the same in it | Drops balls, and changes between the two worlds while they fall | Both worlds play each ball at the same time, and each place is compared. The page counts them, so the change is no trick of the drawing |

The most surprising claim comes first. The code and 2D come last, because they lead to the documentation.

Each station is built in the same way: a claim as heading, one short paragraph, one main button and a slider, a result in bold, a legend, the table, and its code, which opens below it. The one with many balls has no slider, because its button is held, and the one in 2D has a switch in its place. Only the last two show their code from the start, because the code is what they are about. Build a new one in plain gray first. If its result does not surprise somebody who sees it for the first time, or if another station proves it already, leave it out. It also needs these:

- **Its place:** a section in `src/components/Home.astro` with the same `id` as its entry in `builders` of `src/table/home.ts`, before the station with the code, and a row in the table above.
- **Three files:** the rules without a picture (`src/table/loop.ts`), the picture (`src/table/loop-view.ts`), and the controls (`src/table/loop-station.ts`). So a test in Node can play the rules.
- **It plays by itself, again and again,** while it is the one in the middle of the screen (`src/table/lead.ts`). All others stand still. Each round has another value, so that one sees what the slider does. After a minute without any sign of a visitor, it rests.
- **Then it is the visitor's.** After the first touch, each round shows their own value. While a hand is on the slider, nothing starts.
- **A click anywhere on the table does the same as its main button,** and a little of the paper around it counts, too. The button stays, because it says so.
- **What the show says is short.** The full sentence comes only for what the visitor did.
- **Its code is the file that runs:** `src/components/Source.astro` cuts it between two marks, so it cannot grow old.
- **It is built when the visitor comes near**, long work in small pieces, and rests when it is out of sight. All below the first one have their code in files of their own. If that does not come, its lines and its sentence are there.
- **Its first result and its lines are made at the build**, so it says something true without a script. Only a time cannot come from there, because it belongs to a device. There, the page quotes the README.
- **A table that can take much time** says so (`isHeavy` in `src/table/clock.ts`), so that nobody makes the pictures of all tables simpler for it. It has a limit for each frame, and ends by itself.
- **It says only what the ball did.** Its test plays a second time, measures on its own, and compares that with the sentence, over the whole slider.

**The station in 2D** has more decisions than one sees:

- It is seen from the side, with pegs, because that is what a 2D game with balls mostly looks like, and because no other station shows it. A table seen from above would look like the first station, and there a ball in 3D also rolls on its floor, which it does not have in 2D.
- It starts in 3D and sinks into the paper once, while the balls go on. So one sees that nothing else changes. It does not go back and forth by itself: the switch is there for that. With "reduce motion", it lies flat from the start.
- In the code, the numbers that go away are struck out and keep their place, so nothing jumps, and one sees what is left out. In 3D they are in the color of what one can press, and a reader for the screen does not say them in 2D.
- A ball there turns only as a clock does, so it has a hand from its middle to its edge. A white bar through all of a red disc is the sign for "no entry".
- A ball never starts exactly above the middle of a peg. There, the last digit would decide on which side it falls.
- The text says that there are two worlds. Else somebody would think that a world can change its kind while it runs.
- Nowhere does it say that 2D is faster for its two numbers.

## The debug drawing

One button at each demo shows what the engine knows, on all tables at once: first the table with its lines, then only the lines, and then the table again. The lines come from `pinertia/debug`, which any game can use, and the page only draws them.

- **One button, and no window with settings.** Its picture is what one sees now. Its name says it in words, and after a press, so does a note, with the meaning of the arrow, the dot, and the dashed line. The note hangs below the button, or above it where there is less room below. In a small window it stands at the lower edge, because at the top it would lie on the table. It goes away as soon as somebody goes on: with a touch, a key, or the wheel. A click goes through it.
- **The lines lie exactly on the picture,** also between two steps. A test draws 300 frames of each table that fall between steps, and compares the middle of each ball, and also a flipper that goes up. While the table in 2D sinks, its lines sink with it.
- **One color for all shapes, so one sees them at once.** Lines that stand and lines that move differ in their width. The color of a press is for hits, and ink for speeds and hinges. Each line has an edge in the color of the page, so one sees it on coral and on a shadow. Its width is the same in pixels everywhere, because it is no part of the table.
- **Little is left out, and nothing is made nicer.** There are no lines for the floor, which is the page itself, and for the high walls that nobody sees and that only keep the balls on their table: they would cross out the words around it. With more than 60 balls, each one gets only one circle, and there are no speeds and no hits. Some letters of the logo look dense, because they are made of many short pieces. That is how they are, and it shows what a curve costs.
- **At the wall,** the lines show the real 0.1 mm, inside of the picture that is 16 times as thick. That flight is over in a few steps and is shown much slower. So its lines come from a second world with a wall of the same thickness and the ball where one sees it. They have no speed: at 50 m/s, its arrow would be longer than the lane.
- **The path of a ball, and what it had to hit, stay** in all views, because they are results and not a part of the picture. In the loop, the path lies above the lines, or they would hide it on the ramps.
- **The words win.** The arrow of a fast ball can be longer than the way to the next button. There it goes under the words.
- **It goes on when everything stands.** Then one can study it best.
- The choice stays when somebody goes to another page and back, as pause does. If the code does not come, the note says so.

## Touch, keys, and readers

- A press counts from the time in the event, not from the moment when the browser tells of it.
- A swipe that starts on a button or a table is no press, and takes back what it began. A button that goes on while it is held waits a moment for that swipe.
- A button says what came of a press, also when it did not work. If the browser does not let the page copy, the words are marked, and the page says so.
- Several keys and fingers can hold one flipper. It goes down when the last one lets go, and also when the window loses the focus.
- The keys belong to the table that plays now. After a drag, a slider gives the arrow keys back. While everything stands, the letters further down are off, because somebody who speaks to the computer may type them by accident. The first screen names its keys, so there they always play.
- The space bar presses the main button of the demo that one sees, the only filled one, and on the first screen it moves both flippers. It counts from the time of its press, and holds what a finger can hold. A button that somebody has only clicked does not keep it, but one that the keyboard has reached does. A station names its button as `main`.
- A press while everything is stopped plays only what it asks for.
- A link to another server opens in a new tab, and says so to a reader for the screen. The build adds both (`build/outside.ts`), so nobody can forget it.
- One button changes between light and dark, everywhere the same. It starts with what the system says, and follows it until somebody presses it.
- A slider and its table stay where they are while somebody drags. Each value has the room of its longest text from the start. So has a button whose word changes, and the result above a button that somebody holds.
- A reader for the screen hears a result after a press, but not for each step of a slider. The canvas is hidden from it, and the table of each station has a description.
- On the first screen, two fingers do not zoom, because two thumbs play there. Everywhere else, they do.
- Text at 200%, high contrast, a window of 320 px, and a page without WebGL or script must all work. If the browser takes the 3D picture away, the page shows its own drawings.

## The documentation

The aim was an API reference that comes from the code, without making the code that a game loads any larger.

- **Comments in `src` are the reference.** They stand mostly on types, which disappear in JavaScript, and the build removes the rest. Editors still show them, because the types keep them. A name or field without a comment stops the build.
- **TypeDoc only reads, and `build/api.ts` lays out.** Its own pages show how TypeScript is built, not what a game needs. Here, each name shows how it is written, one paragraph, and its fields. A type shows its unit, such as `Seconds`. The calls of the world are grouped by task, and each kind of a shape has its own heading. TypeDoc cannot read with the TypeScript of the engine yet, so the website has an older one of its own.
- **Starlight does the rest:** menu, search, dark mode, phones, with little of our own CSS. It was chosen because the homepage can be a plain Astro page beside it, the search is built in, and its pages load little JavaScript. It is still 0.x, so all texts stay outside of it, as plain Markdown and comments. Only `src/content/docs/examples.mdx` is written by hand.
- **The guide is one file**, `docs/guide.md`, because people read it on GitHub and a test runs its code as one program. The site makes a page of each part, and says what a part uses from the ones before it.
- **Drawings are calculated** in `build/drawings.ts` from the same numbers as a solid. Each has the names of the fields on it, and all have one scale. The drawing of the whole table is made from the code of the guide itself, and names its parts.
- **Examples** run as they are in the repository. Each is a picture with a Play button until somebody starts it, because an example takes every touch on it, so somebody who scrolls would be caught. One runs at a time, and the 3D one comes first.
- **Licenses:** whatever a visitor gets that is not our own stands with its text on one page, from `build/licenses.ts`. The imprint and the privacy notice are linked on every page.

**A new page.** A new part of the guide is a `##` in `docs/guide.md`. A new page of the API is an entry in `build/api-pages.ts`. Any other page is a file in `src/content/docs/`, with its name in `sidebar` of `astro.config.mjs`. Never put one into the folders `guide` or `api` there: each build deletes them.

## Languages

The homepage is there in ten languages: English, Spanish, Simplified Chinese, Brazilian Portuguese, Japanese, German, French, Korean, Turkish, and Indonesian. The rest of the site is in English.

- **Why only the homepage.** It is where somebody decides whether to stay. The reference is made from the comments of the code, and changes with each version. Ten old copies of it would be worse than one that is right. A link that leads to an English page says so with a small `EN`, and the imprint, which is in German, with `DE`.
- **Each language has an address of its own,** made at the build, and complete without a script. So a search engine finds it, and a link that somebody shares shows the same words to everybody. Each page names all the others for search engines (`hreflang`), and so does the map of the site.
- **The root is English, and leads a new visitor on.** Before anything is drawn, a small script looks at the languages that the browser prefers, as light and dark follow the system. A search engine asks for no language, so it reads English there. Every other address stays as it is, whatever the browser prefers.
- **A choice counts more than the browser.** It is stored only when somebody chooses in the menu, English too. Whoever comes to the root with the button Back stays there. So does whoever comes from another language of the page, also when the browser stores nothing, because they have just asked for English. Who comes from the documentation gets their own language again.
- **All Chinese leads to Simplified Chinese, and all Portuguese to that of Brazil.** Somebody from Taiwan or Portugal reads them more easily than English, and the languages are one click behind the dots of the bar, and also at the end of the page.
- **The menu shows each language by its own name,** in the order of how many people here will need it. Over them stands "Auto", with the language that it means here, so that nobody has to try it out. It takes back a stored choice, and the browser decides again. Only one line is marked as the current one. No flags: a flag is a country, and Spanish has twenty. The links keep the part of the page that one sees.
- **The tables give the name of a sentence and its values,** not the sentence. So the rules are the same in each language, and a test can read them. Whole sentences are translated, never pieces of them, because the order of words changes. Each number keeps its unit in the same line.
- **The slogan is not translated word for word.** Each language says Newton's law in its own way and ends in pinball. What each word of pinball is called, and how the page speaks to its reader, stands in `src/locales/TRANSLATING.md`.
- **What the translations taught about the English text.** One language after the other stumbled over the same few sentences. A sentence that a translator can misread is not clear in English, either:
  - A line is the path of a ball, and not a ball. Say what the line shows, and of which ball.
  - "The last second" and "the known game" say nothing on their own. Say which second, and which game.
  - A time has a start and an end. Name both.
  - A number in a sentence can be 1. The sentence has to be right then, too.

## Words

- Simple American English and short sentences, as [AGENTS.md](../AGENTS.md) says. A heading is a full claim that one can check.
- Two English texts are fixed, word for word: the slogan "A ball in motion stays in play." and the description in the `package.json` of the engine. The slogan is Newton's law of inertia as pinball, and the name is made of pinball and inertia.
- Limits stand in the open: "that is slow today" about hundreds of balls. The measured times stand in the [README of the engine](../README.md).
- No "never", no "guaranteed", no "fastest", and no numbers against other engines that others cannot repeat. Say what was counted.

## What was left out

| Idea | Why not | What would bring it back |
| --- | --- | --- |
| Points, a table of the best, sparks | Decoration shows no value of the engine | A station that needs one of them for its proof |
| Sound | Put off, not refused: fewer things, done well | A button for it, off at the start, with a loudness that comes from the `speed` of a hit |
| A good robot on the first screen | It would never lose a ball, so nobody would see the way of the new one, or feel that it needs them. The one there plays as somebody who tries | Nothing known |
| A line on the first screen that says for how long the table waits | The first press answers it | Nothing known |
| npm in the bar | Few people look for it, and the first screen has the command. Its logo would also need a permission | Many people ask for it |
| Several balls at once | In a trial, a ball in play made the new one miss its dot in 48 of 185 cases | Balls in play that pass the new one (`ignores`) until it lies as the dot |
| Links and buttons as solids | A raised link hides its own words. In a trial, 200 of 200 balls stayed on a link with a level top | A low, open rim whose top leans or kicks |
| A ramp on the first screen | It would cover the words. The hop of the ball shows the third dimension | A place for it without words below |
| A dark table with metal and enamel | It looks like the pinball pages that are there already, and it hides what is exact | Another idea for the whole page |
| A camera that the visitor turns | Nothing to find on the other side, and it takes the finger away from scrolling | A demo that one cannot understand from above |
| An editor for code on the page | Large, and three sliders say the same | A playground as its own page |
| Thousands of balls at once | The engine is slow there today. The station with the balls shows on each device where it ends, because of the steps or because the frames come too late, and the 1,000 balls at the wall fly one after the other | A faster engine |
| A number of balls that every device can do | It depends on the device, and on how the balls lie. The page would promise what it has not measured | Nothing known |
| A ball that rolls at the wall | It reaches the wall after a few thousandths of a second. In that time, no floor could make it roll. So it slides, and the page says why | Nothing known |
| The bounce of the flipper as a slider | The ball lies on it already when it goes up, so the bounce hardly changes the shot: 121 to 126 mm on the back wall from 0 to 0.6. Its length does: 212 to 50 mm | A shot where the ball comes flying |
| Examples in the documentation that start by themselves | They take every touch, so a page full of them could not be scrolled with a finger | A mode without touch in the examples |
| A key for the debug drawing | D is a flipper, and any other one would be a secret | Nothing known |
| A window with a box for each kind of line | One more thing to learn, and all kinds together are readable | A table with so many lines that one cannot read them |
| An eighth station | Each more makes the others weaker, and the page heavier. The seventh came with the 2D world, which nothing else on the page shows | A proof that no other station gives |
| Balls on two layers, for the station in 2D | It shows one detail of 2D, and not that a whole game can be made with it. The guide shows it | A game that needs it to be understood |
| A button that floats over the page and leads back to the top | The bar is there all the time, except in a very low window, and the mark in it does it | Nothing known |
| All parts of the page in one menu, also where there is room | What one sees is found faster than what one has to open | Nothing known |
| A line that offers the other language, in place of leading there | One more thing to read and to close, on a page whose first screen is a game | Visitors who are led to a language that they do not want |
| Languages that change without a new page | The build could not make them, so nobody would find them, and each visitor would load a script first | Nothing known |
| The documentation in other languages | See [Languages](#languages) | Somebody who keeps one of them up to date |
| 300 m/s as the first speed at the wall | A slower ball shows more of its steps | Nothing known |
| Another flipper for the station with the code | It is the one from the first station on purpose, so the visitor knows it | Nothing known |
| Names of other engines | No fair comparison that anybody can repeat | A measurement on a phone, with its code |
| Another tool for the documentation, or the pages of TypeDoc | See [The documentation](#the-documentation) | Starlight or TypeDoc are not kept up any more |

## How it was made

1. **Two proposals, made apart.** Both had the same brief: the engine, its best scenes, the wishes, and the question of the five most likely ways to end up mediocre. Neither saw the other one.
2. **One decision.** One designer merged them into one plan. The brief had the idea of letters as solids. The first proposal gave the page as a table, letters that sink, the drawing office, and the fan of shots. The second one gave the single millisecond as the center, and a drawing for each shape. Both had a ball that moves at once, a goal, the thin wall, the same game twice, and our own layout for the API, and both cut points. The first one also cut sound, and warned of claims that sound like an advertisement. The second one warned of physics as wallpaper.
3. **An attack on the plan** by both, before any code of the homepage. It removed the extra balls and a robot that plays, and gave most headings. The robot came back in the fourth version.
4. **One hand built it all**, so that it has one voice. The documentation came first, because it has most of the words. Then came the part that could fail: a lens over real words.
5. **Tests play the tables.** On the first screen, a clumsy finger plays 12 minutes in each of 23 windows, and no ball may get stuck. For 12 more seconds, the engine's own judge looks for a ball in a wall. A stuck ball is a fault of the design, not of the test.
6. **Reviews in rounds**, each by two new reviewers who do not know each other. They get the wishes, the decisions, all that was found before, and what was refused. They say how to repeat each fault, where it is, and if they saw it or only read it, and they change nothing. The first version had five rounds, and the second one two. The loop had two, and in its second one only one of the two finished.
7. **Each valid finding gets a repair**, and first a test that fails, wherever a test can see it. A refused one gets its reason, so that nobody finds it again.
8. **A last look by those who know the engine**, before it goes online.

**The second version** began with about 20 wishes for the finished page, and with the rule that each one is challenged before anybody builds it. Two reviewers looked for a better answer to each wish for the page, two others did the same for the documentation, and all four worked apart. One plan came out of it, and two more attacked it. Then it went on as above: one hand, tests, and two rounds of reviews with four new reviewers each. Three things are worth doing again:

- **What seems wrong in a table gets a measurement, not an argument.** "The bounce hardly changes the shot" could have been a fault of the engine. A second solver, which shares no code with it, gave the same shots, so the page got a slider for the length in its place. The same solver found a small fault in the engine that nobody had looked for.
- **A text for a machine gets a test with a machine.** Three readers wrote six small programs each, with nothing but `llms.txt`. With the old file, 9 of the 18 were right, and with the new one 14.
- **A mark is chosen without names.** Those who vote see it small, on light and dark, and do not know who made it.

**The third version** began with 16 wishes: the overview, the station with many balls, the command as the main button, a new mark, and small faults of the first screen. Two reviewers challenged them, apart from each other, and changed much. The overview became a list with values instead of boxes with icons. The balls end by the time that they take, and not by the frames that are left, because the pictures of a slow device are late for other reasons, too. Both chose the mark without knowing who drew which, and both had read the old one as an F.

**The languages** came after that. All words moved out of the page and its scripts first, and a comparison of the finished page before and after showed that no English word had changed. Only then came the translations, each read once more on its own, without the English text beside it. Then came three reviews: two of the texts, and one of the code. After them, ten English sentences and about one translation in eight were changed.

**The fourth version** made the logo and the icon one mark, and the first table plays itself. It began with the wish for the robot that the first plan had refused. So two proposals, made apart, asked how it could stay a front door for visitors: it plays as somebody who tries, says that it is a demo, and hands over the ball that is in play. A script measured its numbers, and the reviewers let it play more than 3,000 balls. The first review found what no picture shows: with a finger, the first shot of a visitor was taken back.

**The fifth version** gave the bar its menu. Each new part of the page and each language had made it longer, and it had four ways to get smaller, one for each kind of window. Below the first screen of a phone, some of it was not there at all. One rule replaced them all, and it measures.

**The sixth version** added the station in 2D, while the 2D world itself was still being built. Two reviewers attacked the plan first. They kept the place, the heading, and the two worlds at once, and changed the rest: the switch went from the code to the controls, the numbers stay in their place, and the table sinks once and not every few seconds. The debug drawing came with it. The wish was a button like pause that goes through three views. So the engine got an entry that gives lines and draws nothing, and the page is its first user.

**The seventh version** took things away. The bar had nine things on its right side. Two of them went to the demos that they act on, three into the menu, and three are gone. The documentation stayed.

The reviews had more than 200 findings, some of them twice. These are the ones that a next change will most likely repeat:

| Fault | Rule |
| --- | --- |
| After a pause, a flipper went up seconds late | A clock that rests forgets its last time |
| At 1,085 ms, the page said that the ball does not arrive, and it did | One rule for the end of a shot, in the words and in the picture |
| On most phones, the wall station opened with a speed that disproved its heading | Test a claim for every width, not only for yours |
| A screen with 30 frames a second lost its shadows | Slow is not the same as late. Try the simpler picture, and go back if it does not help |
| The way back from another page ended at the top | What moves with the window must not hold its place |
| Three examples did not start on the finished site | Check what was built, not only what was written |
| On a phone, the first letter that a visitor hit stood up again when the finger went up | What somebody does counts from the touch on, also when the page knows only later that it was no swipe |
| In seven languages, pause stood alone in a second line, between two widths that nobody had tried | Measure the bar at every width in each language, not at the usual three |
| After a repair, the first table stopped for good after three balls, and every test was green | Let it run for longer than its own sleep, also in a test |
| With a changed engine, the ball of the recorded game met no bumper, and no test failed | A game that the page shows needs a test for how much happens in it, not only for its bits |
| In one size of window, a ball played for ever between a bumper and the round corner above it. The test met it only when another engine gave it other games | Where a ball could stay, a test puts one there and sends it in every direction. Luck finds it too late |
| A test said that nobody can win, but its player had stopped to count as one | A player in a test does all that a press on the page does |
| The flippers lay flat in the first picture, and jumped to their rest | A table is put in its place before it is drawn for the first time, and not only when the browser says that one sees it |
| The way of a ball bends in the open field, and it looked like a fault of the engine. It rolls, and after a wall its old spin grips the floor. An own calculation, with nothing but sliding and rolling, gave the same way within 0.05 mm in 18 pieces of 6 shots | What is right but surprising needs a sentence beside it |
| The first sign for the debug drawing was a ball with an arrow to the upper right. That is the sign for male | Look at a new sign as somebody who does not know what it is for |
| A ball in 2D was a red disc with a white bar through its middle | A sign can also come by chance. Look at each drawing alone, and small |
| The lines of the debug drawing went to their new place at once, and the picture took a second. The test compared only the middles of the balls, and left out their height | A test that compares two pictures compares all that can be different, and also while one becomes the other |
| The bar came with other links than half a second later, when its script ran | What a script decides about the first picture runs before it, and until then its place stays empty |
| The bar got one more button with each version, each with a good reason, until nobody liked to look at it | Before something comes into the bar, ask what goes. What acts on one thing stands at that thing |
| In windows that are nearly square, the line under the logo had 10 px. The script had measured the box of the words, which is as wide as the page | Look at sizes between those of a phone, a tablet, and a screen, too |
| Nobody noticed a win | What the visitor has reached must stay to be seen |
| The speed of the ball at the wall was a slider that seemed to do nothing, because each flight was stretched to the same time | One scale of time for all values, and the page names it |
| 1,000 shots changed only a sentence | Whatever a button starts must be seen on the table |
| The line of a shot stopped at the back wall, and the ball flew on | A line shows the whole way, or says where it ends |
| A slider hardly changed anything, and it looked like a fault of the engine | Measure what each value of a slider does before you build it |
| Pause took a line out of the list of the controls, and the button itself jumped | Press each button, and compare the places of everything before and after |
| While everything stood, the keys looked switched off, and the space bar scrolled the page away | A key that the page names does what the page says, always |
| "Roll your ball" became "Flip!", the button got half as wide, and the second press at the same place missed it | What one presses twice keeps its size and its place |
| Near the limit of the loop, 204 mm did it and 205 mm did not | A number that you choose may not lie in the noise of what it measures. Look at the values on both sides of it |
| The time of ten balls held the first steps after the start, and the balls that were there before | A measurement starts again when that changes what it measures |
| On a clock that counts whole milliseconds, the page said that 98% is left | A number that the clock cannot see is not shown |
| The try ended by itself, and the finger that still pressed started it again | What ends by itself does not listen for a moment |
| The list of features played the tape again and took the game of a visitor away | What belongs to the visitor is never made a second time |
| A button for copying did nothing when the browser refused | Try each button also where it cannot work |
| An icon from a library brought 12 kB of styles with it | Look at the size after each new import |
| The low walls met the higher front of the plate, and it stood out like two ears | Look closely at each place where two solids of different heights meet |
| A phone that was turned measured its texts with the marks of the window before, and the command stood in the wrong place | Before you measure, put everything back. Turn the window there and back, and compare |
| A press that a swipe, a second finger, or the pause cut in half left something behind | `test/hands.test.ts` plays such sequences. Add the new one there first |

## Before a change goes online

- [ ] One sentence says what the change proves or explains. If there is none, leave the change out.
- [ ] The commands in the [README](README.md) all pass: tests, build, types, and check.
- [ ] Look at it in a browser, light and dark: a desktop, a phone on its side and upright, 320 px, 3440 px, and text at 200%.
- [ ] After a change of a text or a size, look at the languages with the longest words and the widest letters, too: German, French, Turkish, and Japanese, also at 320 px.
- [ ] Play it with keys only, with a finger, and with a swipe that starts on each button. Drag each slider to its ends.
- [ ] Look at it with "reduce motion", with high contrast, without WebGL, and without scripts.
- [ ] With a processor slowed 6 times, the frames still come about 60 times a second.
- [ ] Each new sentence is true at the ends of each slider, too. A wrong copy of the model must make a test fail.
- [ ] Something larger, such as a station, gets a round of two new reviewers.

## Open

- If the picture ever slides against the words on a real phone, give each table a canvas of its own, and keep everything else.
- Nobody has tried it on a real phone or with a spoken reader for the screen, only with the browser's simulation. Firefox and WebKit were tried only now and then.
- Nobody who grew up with them has read the nine translations yet, except for tests that count values and find English words. In doubt, a native reader is right.
- The search window of Starlight can lose a letter that somebody types in its first moment. That is a fault of Starlight.
