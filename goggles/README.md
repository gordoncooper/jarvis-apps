# goggles

Point a phone at the machines on your shelf, and each one's pods, load and traffic stand on the real box as a lava lamp. Open the page, allow the camera, lift the phone.

![Five machines on a shelf, each with a lava lamp standing on it. The last one's lamp is off.](picture.webp)

## What a lamp shows

| | |
| --- | --- |
| A blob of wax | A pod, the larger ones with their app's name. Its area is the share of the machine's memory it holds; on a machine more than 72% full all the wax shrinks alike, to fit. The more CPU it uses, the hotter it is and the higher it floats, on a log scale. Tap it for its app, memory, CPU, traffic and restarts |
| Only a skin | A pod that isn't Ready, or can't start |
| The wax at the bottom | Memory the machine uses outside its pods |
| The foot | The machine's name, or its first part where that tells the machines apart, Ready or not, CPU, memory, and what its own network port carries in and out |
| The cord | That traffic: blue light runs in, amber runs out |
| The green light in the cap | A GPU: lit when a claim holds it, dark when it's free. The pod that holds it wears one too |
| A lamp that's off | The machine's kubelet hasn't answered for over 20 seconds, or has repeated one measurement for a minute. The foot says since when, and the wax is what was last read. A machine with nothing to do is lit, with its wax at rest |
| A lamp burning low | `cluster-read` itself has had no news for over a minute, so what the lamp shows is old. The foot says how old |

Everything comes from `cluster-read`. A number that wasn't read shows as a dash. A machine's traffic is divided by its kubelet's own clock; a pod's is evened out over a minute, because its counters come without a time.

## Set it up

1. Turn on `cluster-read` under `features` in `values/switches.yaml` and add the app to `values/apps.yaml`. Then `jarvis render` and commit.

   ```yaml
   apps:
     goggles:
       version: v0.1.3
       grants:
         - provide cluster cluster-read:http
   ```

2. Send each phone the env's `envs/<env>/ca.crt` and have it trust that. Until then the browser warns before it opens the page.
   - **iPhone:** open the file in Safari or Mail and allow the profile. In Settings, tap Profile Downloaded and install it, then turn it on under General, About, Certificate Trust Settings.
   - **Android:** Settings, Security, Encryption & credentials, Install a certificate, CA certificate. The names differ a little between makers.
3. Open `https://goggles.apps.<dns suffix>/tags` and print the codes at 100%, on Letter or A4: one page for each machine. Each sheet says how wide the piece to tape on is: about 150 mm to read it from 2 m, and a little more where the address and the machine's name are long. For a smaller box choose a nearer reach there; 1 m needs half of that. Tape each flat, on the front, a side or the top, and only once: with two of the same, a neighbour's lamp can land on the wrong machine.
4. Open `https://goggles.apps.<dns suffix>` on the phone and point it at a code.

A code holds `https://goggles.apps.<dns suffix>/#node=<name>` and nothing else, so nothing is mapped or stored, and a phone's own camera app opens that machine's card. Print them again if the suffix or a machine's name changes.

Without a camera the same lamps come as a list. `/?source=sample` runs it all on a made-up cluster and a drawn shelf.

## How it keeps still

1. `track/reader.js`, in a worker, reads the codes with [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) a few times a second. A small or slanted one is enlarged, sharpened and stretched first. That gives a name and four corners, to the nearest pixel. The codes carry as much error correction as fits without making their squares smaller.
2. `track/lock.js` lines the code's whole pattern up with every camera picture, by least squares. That is good to a few hundredths of a pixel, and holds when the code is too small or blurred to read.
3. `view.js` draws the lamps on the very picture they were measured in, so they can't lag behind the hand.
4. Machines' codes can look nearly the same. So in every picture each place is asked whose code hangs there.
5. A code that drops out keeps its place beside the ones still seen for 0.7 s, then fades. When all of them drop out at once, a hand is before the lens or the view swept on, and a row of like boxes looks the same one box further. So all around the lamps it looks for any code of ours, and the first one found says how far the view went. A lamp whose code stays hidden comes back only once two others are found standing to each other as before. Until then it stays up only where the hand can't have reached the next machine since the last picture, which `track/drift.js` helps to judge. The phone's motion sensors aren't used: an iPhone asks a second question for them.

A lamp looks the same from every side. So how far a code is turned, which a flat square tells least about, only turns the wax inside.

## Limits

- **Anyone who can open the page can read what `cluster-read` hands an app:** the whole cluster but its Secrets. The environment values, commands and arguments of pods and the values of charts are left out, but core up to v0.14.0 still hands those over. There is no login, so grant it only where the people on your network may see all that.
- Readings come every 5 seconds, and with core up to v0.14.0 every 15. The list of pods, and whether a machine is Ready or a GPU is held, comes every minute, and with core up to v0.14.0 every five. Bad news from it says how old it is, and the page says so when the list is two minutes overdue.
- No temperatures and no switch ports: `cluster-read` has none.
- From 2 m, the lamp the phone points at covers part of its neighbours, so that it can be read. Twelve codes at once is the most.
- A phone that can't keep up draws a coarser picture, down to half as fine, and a finer one again after ten quick seconds.
- Measured in headless Chrome on a rendered film, not yet on a real phone: `/?timings` shows how yours keeps up. The lens is taken to be an ordinary main camera's.

The camera's picture never leaves the phone.

## Developing

`src/src/` is the page as it ships: plain modules, no build.

```bash
node goggles/src/test/serve.mjs                  # http://localhost:8000/?source=sample
node --test goggles/src/test/*.test.mjs          # the rates, the pose, the lock, the wax, the data's age, the picture's fineness
node goggles/src/test/reach.mjs                  # how often a code is read, by distance and angle: the print size's reason
ci/pack goggles                                  # then commit deploy/
```

`src/test/sweep.mjs` sweeps along a row of like boxes and sways before it, at 7 to 30 pictures a second, and fails if a lamp stands on the wrong one. With Playwright installed, `src/test/cuts.mjs` plays the same as a film to the real page, and `src/test/browser.mjs` walks through the page. `src/test/film.mjs` renders a film of a shelf from known places, and `src/test/proof.mjs` gives it to headless Chrome as its camera and measures how far each lamp is from where it should be, by the page's own account and by the pixels it drew. It fails past the limits at its end.

`src/src/vendor/` holds zxing-wasm 3.1.9's reader (MIT, with [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp), Apache-2.0, inside) and qrcode-generator 2.0.4 (MIT), unchanged. The fonts are Righteous and Figtree, under the OFL beside them. `src/tools/vendor.mjs` fetches all of these from npm and checks each one, and `src/tools/picture.mjs` takes the picture above.
