# Translating the homepage

One file for each language, and `en.json` is the source. The whole homepage is here: what the build writes into the page, and in `table` what the tables say in the browser. The documentation stays in English, and links to it say `EN`.

## How to change a text

1. Change `en.json` only. A new text also needs its place in `src/components/Home.astro` or in `src/table`.
2. `npx whisper-i18n todo` lists what each language needs now.
3. Write the translations into a file outside of this folder, `{ "de": { "hero.slogan": "…" } }`, and run `npx whisper-i18n apply <file>`. If a translation still fits, `npx whisper-i18n keep <key>` says so.
4. `npm run check:locales`, `npm test`, and then a look at the page in that language, also on a phone.

`whisper-i18n.lock` remembers from which English text each translation was made. Commit it. A new language is one more file here, one line in `src/languages.ts`, and one row in the tables below.

## Who reads it

People who write games, on their first visit. They know a frame, a wall, and a package manager. They do not have to know pinball or physics. The page speaks calmly and exactly, as somebody who shows a machine that they built.

- Translate what a sentence says, not its words. Simple words, short sentences, and nothing that sounds like an advertisement.
- **Never claim more than the English text.** It does not say "never", "guaranteed", or "fastest". Limits stay as clear as they are.
- The text stands beside a table that moves, on a phone, too. Shorter is better. Buttons, the names in the bar, the line under the logo, the goal, and `hero.tap` have the least room. On a phone on its side, the last two stand beside the flippers, and there they need one line each. If they need more, all of the text moves below the table, and the command with it.
- In some languages, a "ball game" is soccer. Then the line under the logo says that the balls are fast.
- A line on a table is the path of a ball, and not a ball.
- The words on a button are the same wherever the page names it. `balls.text` takes them from the button itself.

## What stays as it is

- Pinertia, GitHub, TypeScript, JavaScript, Node, npm, gzip, API, MIT, commands, names of files, and code.
- Everything in `{braces}`, the tags `<a>` and `<span …>`, and `Space` on the picture of a key.
- What the engine itself says, in `features.errorsValue`. It speaks English.
- The units ms, s, mm, m/s, and kB, which are "ko" in French. The page writes each number as the language does it, so never type a decimal point.
- Before a unit stands a space that does not break, U+00A0, and French has a narrow one, U+202F. In the files, both look like any other space. A test finds an ordinary one before a unit.
- A value can be any number, and its last digit is not known. So no ending and no particle hangs on it, above all in Turkish and Korean.

## The slogan

"A ball in motion stays in play." is Newton's first law, "an object in motion stays in motion", with the end of pinball: a ball in play is a ball that is not lost. The name has the same two parts, pinball and inertia. A translation starts as the law is said in that language, and ends in pinball.

| Language | Slogan |
| --- | --- |
| Spanish | Una bola en movimiento permanece en juego. |
| Simplified Chinese | 动者恒动，球仍在场。 |
| Brazilian Portuguese | Uma bola em movimento permanece em jogo. |
| Japanese | 動くボールは、インプレーのまま。 |
| German | Eine Kugel in Bewegung bleibt im Spiel. |
| French | Une bille en mouvement reste en jeu. |
| Korean | 움직이는 공은 계속 살아 있다. |
| Turkish | Hareket eden top oyunda kalır. |
| Indonesian | Bola yang bergerak tetap dalam permainan. |

## Words

The words of players and of programmers, and the same one in each place. "Step" is a step of the engine, and "frame" is a picture on the screen: keep them apart.

| | ball | flipper | bumper, plunger | table | frame | step | press |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Spanish | bola | flipper | bumper, lanzador | mesa | fotograma | paso | pulsación |
| Simplified Chinese | 球 | 挡板 | 缓冲器, 发射杆 | 球台 | 帧 | 步 | 按下, 按键 |
| Brazilian Portuguese | bola | flipper | bumper, lançador | mesa | quadro | passo | toque |
| Japanese | ボール | フリッパー | バンパー, プランジャー | 台 | フレーム | ステップ | 押す |
| German | Kugel | Flipperfinger, Finger | Bumper, Plunger | Tisch | Bild | Schritt | Druck, drücken |
| French | bille | batteur | bumper, lance-bille | table | image | pas | appui |
| Korean | 공 | 플리퍼 | 범퍼, 플런저 | 테이블 | 프레임 | 스텝 | 입력, 누르다 |
| Turkish | top | flipper | bumper, fırlatıcı | masa | kare | adım | basış |
| Indonesian | bola | flipper | bumper, pelontar | meja | frame | langkah | menekan, ditekan |

## Languages

| Language | How it speaks to the reader | Decided here |
| --- | --- | --- |
| Spanish | tú | For Spain and America alike, so no word that only one of them uses. "Looping", because "bucle" is one of programmers. A wall "detiene" a ball, because "para" is also "for" |
| Simplified Chinese | without a pronoun, 你 where one is needed | "弹球" is what shops call these games, and the machine is a "弹球台". A space between Chinese and Latin letters or digits. All readers of Chinese get this page |
| Brazilian Portuguese | você | "O Pinertia". "Jogos com bolas", because a "jogo de bola" is soccer. All readers of Portuguese get this page |
| Japanese | です and ます | No space between Japanese and Latin letters. The goal and the hints are short requests |
| German | du | "Flipper" is the whole machine, so the lever is a "Flipperfinger". Only the buttons and keys for left and right say "Linker Flipper" and "Rechter Flipper": two long ones do not fit side by side on a phone |
| French | vous | "Flipper" is the whole machine, so the lever is a "batteur". Narrow spaces before `?`, `!`, and `%`, and inside of « » |
| Korean | 합니다, and 하세요 for a request | "핀볼 등", because pinball is one of these games. The slogan is a law, so it ends in 다 |
| Turkish | siz | "Pinball" is what shops call these games, and "tilt" is an older name. The percent sign stands before its number: `%{percent}`. No ending on "flipper", so that nobody has to choose one |
| Indonesian | Anda | "Game" is what the reader makes, and "permainan" is what one plays. "Game bola" is soccer, so the line says "game lain dengan bola cepat". A road is a "trek", and the path of a ball is a "lintasan". "Tekanan" is pressure, so a press is a verb |

Words that are the same as in English, such as "Timing" in German, stand in `SAME` of `test/languages.test.ts`. Any other text that is still in English makes that test fail.
