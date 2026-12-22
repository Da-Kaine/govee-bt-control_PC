# govee-bt-control_PC — optimisation (fast-anything pass)

Working clone: `C:/Users/emory/fast-rgb-pc` (upstream `ib0b/RGB-PC`).
`E:/project/rgb-pc-cc` is Claude Code's tree and is **not** touched here.

## What fast-anything measured

Target unit: `segmentColors(rgba, width, height, segments)` in `src/models/analyser.mjs` — the
whole border sweep in one portable function, `cropDominant` + `rgbToHex` folded in.
Harness: `harness.mjs` — 40 sweeps over real screen frames resized to 640x360, mirroring
`Capture.js` geometry (side crops 30% wide, top/bottom crops 30% tall, segment order
`left [5,6,7,8]`, `right [15,14,13,12]`, `top [4,3,2,1]`, `bottom [9,10,11]`).
Numbers: `.fast/report.md` + `.fast/report.svg`.

| Check | Result |
| --- | --- |
| `verify src.models.analyser.segmentColors` | 264/264 calls identical (40 recorded + 24 edge + 200 derived) |
| per call | 10.0 ms JS vs 2.6 ms Rust — **3.9×** |
| `bench` (whole `node harness.mjs`, median of 5) | 663 ms JS vs 394 ms Rust — **1.7×** |
| app sweep, Node side | 295 ms shipped PNG path vs 240 ms raw path |
| app sweep in Electron 13 renderer | 1028 ms shipped vs 366 ms patched (median); 640x360 live: 660 vs 310 ms |
| colour parity in Electron 13 | **135 segments, 0 mismatches** (3 live sweeps + 6 real image files) |

Geometry bug found and fixed: the analyser's top/bottom crops had width and height swapped
relative to `Capture.js` (`floor(height/len)` as crop width, `bottomY = height - floor(width/len)`).
Fixed in `src/models/analyser.mjs` and in the Rust port, calls re-recorded, verification re-run.

## Fidelity: sharp's dominant is not the most frequent pixel

`sharp().stats().dominant` quantizes the crop first. On 5 real frames x 15 crops, the analyser's
most-frequent-exact-pixel answer differed from sharp in **75/75** crops (the Rust port matched the
analyser 75/75, so it is faithful to the analyser, not to sharp). Wiring the Rust port into
`Capture.js` would change which colours the strip paints. Chosen direction: **keep sharp's
definition** — the patch keeps `stats().dominant`; the Rust port stays a verified artifact of its
own definition.

Second trap: `sharp(raw).extract(...).stats()` in **one** op changes the answer (44/75 mismatches)
— the crop must be materialised to bytes and stats'd in a second op. That is why the patch keeps
the two-op shape.

## sharp version vs the Electron the app pins

The app pinned `electron ^13` and `sharp ^0.33.5`. Measured in the app's own Electron:

- Electron 13.6.9 renderer = Node **14.16.0**, N-API 7, ABI 89.
- `require('sharp')` of 0.33.5 in that renderer throws **`Cannot find module 'node:util'`** (the
  `node:` prefix needs Node >= 16) — the app as pinned cannot load sharp at all.
- `sharp@0.30.7` loads in Electron 13, and its `stats().dominant` equalled 0.33.5's on **all 75
  crops**, PNG path and raw path (`.fast/appcheck/sharp_versions.mjs`). `package.json` is now
  pinned to `sharp 0.30.7`.

## Applied patch (verified inside Electron 13)

`src/models/Capture.js`
- `readVideoFrame()`: one canvas, reused across sweeps, returning
  `{ rgba: ctx.getImageData(0,0,w,h).data, width, height }`. No `toDataURL`, no base64, no Buffer
  round-trip. Pixels identical to the PNG path (PNG is lossless) — 0 frames differ.
- `getSegmentColors()`: one
  `sharp(Buffer.from(rgba.buffer, byteOffset, length), {raw:{width,height,channels:4}})` view per
  sweep; the four side jobs run in parallel on that view; `getCropColors(base, ...)` extracts,
  materialises raw bytes, then `sharp(crop,{raw}).stats()` — sharp's definition.
  `createColorBox()` keeps its position (before the awaits), so preview ordering is unchanged.
- `getVideoFrame()` and `this.videoFrame` removed; `crop`, `capture`, `rgbToHex`,
  `componentToHex` kept (debug paths); `require('./analyser.mjs')` removed.

`src/models/analyser.mjs` — vendored analyser (JS reference) + fast-anything `enable` shim
loading `.fast/lib/fa_src_models_analyser_segmentcolors.node`, with the
`RGB_PC_NATIVE_ANALYSER` path fallback (Electron 13 has no `getBuiltinModule`/`import.meta` in the
bundled renderer) and `FAST_ANYTHING_DISABLE=1` to run the JS. Not wired into `Capture.js`
(fidelity).

Rust port: `.fast/ports/src.models.analyser.segmentColors/src/lib.rs` — single napi call, integer
fast path (row bounds proven once per row, flat slice reads) + JS-faithful float path where
out-of-frame reads yield 0 exactly as `undefined` does in JS; ties keep the first key seen;
`FxHashMap` counts; output ordered as JS property order. `Cargo.toml` needs `rustc-hash = "2.1"`
and `serde_json` with `preserve_order`; re-running `port` resets `Cargo.toml` to the scaffold and
strips the shim, so `enable` must be re-run after any re-`port`.

## Verification harnesses (all executed)

- `node .fast/appcheck/parity.mjs` — sharp dominant vs JS analyser vs Rust native.
- `node .fast/appcheck/sharppath.mjs` — three per-sweep pipelines, timing + parity.
- `node .fast/appcheck/sharp_versions.mjs` — sharp 0.30.7 vs 0.33.5, 75 crops.
- `node .fast/appcheck/capturecheck.mjs` — loads the real patched `Capture.js` in Node with stub
  canvas/document/window: 75 segments, 0 mismatches.
- `node node_modules/electron/cli.js .fast/electroncheck/main.cjs` — **real Electron 13**: writes
  `capture_cjs.js` from the current patched `Capture.js`, opens a hidden window
  (`nodeIntegration: true`, `contextIsolation: false`, `backgroundThrottling: false`), enumerates
  the screen via `desktopCapturer`, starts the app's live desktop stream, runs
  `getSegmentColors()`, then runs the shipped PNG path on the same canvas content, compares and
  times. Real pixels come from `test.png` and `frames/*.png` drawn into the same canvas (live
  capture on this box is black — DXGI duplication returns `0x80070005` Access denied). Result
  JSON: `.fast/electroncheck/result.json`.

## Still open

1. **Full app boot** (`npm start` = `vue-cli-service electron:serve`) has not been run on this box;
   the harness exercises the renderer path, not the Vue app shell.
2. **BLE queue** (`Strip.consumeSegData`): 15 sequential `writeValueWithoutResponse` per sweep +
   `sleep(500)`; the controller drains ~50 ms per command so a full sweep takes ~750 ms. Send only
   segments whose colour changed — same sweep count, fewer packets.
3. **Capture resolution**: `maxWidth: 100` in `startVideoStream` caps the frame at 100 px wide;
   raise it (e.g. 640) now that the sweep is cheap, so the border crops get real pixels.
4. Live capture on this box returns black frames, so live colour parity is unproven here — real
   pixel parity was proven via files drawn into the same canvas.

## Gate

`bash scripts/verify.sh` in `E:/project/rgb-pc-cc` after any merge, plus `cargo test -p rgb-cli`;
real-mode BLE needs the host radio with the strip in front of the user — sandbox guests have no
Bluetooth.
