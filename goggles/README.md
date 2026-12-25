# goggles

Point a phone at the machines on your shelf, and each one's pods, load and traffic stand on the real box as a lava lamp. Open the page, allow the camera, lift the phone.

![Five machines on a shelf, each with a lava lamp standing on it. The last one's lamp is off.](shots/shelf.jpg)

## What a lamp shows

| | |
| --- | --- |
| A blob of wax | A pod, the larger ones with their app's name. Its area is the share of the machine's memory it holds. The more CPU it uses, the hotter it is and the higher it floats, on a log scale. Tap it for its app, memory, CPU, traffic and restarts |
| Only a skin | A pod that isn't Ready, or can't start |
| The wax at the bottom | Memory the machine uses outside its pods |
| The foot | The machine's name, Ready or not, CPU, memory, and what its own network port carries in and out |
| The cord | That traffic: blue light runs in, amber runs out |
| The green light in the cap | A GPU: lit when a claim holds it, dark when it's free. The pod that holds it wears one too |
| A lamp that's off | The machine's kubelet stopped answering. The foot says since when, and the wax is what was last read. A machine with nothing to do is lit, with its wax at rest |
| A lamp burning low | `cluster-read` itself has had no news for a while, so what the lamp shows is old. The foot says how old |

Everything comes from `cluster-read`. A number that wasn't read shows as a dash. A machine's traffic is divided by its kubelet's own clock; a pod's is evened out over a minute, because its counters come without a time.

## Set it up

1. Turn on `cluster-read` under `features` in `values/switches.yaml`, then add the app:

   ```yaml
   apps:
     goggles:
       version: v0.1.0
       grants:
         - provide cluster cluster-read:http
   ```

2. Open `https://goggles.apps.<dns suffix>/tags` and print the codes at 100%, on Letter or A4: one page for each machine. Tape each flat on its box, on the front, a side or the top.
3. Open the page on a phone that trusts the env's CA (`envs/<env>/ca.crt`). If it doesn't, the page says how to install it.

A code holds `https://goggles.apps.<dns suffix>/#node=<name>` and nothing else, so nothing is mapped or stored, and a phone's own camera app opens that machine's card. Print them again if the suffix or a machine's name changes.

Without a camera the same lamps come as a list. `/?source=sample` runs it all on a made-up cluster and a drawn shelf.

## How it keeps still

1. `track/reader.js`, in a worker, reads the codes with [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) a few times a second. A small or slanted one is enlarged, sharpened and stretched first. That gives a name and four corners, to the nearest pixel. The codes carry as much error correction as fits without making their squares smaller.
2. `track/lock.js` lines the code's whole pattern up with every camera picture, by least squares. That is good to a few hundredths of a pixel, and holds when the code is too small or blurred to read.
3. `view.js` draws the lamps on the very picture they were measured in, so they can't lag behind the hand.
4. A code that drops out goes along with its nearest neighbour, or with the picture (`track/drift.js`), for 0.7 s, then fades. The phone's motion sensors aren't used: an iPhone asks a second question for them.
5. Machines' codes are nearly the same picture. So a place is asked, all the time, which machine's code hangs there.

A lamp looks the same from every side. So how far a code is turned, which a flat square tells least about, only turns the wax inside.

## Limits

- `cluster-read` hands an app the whole cluster's topology, and this one passes it to any browser that can open the page: grant it where the people on your network may see that. There is no login.
- Readings come every 15 seconds. The list of pods, and whether a machine is Ready or a GPU is held, can be five minutes old.
- No temperatures and no switch ports: `cluster-read` has none.
- Measured in headless Chrome on a rendered film, not yet on a real phone. The lens is taken to be an ordinary main camera's.

The camera's picture never leaves the phone.

## Developing

`src/` is the page as it ships: plain modules, no build.

```bash
node goggles/test/serve.mjs                  # http://localhost:8000/?source=sample
node --test goggles/test/*.test.mjs          # the rates, the pose, the lock, the wax
node goggles/test/reach.mjs                  # how often a code is read, by distance and angle: the print size's reason
ci/pack goggles                              # then commit deploy/
```

With Playwright installed, `test/browser.mjs` walks through the page. `test/film.mjs` renders a film of a shelf from known places, and `test/proof.mjs` gives it to headless Chrome as its camera and measures how far each lamp is from where it should be.

`src/vendor/` holds zxing-wasm 3.1.9's reader (MIT, with [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp), Apache-2.0, inside) and qrcode-generator 2.0.4 (MIT), unchanged. The fonts are Righteous and Figtree, under the OFL beside them.
