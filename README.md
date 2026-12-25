# govee-bt-control_PC

## Introduction

govee-bt-control_PC 1.1.5 is a bluetooth based client for Govee LED strips. This is based on reverse engineering the requests from android and translating them to PC. Thanks to [BeauJBurroughs/Govee-H6127-Reverse-Engineering](https://github.com/BeauJBurroughs/Govee-H6127-Reverse-Engineering) and [egold555/Govee-Reverse-Engineering](https://github.com/egold555/Govee-Reverse-Engineering)

<img width="1116" alt="image" src="https://user-images.githubusercontent.com/18010106/191063691-08d27f1a-8714-44f3-9e35-912833e3f391.png">

### Features

- [x] Keep alive
- [x] On/Off toggle
- [x] Change Color
- [x] Set global brightness
- [x] Music Modes
- [x] Change Scenes
- [x] Send Custom Command
- [x] Sync Colors to your display border,each segement with different focus area. <em>~Experimental</em>

---

## A Message to Govee

> In the U.S., Section 103(f) of the Digital Millennium Copyright Act (DMCA) [(17 USC § 1201 (f) - Reverse Engineering)](https://www.law.cornell.edu/uscode/text/17/1201) specifically states that it is legal to reverse engineer and circumvent the protection to achieve interoperability between computer programs (such as information transfer between applications). Interoperability is defined in paragraph 4 of Section 103(f).
>
> It is also often lawful to reverse-engineer an artifact or process as long as it is obtained legitimately. If the software is patented, it doesn't necessarily need to be reverse-engineered, as patents require a public disclosure of invention. It should be mentioned that, just because a piece of software is patented, that does not mean the entire thing is patented; there may be parts that remain undisclosed.

If @Govee you would like me to take this down, please contact me view email or create an issue on this repository.

## Download

See the [releases page](https://github.com/ib0b/RGB-PC/releases)

## How to Use

<ol>
  <li>Open govee-bt-control_PC</li>
  <li>Click scan, you should have a bluetooth enable PC/Laptop</li>
  <li>Connect to you govee device.</li>
  <li>A menu should appear with the settings of the led controller.</li>
  <li>For video sync, use the segment buttons to identify the segment numbers along the strip, and input them based on location then Click [SAVE].Choose the screen/display if you have multiple displays. Then click [Sync Colors] to start sync</li>
</ol>

## Known issues

- They video sync mode is slow, because the controller has an internal queue that is dequeued approx 50ms, hence can only be updated about every 500ms (for every 15 sections for some strips), to avoid huge backlog of messages in the controller queue.
- Does not support all devices, use with caution. Sending wrong bluetooth command is unlikely to ruin your controller, but still possible.

## Need help on improvements

- Faster video sync implementation,the new UDP/LAN API sadly does not have individual section command.(Even if it did, it's highly likely that the strip controller has a queue, which is the main bottleneck)
- More CPU efficient color analyser.
- Add support for more controllers.

## Web Version & GitHub Pages

RGB-PC can be run directly in Web Bluetooth-supported browsers (Chrome, Edge, Opera) over HTTPS.

### Building for Web & Hosting on GitHub Pages

```bash
clone repo
pnpm install
pnpm build
```

The built web static files will be placed in the `dist/` directory.

- **GitHub Pages Deployment:** A GitHub Actions workflow (`.github/workflows/deploy.yml`) is included to automatically build and deploy the web app to GitHub Pages on pushes to the `main` or `master` branch.
- Alternatively, you can publish the `dist/` directory to the `gh-pages` branch using `npx gh-pages -d dist`.

## Building the app (for customisations)

```
clone repo
pnpm install
pnpm electron:serve

# building the Electron app
pnpm electron:build
```

## Contributing and issues

Please check known issues first and create an issue with reproduceable steps.

## Reverse Engineering

You can capture the bluetooth traffic from your android device and old one works best (Android 4.4 - 6.0) and the view the logs using Wireshark
See these links for more information:
- [How to capture Bluetooth packets on Android 4.4](https://www.nowsecure.com/blog/2017/02/07/bluetooth-packet-capture-on-android-4-4/)
- [How to capture Bluetooth traffic from and to an Android Device?](https://support.honeywellaidc.com/s/article/How-to-capture-Bluetooth-traffic-from-and-to-an-Android-Device)

## Last used device

govee-bt-control_PC remembers the device you last connected to. The record (`deviceId`, `deviceName`, `lastUsed`, `uses`, `autoConnect`, `hideUnsupported`) lives in a single JSON file, `lastDevice.json`, inside the app's userData directory (where Electron stores app data; set `RGB_USER_DATA` to point persistence elsewhere, e.g. for tests). Writes are atomic, so the record survives app restarts and the connect count (`uses`) increments on every successful connect.

- **Auto-connect**: when the Bluetooth device chooser fires and the remembered device is in the scan list, the main process picks it immediately — no click needed. Toggle it with the *Auto-connect* checkbox; the main process logs `AUTOCONNECT <deviceId>` when it fires. If the chooser request is rejected, `AUTOCONNECT REJECTED <message>` is printed and the manual SCAN path keeps working.
- **CONNECT LAST**: the "Last used" bar above the scan table shows the remembered device's name, id, last-used time, and connect count. Clicking **CONNECT LAST** arms the auto-connect attempt and starts a scan, which connects the remembered device.
- **Auto-hide + show-hidden toggle**: by default the scan table shows only named devices whose advertised name matches a supported family (ihoment / H61 / H619E / H3120 / Govee / BPPR / GLXY / BAWO / Anudio / Sunlight*); unnamed entries and unsupported devices are hidden. The hidden count is shown and a "show N hidden" toggle reveals the hidden rows; unchecking *Hide unsupported* makes everything visible. The remembered device carries a `LAST` marker in the table.

Verify the feature set with the harness (from the project root):

```
node node_modules/electron/cli.js scripts/harness-lastdevice.cjs
```

Exit 0 means every check passed; the run prints each `CHECK {...}` line and a final `{"allOk":...}` summary.

## Performance (measured 2026-12-20)

Medians of 3 real runs per app, measured with pywinauto UIA Invoke (spawn → window title, SCAN button → first device row, connect click → connected marker):

| Figure | Baseline RGB-PC 1.0.0 | govee-bt-control_PC 1.1.5 |
|---|---|---|
| Open (ms) | 5753 | 5950 |
| Scan → first device (ms) | 8427 | 8688 |
| Connect click (ms) | 7 | 6 |
| Devices found | 16 | 15 |

The rename did not change speed. Three caveats: with a saved `lastDevice.json` the new app auto-connects during scan (~21 s after scan start), so the connect click becomes a no-op; full BLE establishment is not what connect_ms measures — the baseline UI reported connected immediately once (~19 s for the real link), and the new app's marker is its `used N times` bookkeeping; and per-run BLE range spread moves the device count (baseline 9, 16, 17; renamed app 15, 16, 15).

The 1.1.5 disconnect work touches only the connect/disconnect UI and the Strip keepAlive loop; the timings above are the 1.1.4 measurements and were not re-measured.
