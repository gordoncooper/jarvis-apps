# Making more of it

What the arcade should look like, what a shipped game has to be, and what makes the files that are made. Paths and commands are from `arcade/src/`.

## The look: a cabinet workshop

- **Every game is a real thing.** A plywood cabinet, cut, painted and lettered for that game alone, from its own nine colours. Biscuit, a small robot in a paper hat, builds them. Every screen is a place in his workshop: the shelf is the shop floor, ordering is a work order on his desk, a build is his bench, scores are pencilled on the door frame like children's heights.
- **Whoever has seen it once can describe it a week later.** No rows of equal cards, no centred box with a gradient, no glowing grids or scanlines, no emoji for icons. It's warm, a bit funny, and works for a nine-year-old and a grandparent.
- **It's honest.** A build shows only what the server knows. When the model is silent, the page shows the time and how long the last few took, and Biscuit sips his tea. Nothing pretends to be progress.
- **The big screen is its own layout,** seen from a sofa and worked with arrows or a gamepad. A phone gets thumbs, 44 pixels to press, and nothing that needs a hover.
- **Three fonts:** Shrikhand for the brand, Chicle for signs and everything in a game, Jost for reading.
- **Copy** is short, plain and kind, in sentence case. When something breaks it says what happened, and that it isn't the player's fault.
- **Titles, names and requests are other people's words.** They reach the page through `dom.js`, which escapes them, and never as markup.
- **60 frames a second on a middling phone:** move and fade, no big blurs, and only the cabinets in view exist.

## A shipped game

It has two jobs: people play it twice, and the model learns from its code.

- A stranger gets it in five seconds. The first 10 to 15 are easy, then it gets harder; a decent go lasts one to three minutes.
- **There's a skill in it.** A player who knows the game scores at least ten times what random input does. Show it with a player in `tools/pilots/`.
- One twist worth telling someone about: a risk, a chain, a near miss. No unfair deaths, no way to stall, no dead time.
- Every action is answered with a sound and something moving. One hero, clear foes, colours by job.
- It's ours: no known game's name, characters or look.
- **The code is the lesson.** 110 to 200 lines, only words from `src/kit/kit.md`, plain names, numbers that tune the feel named at the top. The first line says what it shows, starting `// It shows `, and is read to the model before the code.
- Judge it by playing: `rig.mjs` for the feel, `try.mjs` for the check, the robot and the pictures.

## What makes what

| File | Made by |
| --- | --- |
| `src/games/<id>.jpg` and `.json`, the recordings on the cabinets | `node tools/try.mjs src/games/<id>.js --pilot tools/pilots/<id>.js --reel src/games/<id>` |
| `src/web/icon.png`, `../picture.webp` | `node tools/pictures.mjs` |
| `src/vendor/`, `src/web/fonts/` | `tools/vendor.sh` |
| `../deploy/bundle/`, `../deploy/kustomization.yaml` | `python3 ci/pack arcade`, from the repository's root |

The sprites in `src/kit/sprites.js` are drawn by hand, as paths in a box of 100 by 100, back to front, in the palette's colours.
