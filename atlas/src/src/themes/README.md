# Themes

A theme is the interface around the world: its arrangement, HTML, buttons, fonts, colors, and the backdrop behind the world. This page is for whoever adds one or changes one. `contract.js` lists every hook, control and piece of data a theme gets; this page says what is a theme's to decide, and how to build, check and ship one.

## The split

| A theme decides | The same in every theme |
|---|---|
| `frame`: which panels there are and where | What stands in the world: models, lights, labels, callouts, badges, load columns, paths |
| `parts`: how each piece is drawn | Which machines, pods, findings and readings there are, and their wording |
| `theme.css` and its fonts | What every control and key does, and what is remembered |
| `backdrop`: the sky, the haze, the resting lines on the ground, the glow under the machines on Hardware | The camera, and how it moves |
| `insets`: how much of each edge its panels cover | The metric scale, path and layer colors: a part gets them and shows them as they are |
| `colors`, `tape`: sparklines and timeline rows | What the timeline holds, and that it can be collapsed |

Data goes one way. `shell/shell.js` reads the cluster, hands a part plain data, puts the HTML it returns into the frame, and catches clicks by `data-` attribute. A theme never reads the world, and nothing outside this folder asks which theme is on.

If a change should show in every theme, it is not a theme's: make it in the shell or the world. If a theme needs data it does not get, add it to the shell and to `contract.js`, and draw it in every theme.

## Hard rules

`test/themes.test.mjs` fails on these:

1. **Nothing is left out.** The frame has every hook and control in `contract.js`, and each part shows every text and action it is given.
2. **One control switches themes:** the badge at the top left (`data-act="themes"`). It appears once.
3. **The stylesheet stays inside.** Every selector starts with `.atlas-<id>`, every `@keyframes` with `atlas-<id>-`, and none names the world's own `.stage`, `.labels`, `.lb`, `.tip` or `.load`.
4. **A theme only draws.** No timers, listeners, storage or requests. It imports from its own folder, `../default/`, `../shared.js` and `../../core/util.js`, nothing else.
5. **`esc()` every text.** Names and messages come from the cluster and must not become HTML.
6. **It brings its own files.** Fonts are `.woff2` in its `fonts/` with their license beside them, because Atlas runs without the internet. A font that two themes use is in `themes/fonts/`, once. The bundle puts all fonts in one folder and a `@font-face` reaches every theme, so a file name is used once, and so is a family and weight. Pictures are small `.avif` files in its `img/`; the bundle puts them inside the stylesheet.
7. **No filters:** no CSS `filter` or `backdrop-filter`, no SVG `<filter>`. Chrome repaints a panel, filters and all, each time a reading in it changes, and a `backdrop-filter` with every frame of the world. After Dark once did this and stalled Chrome. Make glow with `box-shadow` or `text-shadow`, and texture with a small picture.

No test sees these. A reviewer will look for them:

8. **Default stays first and as it is.** Adding a theme changes no other theme's look.
9. **Show what you are given.** Do not filter, rename or add rows. The machine lists and the timeline have the machines and not the switches: the shell decides that.
10. **What a narrow window hides stays reachable** there: elsewhere on the screen, in a `title`, or in a panel that opens.
11. **What needs attention (`statusBtn`) and the timeline's button (`data-fold="timeline"`) always show,** with the panels away and the timeline collapsed too. The one exception is a phone, where an open panel may cover the timeline.
12. **An original look.** No other product's name, logo or trade dress.

## Build one

1. Copy the theme nearest to what you want:

   | | |
   |---|---|
   | `default` | dark, panels floating at both sides |
   | `faceplate` | light, the world framed as a screen, controls below it |
   | `basalt` | warm dark, a few slabs over a world that fills the window |
   | `graphite` | neutral dark, a sidebar, and the machines as a table beside their timeline rows |
   | `slate` | blue gray, an icon rail, a top bar and one panel at the right |
   | `afterdark` | near black, steel plates on posts at both sides, neon, light boxes and lamp boards |

2. Rename the folder, `id`, `name`, and every `.atlas-<id>` in the stylesheet.
3. Add it at the end of `THEMES` in `index.js`, and its stylesheet to `../shell/atlas.css`.
4. Run `./atlas/src/tools/preview.sh` and open <http://127.0.0.1:8000/?source=sample>. Pick the theme from the badge. Edit, reload.
5. Keep what you do not change: `parts: { ...base.parts, ...own }`, and `dialogs` from `default/frame.js`. When a second theme needs the same piece, move it to `shared.js`.

### Layout

The shell puts these classes on the theme's root. They follow Atlas's own width, not the window's, because an app can mount it in a box:

| Class | When |
|---|---|
| `w-lg`, `w-md`, `w-sm` | at most 1380, 1100 and 760 px wide. They add up: a phone has all three |
| `noleft` | the controls are away. A phone starts this way |
| `noright` | nothing is selected, and neither what needs attention nor a lens's details are open. This is the usual state |
| `notimeline` | the timeline is collapsed. It always starts open |

- Give the frame's grid the layout, and let the state classes change its sizes. For a low window use `@media (max-height:600px)`.
- `insets()` tells the camera what is covered. `box(selector)` returns `left`, `right`, `top` and `bottom` in Atlas's own pixels, with no width or height, or `null` while the element is away.
- Mark everything that floats over the world with `data-panel`, so labels keep off it.
- Scenery that never changes goes in one element with `will-change:transform`: it is painted once, not again with every reading in front of it.
- The bar is where things run out of room. Use container queries on it, and drop the least needed first.

### Backdrop

The world is shown through a film curve that darkens the sky, so declare a lighter color than you want to see. The center, declared and seen:

| | Declared | Seen | Glow |
|---|---|---|---|
| Default | `#101a28` | `#030814` | 0.1 |
| Graphite | `#2c2c2e` | `#1a1a1c` | 0.006 |
| Basalt | `#34302c` | `#231f1b` | 0.007 |
| Slate | `#363c42` | `#272d35` | 0.008 |

Take a screenshot, read the pixel, adjust. A lighter sky needs far less `glow`, and `grid` values above 1, or the resting lines turn darker than the ground.

## Check it

```bash
node --test atlas/src/test/*.test.mjs      # Node 22, nothing to install
```

Then look at it with `preview.sh`, at **1680×930, 1280×760, 1000×760, 844×390 and 390×844**, on all three elevations:

- a machine selected, a pod selected on Network, what needs attention open, a lens's details open, a traced path, "If this goes offline" open
- replaying (drag across the timeline): the live button's text gets longer
- the controls away, the timeline collapsed, and both
- the theme list, search, help and the data dialog

At each, nothing is cut off, overlaps, or scrolls sideways. Text has a contrast of 4.5:1 (3:1 when large), a control is at least 24 px to click, and keyboard focus shows.

Switch to another theme and back with something selected: the view, selection and layers stay. Then check a live cluster if you can ([how](../../README.md#develop--preview-locally)). It has longer names than the sample, a refresh button, and may have no temperature or power. Check there that Chrome stays smooth, on a computer with a graphics card: headless Chrome paints in another way and hides a slow stylesheet.

## Ship it

1. Name the theme in `atlas/README.md` (Themes) and in the table above.
2. Bump `atlas/VERSION`, `atlas/src/package.json` and the example in `atlas/README.md`.
3. Run `./atlas/src/tools/pack-jarvis-app.sh` and commit `atlas/deploy/bundle/`. A theme adds 40 to 80 KB, most of it fonts, so it often adds an `app.part.*`. The script stops and says so if `atlas/deploy/` does not load every part: without it, Atlas does not start.
