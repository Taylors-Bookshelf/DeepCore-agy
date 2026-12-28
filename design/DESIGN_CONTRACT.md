# Deepcore Blocks design contract

The look is **one lit pixel mine**. Rock, timber, iron, brass and leather are drawn pixel by pixel in code and lit by the same lanterns, so every screen looks like part of one place. This file says what must stay true. The numbers live in `design/tokens.json` and `src/styles/tokens.css`, and `npm run lint:ds` keeps them in step.

## The picture

- **One pixel grid.** `--u` is one art pixel in CSS pixels (a phone is 295 across). Every size, gap and edge is a whole number of them. No blur, no rounded corners, no smooth gradients, no photos or soft paintings, no vector icons.
- **Materials, then light.** `src/ui/px/engine.js` lays down materials with a slope and a tone, then lights the whole scene at once. `parts.js` has the pieces (planks, plates, panels, buttons). Shading uses an ordered dither.
- **Rock changes with the layer; the build does not.** Each layer has its own rock colours. Timber, iron and brass stay the same everywhere.
- **Daylight above, lanterns below.** Home and the top of the map show the camp in the forest (`camp_scene.png`, the owner's picture: do not redraw or replace it). Everything under the turf is ground.
- **Map tunnels are dug out of the rock.** No timber frames, ladders or carts in them.
- **Empty board squares are dark holes.** Bright texture belongs to blocks and finds only.

## Parts

| Part | Used for | Where it is painted |
|---|---|---|
| Slate in a timber frame with iron corners | Every card and pop-up | `data-skin="panel"` |
| Timber | Buttons, signs, places | `.px-btn`, `data-skin="sign"` |
| Brass | The one main button, and things that were earned | `.px-btn-gold` |
| Leather | The belt | `data-loop="loaded / empty / sewn"` |
| Dark wells | Counts, prices, Next and Then | `data-skin="well"` |

- `src/ui/px/skins.js` paints these to fit their element and repaints when its size or state changes. Styles only place things.
- One gold button per screen or card. The chosen tab is pressed in with a gold line under it.
- Loaded belt loops have a gold rim and are bigger than empty ones, so what you carry reads at a glance.
- Every cost shows what you have and what it needs, with a bar: orange while filling, green when met.
- A button that cannot be used yet says what is missing and leads there.

## Words and lettering

- Two letterings of our own, made by `tools/make-font.mjs`: Deepcore Text for reading, Deepcore Sign for names and numbers. Both have a dark edge so they read on any material. The logo is drawn, not typed.
- Sentence case. Plain words. Names of layers, tools and items keep their capitals.
- Every readable size scales with `--ts` (Larger text).

## How it behaves

- **A tap explains, it never spends.** Tapping a belt item opens one small card. Equipment is used only by dragging it onto the board, a potion only by its `Drink!` button.
- **The cart holds the haul.** Mined ore flies to the cart, never to the stores at the top. Tapping the cart lists what is in it, one row of pictures and numbers, and from the first star offers the way to camp.
- **The cart is the progress bar.** It stands right under a star at the moment that star is earned and lights it. Its load grows with the stars: loose pieces, a mound near the second, a heap near the third. Each star has its points above it; the score and the streak are on the rock above the tray.
- **Breaking has three beats:** a snap of cracks (under 0.15 s, however many lines go), rubble that falls and fades, then ore to the cart. Gems swell and sparkle before they fly. The move is already saved and the next piece can be dragged throughout.
- **More lines hit harder.** Every extra line means more and faster rubble, a bigger shake, a wave through the blocks still standing, more dust and a deeper sound. It never means a wait: no freeze and no longer cracks. Only tools may hold the picture for a blink.
- **Tools have a wait, a hit and an aftermath** (`src/ui/gear.js`). The board goes dark around what the tool will take, the tool is seen doing its work, and the board is free again within about 1.5 s. The one exception to "always playable": pieces wait until the tool has gone off.
- **Sound lands on the picture.** The tune of a clear plays when the rock breaks, not when the piece is put down, and each move gets one tune: the biggest one. All sounds are played through `soundAt` on the same clock.
- **The first DeepCore's sounds are the reference.** `tests/sounds.json` holds their loudness; `npm run test:sounds` fails if one drifts.
- **Rotate** turns one tray piece 90° clockwise for one full charge. The buttons glow when it is ready. A piece that would look exactly the same afterwards stays grey; one whose ore would move can turn.
- **Paying with points.** A Rotate that is not charged costs 150 points and a hint costs 100. One tap opens a card with the price, the button on it pays. Points that earned a star can never be spent. A hint is ready 15 seconds after each placement, and the Hint button counts down to it.
- **Sticky Fingers** (Bag of Cheesy Puffs): the board splits into chunks of up to five blocks and one can be moved. The bag is used up only once a chunk has moved. One bag a board. Lines finished this way score, the only equipment that does.
- **Fossils** are chiselled out with three taps and join one of the eight skeletons in Fossil finds, on the home screen. The piece and its bone are saved before the first tap. `src/ui/px/fossils.js` paints them: bone when found, a dark print when missing, greyed when not begun. `src/fossils.js` holds the facts, each from the museum or survey it names; do not add one without a source. A finished skeleton pays one streak chest, once.
- **The daily dig** follows from the date alone (`src/daily.js`): the same rock and the same 30 pieces for everyone. It is scored out of 1,000, the share of a perfect dig, and every board in `src/digs.js` can be cleared to the last block (`tests/digs.txt` holds the moves). One ore for each weekday. The kind of rock follows the streak, for looks only. Nothing from camp counts there. The first try is the one kept, later tries are practice. It has its own save and never touches the board left on the map.
- **Streak chests** (`src/rewards.js`) come on days 3, 7, 14 and 20, then every 10. Every daily game keeps its own streak on this one ladder, and the card shows all of it before you start. No branches or bone inside.
- **Daily puzzles** (`src/puzzles.js`, `src/games/`, `src/ui/puzzles.js`) are four small games, each the same for everyone on a given day. Each is played on a field of 272 by 400 art pixels; the scene round it is painted to the edges of the screen, so a big screen never changes the puzzle. A puzzle keeps its rules apart from its picture, so a test can play it. The first go that is finished counts for the streak; leaving half way counts for nothing. What is found in a puzzle never goes to camp. The card shows what each star takes, and every chest, before you play.
- **Tray pieces are always drawn at one block size**, with room for the longest piece.
- **A chest is opened by the player.** It drops in, shines and waits for a tap; points, results and a cave-in wait behind it. What is inside is saved before it lands.
- **Results are short:** hanging stars with their points, the score, one row of what was mined, `Next`. The score is what was earned on the board; there are no bonuses on top.
- **Stars are pictures, never typed characters.** On brass they sit in a dark inset.
- **The map never spoils.** The next few boards show as nameless dotted stops; deeper layers say "Unexplored". The Prism Key is a dark shape until Magmastone and is shown in The Crust.
- Motion moves in steps, like everything else here.

## Layout

- `src/ui/px/view.js` works out every place on the board screen in art pixels, and the painter uses the same numbers, so art and controls cannot drift apart.
- Touch targets are at least 44 × 44 px (`--tap-min`), also where the painted part is smaller.
- Respect the safe areas. `--safe-top` and `--safe-bottom` are the only places the insets are read.
- **No `position: fixed`** outside dialogs. Layers are `absolute` inside a page that cannot scroll, so turning an iPhone cannot shift touches.
- `:focus-visible` only. Reduce motion stops every animation.
- Painted rooms are kept in memory (`room()`), so coming back to a screen costs nothing.

## Tokens and versions

- Colours and `z-index` values belong in the tokens. The lint counts what is left in `src/styles.css`, and that count may only go down.
- Every script, picture and font the game uses must be in the offline list in `sw.js`.
- Version text comes from `CONFIG.displayVersion`. Keep `agy` out of anything the player sees.
