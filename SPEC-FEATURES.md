# improved-goove-rgb-control-bt — feature contract

Base: copy of `E:/project/rgb-control-fast` (Electron 13 + Vue 3 renderer, `nodeIntegration: true`,
`contextIsolation: false`, Web Bluetooth handled through `webContents.on('select-bluetooth-device')`).

Read the existing flow before editing:
- `src/App.vue` — `scan()` calls `navigator.bluetooth.requestDevice({acceptAllDevices:true, optionalServices:[...]})`;
  `connect(device)` sends `ipcRenderer.send('deviceSelected', device.deviceId)`; `mounted()` listens for
  `deviceList` and fills the table. Mock mode: `ipcRenderer.invoke('isMock')` returns true and the
  device list is one mock entry.
- `src/background.js` — the `select-bluetooth-device` handler stores the callback in
  `listeners.deviceSelected` and pushes the raw `deviceList` to the renderer; `ipcMain.on('deviceSelected')`
  invokes that callback with the chosen `deviceId`.

## Features (the deliverable)
- **F1 last used device persisted**: every connect records `{deviceId, deviceName}` with a timestamp,
  surviving app restarts.
- **F2 auto-connect to last used device**: when a Web Bluetooth chooser fires and the remembered device
  is in the list, the main process picks it immediately — no click needed.
- **F3 click-to-select last used device**: a visible "Last used" control above the table; clicking it runs
  the scan and connects the remembered device.
- **F4 auto-hide unsupported / unnamed devices**: the scan table shows only supported, named devices;
  hidden entries are counted and can be revealed.

## Shared contract — implement EXACTLY these names, do not rename
Record shape (single JSON file, one object):
```
{ "deviceId": "A4:C1:38:05:B4:F7", "deviceName": "ihoment_H6181_B4F7",
  "lastUsed": "2026-12-08T19:03:00.000Z", "uses": 3,
  "autoConnect": true, "hideUnsupported": true }
```
File path: `path.join(process.env.RGB_USER_DATA || app.getPath('userData'), 'lastDevice.json')` —
the env override lets the harness point persistence at a temp dir; `app` is read lazily inside the
function so the module loads outside Electron. Writes are atomic
(write `*.tmp` then `renameSync`). Missing/invalid file = `null` record, never a throw.

`src/deviceStore.js` (main-process module, CommonJS) exports exactly:
- `recordPath()` — the file path (used by the harness)
- `load()` — record | null
- `save(patch)` — merge into existing record (or create), return the merged record
- `filterDevices(list, record)` — PURE: returns `{visible, hidden}`; drops entries whose `deviceName` is
  falsy / `'undefined'` / `'null'` / `'Unknown'` when `record.hideUnsupported` is true, plus entries that do
  not match the support pattern; each visible entry gains `isLast` (true when `deviceId` equals the
  remembered `deviceId`) and `supported` (bool)
- `pickAuto(list, record)` — PURE: returns the `deviceId` to auto-pick, or `null` when
  `record.autoConnect` is falsy, `record` is null, or the remembered id is not in `list`
- `SUPPORT_PATTERN = /(ihoment|h61|h619e|h619|h3120|govee|bppr|glxy|bawo|anudio|sunlightfly|sunlight)/i`

Support/unnamed rule (F4): a device is **supported** when its advertised name matches
`SUPPORT_PATTERN`; everything else counts as unsupported and is hidden by default.

IPC channels (main side in `src/background.js`):
- `ipcMain.handle('getLastDevice')` → record | null
- `ipcMain.on('rememberDevice', (event, {deviceId, deviceName}))` → `save({deviceId, deviceName, uses: uses+1, lastUsed: new Date().toISOString()})`
- `ipcMain.handle('getScanSettings')` → `{autoConnect, hideUnsupported}` (defaults `true`, `true`)
- `ipcMain.handle('setScanSettings', (event, patch))` → merged record
- renderer → main `ipcMain.on('armAutoConnect')` sets a one-shot flag meaning "the next
  `select-bluetooth-device` event is an auto-connect attempt"

`select-bluetooth-device` order (replace the current handler body, keep the callback storage):
1. `const {visible, hidden} = filterDevices(deviceList, record)`
2. `win.webContents.send('deviceList', visible)` and `win.webContents.send('hiddenCount', hidden.length)`
3. `const auto = pickAuto(deviceList, record)`; if `auto` (and armed, when armed-flag semantics apply),
   call `callback(auto)` and log `AUTOCONNECT <deviceId>`.
4. Otherwise keep the callback pending — the renderer's Connect button uses the existing
   `ipcMain.on('deviceSelected')` path.

Renderer side (App.vue + `src/components/LastDeviceBar.vue`):
- On `mounted()`: `ipcRenderer.invoke('getLastDevice')` and `ipcRenderer.invoke('getScanSettings')`.
- Last-device bar shows: name, id, `lastUsed` (local time), `uses`; a **CONNECT LAST** button that:
  `ipcRenderer.send('armAutoConnect')` then calls `navigator.bluetooth.requestDevice` with the existing
  options; a `autoConnect` checkbox (persisted via `setScanSettings`); a `hideUnsupported` checkbox;
  `hiddenCount` text with a "show N hidden" toggle that reveals the hidden rows.
- `connect(device)` additionally `ipcRenderer.send('rememberDevice', {deviceId: device.deviceId, deviceName: device.deviceName})`.
- The scan table gains a `LAST` marker column/label driven by `device.isLast`.
- If `requestDevice` rejects (no user gesture, no device, `NotFoundError`), print
  `AUTOCONNECT REJECTED <message>` and leave the manual SCAN path working. Never crash.

## File ownership — parallel children, touch ONLY your files
- Child A: `src/background.js`, `src/deviceStore.js`
- Child B: `src/App.vue`, `src/components/LastDeviceBar.vue`
- Child C: `scripts/harness-lastdevice.cjs`, README.md (append one section)
Untouchable: `src/models/**`, `src/components/LightControls.vue`, `src/components/LightSync.vue`,
`src/tray.js`, `src/state.js`, `src/preload.js`, `package.json`, `vue.config.js`, `harness.mjs`,
`harness-tray.cjs`.

## Verification gate (child C, then Hermes re-runs it)
```
node node_modules/electron/cli.js scripts/harness-lastdevice.cjs
```
Harness pattern in this repo: a `.cjs` run through `node_modules/electron/cli.js`, `app.on('ready')`,
checks printed as `CHECK {...}`, summary line `{"allOk":..., "results":[...]}`, `app.exit(0/1)`.
The harness must:
1. load the real `src/deviceStore.js` (CJS, no webpack transpile needed),
2. assert `filterDevices` hides unnamed + unsupported names and marks `isLast`,
3. assert `pickAuto` returns the remembered id only when `autoConnect` is true and the id is in the list,
4. write a record through `save()` into a temp userData dir, reload it, assert round-trip + `uses` increment,
5. drive a stub webContents through the real `select-bluetooth-device` decision path (re-export the
   handler as a pure function from `src/background.js` is NOT allowed — test `deviceStore` + assert the
   handler wiring by reading `src/background.js` text for the required calls),
6. print `allOk` and exit 0 only when every check passes.
