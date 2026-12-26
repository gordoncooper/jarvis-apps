# How Little Neap is drawn

As a living spot-colour print: four inks on paper, in a browser. Read it before adding a house, a tree or anything else that's seen. The code is `src/web/scene/print/`; `src/web/scene/contract.ts` is what the page asks of it.

## How it works

**Four plates.** Nothing in the town has a colour. Each surface says how much blue, red, yellow and key ink it takes (`inks.ts`), and overprinting makes the rest: green is blue over yellow. A person's `#rrggbb` is separated into the nearest mix of plates, hue first.

**One pass prints it** (`press.ts`). The scene draws to two textures: ink coverage, and who is where. The full-screen pass then:

- pulls the blue, red and yellow plates each a hair out of register against the key;
- draws the key line where the id beside a pixel differs. Ids are baked per object and per face, so there are no doubled outlines, and no normals whose thresholds flicker;
- sees a thin margin of bare paper round people, drawn as geometry behind them. It's why they read against anything.

**Editions.** Dawn, noon, dusk, night and overcast are different inks in the same plates. At dawn and dusk the blue roller carries two inks, so the sea prints coral. Night floods the sheet in deep blue. Windows, lanterns and the lighthouse beam are cut out of it, and unlit outlines turn from black lines to pale cuts.

**Shade** (`glsl.ts`) is cuts measured in metres on the surface. New cuts open between old ones as you come closer, so they keep their width on the page and stay on the wall.

**Paper does the weather.** Snow, fog, foam and lanes are ink left off.

**Movement.** The town is one mesh: roofs, walls, sails, boats, leaves and washing move in its vertex shader. All the people are one skinned mesh, with bones in a small float texture (`figure.ts`, `pose.ts`). Lamplight is a small plan of the town, redrawn on the CPU at night.

**Seeing past things** (`camera.ts`). The eye goes round or over houses, and round or under trees. A tree tells it where its leaves are (`crowns` in `nature.ts`). After planting or building, `node test/spots.mjs` shows someone at every spot.

## What it costs

`test/browser.mjs` measures it, in software. No real graphics card or phone has run it yet, so nobody knows its frame rate.

| | An ordinary frame | When the shadows are drawn afresh |
| --- | --- | --- |
| The whole town | 12 draw calls, 140,000 triangles | 14 and 194,000 |
| Close to people | 14 to 17, and 150,000 to 160,000 | 16 to 19, and 203,000 to 212,000 |

Shadows are drawn afresh when the sun has moved about half a degree, and in every frame while a roof lifts. A pixel takes 9 texture reads by day and 12 on a foggy night. The cheaper printing takes 6 and 8.

When frames run long it steps down: a pixel ratio of 2, then 1.68, 1.41 and 1.25, then the cheaper printing, then 1.05, 0.9 and 0.8. It climbs back when they're quick.

## What's weak

- Compiling the shaders may hold up the first picture on a phone.
- A hat or an umbrella hides a face from above.
- Bicycle and cart wheels are visibly many-sided at the closest zoom.
- With a roof off on a wide screen the lid is small, because the room takes the height.
- The goose, the balloon and the whale cast no shadow.

## The page around it

Flat ink, square corners, 1.5 px key rules. No shadows, blurs or gradients. A panel is a second sheet laid on the first. Shade with ruled lines, not grey.

| | Day | Night |
| --- | --- | --- |
| Sheet | `#f8eed6` | `#161f45` |
| Text and rules | `#1b2536` | `#ece3cc` |
| Accent, one to a panel | `#c93f20` | `#ffd571` |
| Links and labels | `#1a6b84` | `#a9c0dd` |

Bevan is for the masthead, headlines and shop signs, League Gothic for labels, buttons and times, Vollkorn for the paper's text and what people say. The scene letters its signs in Bevan, so that face has to be loaded before `makePrintScene` is called.
