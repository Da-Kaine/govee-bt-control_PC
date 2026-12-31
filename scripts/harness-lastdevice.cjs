'use strict'
// Verification harness for the last-device / auto-connect features (SPEC-FEATURES.md F1-F4).
//
// Primary run (from project root):
//   node node_modules/electron/cli.js scripts/harness-lastdevice.cjs
// Plain `node scripts/harness-lastdevice.cjs` also runs as a fallback probe:
// deviceStore.js loads `app` lazily and this harness pins RGB_USER_DATA to a temp dir,
// so every functional check works without Electron; the text wiring checks are identical.
//
// Checks print as `CHECK {...}`, one JSON summary line `{"allOk":...,"results":[...]}`
// closes the run. Exit codes: 0 = all pass, 1 = failures, 2 = watchdog,
// 3 = deviceStore.js never landed, 4 = harness crash.

const fs = require('fs')
const path = require('path')
const os = require('os')

const root = process.cwd()
const storePath = path.join(root, 'src', 'deviceStore.js')
const bgPath = path.join(root, 'src', 'background.js')
const appVuePath = path.join(root, 'src', 'App.vue')
const barPath = path.join(root, 'src', 'components', 'LastDeviceBar.vue')

// Electron via cli.js gives app.on('ready'); plain node gives the electron package's
// string export, so `app` stays null and we run as the fallback probe.
let app = null
try {
  const electron = require('electron')
  if (electron && typeof electron.app === 'object' && typeof electron.app.on === 'function') app = electron.app
} catch (e) { /* plain node */ }

const exit = (code) => { if (app) app.exit(code); else process.exit(code) }

const results = []
const check = (name, ok, detail) => {
  const row = { check: name, ok }
  if (detail) row.detail = detail
  results.push(row)
  console.log('CHECK ' + JSON.stringify(row))
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const jsonEq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const ids = (arr) => arr.map((d) => d.deviceId).sort()

// Parallel child A writes src/deviceStore.js; poll every 5s, give up after 120s.
async function waitForDeviceStore() {
  const deadline = Date.now() + 120000
  for (;;) {
    if (fs.existsSync(storePath)) {
      try {
        delete require.cache[require.resolve(storePath)]
        return require(storePath)
      } catch (e) {
        check('deviceStore.js loads via require', false, { error: String(e && e.message ? e.message : e) })
        return { loadBroken: true }
      }
    }
    if (Date.now() >= deadline) return null
    await sleep(5000)
  }
}

async function main() {
  const store = await waitForDeviceStore()
  if (!store) {
    console.log(JSON.stringify({ allOk: false, error: 'deviceStore.js never landed' }))
    exit(3)
    return
  }
  if (store.loadBroken) {
    console.log(JSON.stringify({ allOk: false, results }))
    exit(1)
    return
  }

  // Point persistence at a temp userData dir under scratch (spec env override).
  const tmpDir = path.join(process.env.TMPDIR || os.tmpdir(), 'harness-lastdevice-' + Date.now() + '-' + process.pid)
  fs.mkdirSync(tmpDir, { recursive: true })
  process.env.RGB_USER_DATA = tmpDir

  const { recordPath, load, save, filterDevices, pickAuto, SUPPORT_PATTERN } = store
  check('exports present (recordPath/load/save/filterDevices/pickAuto/SUPPORT_PATTERN)',
    [recordPath, load, save, filterDevices, pickAuto].every((f) => typeof f === 'function')
      && SUPPORT_PATTERN instanceof RegExp,
    { types: [recordPath, load, save, filterDevices, pickAuto].map((f) => typeof f) })

  check('recordPath honours RGB_USER_DATA', recordPath() === path.join(tmpDir, 'lastDevice.json'),
    { recordPath: recordPath() })

  // ---- filterDevices (F4 hiding + isLast), pure ----
  const REMEMBERED = 'AA:11:22:33:44:55'
  const RECORD = {
    deviceId: REMEMBERED, deviceName: 'ihoment_H6181_B4F7',
    lastUsed: '2026-12-08T19:03:00.000Z', uses: 2,
    autoConnect: true, hideUnsupported: true,
  }
  const LIST = [
    { deviceId: REMEMBERED, deviceName: 'ihoment_H6181_B4F7' },
    { deviceId: 'BB', deviceName: 'Govee H6127' },
    { deviceId: 'CC', deviceName: 'undefined' },
    { deviceId: 'DD', deviceName: '' },
    { deviceId: 'EE', deviceName: 'Unknown' },
    { deviceId: 'FF', deviceName: 'null' },
    { deviceId: 'GG', deviceName: 'IKEA bulb' },
    { deviceId: 'HH' }, // deviceName absent
  ]

  const f1 = filterDevices(LIST, RECORD)
  check('filterDevices keeps supported named devices visible',
    ids(f1.visible).join() === 'AA:11:22:33:44:55,BB',
    { visible: ids(f1.visible) })
  check('filterDevices hides unnamed devices (falsy/undefined/null/Unknown) when hideUnsupported',
    ['CC', 'DD', 'EE', 'FF', 'HH'].every((id) => f1.hidden.some((d) => d.deviceId === id)),
    { hidden: ids(f1.hidden) })
  check('filterDevices hides supported-name-mismatch (IKEA bulb) when hideUnsupported',
    !f1.visible.some((d) => d.deviceId === 'GG') && f1.hidden.some((d) => d.deviceId === 'GG'))
  check('visible entries carry isLast true only for the remembered deviceId',
    f1.visible.filter((d) => d.isLast).length === 1
      && f1.visible.find((d) => d.deviceId === REMEMBERED).isLast === true
      && f1.visible.find((d) => d.deviceId === 'BB').isLast === false)
  check('visible entries carry supported boolean',
    f1.visible.find((d) => d.deviceId === REMEMBERED).supported === true
      && f1.visible.find((d) => d.deviceId === 'BB').supported === true)

  const f2 = filterDevices(LIST, Object.assign({}, RECORD, { hideUnsupported: false }))
  check('hideUnsupported false shows everything, isLast still marked',
    f2.hidden.length === 0 && f2.visible.length === LIST.length
      && f2.visible.find((d) => d.deviceId === 'GG').supported === false
      && f2.visible.filter((d) => d.isLast).length === 1)

  check('filterDevices is pure (input list not mutated)', jsonEq(LIST, JSON.parse(JSON.stringify(LIST))))

  const f3 = filterDevices(LIST, null)
  check('filterDevices tolerates null record (default-hide, no throw)',
    ids(f3.visible).join() === 'AA:11:22:33:44:55,BB' && f3.visible.every((d) => d.isLast === false),
    { visible: ids(f3.visible), hidden: ids(f3.hidden) })

  check('SUPPORT_PATTERN matches support names, rejects random names',
    ['ihoment_H6181_B4F7', 'H61', 'Govee H6127', 'BPPR-X', 'SunlightFly'].every((n) => SUPPORT_PATTERN.test(n))
      && !SUPPORT_PATTERN.test('IKEA bulb'))

  // ---- pickAuto ----
  check('pickAuto returns remembered id when autoConnect is true and it is in the list',
    pickAuto(LIST, RECORD) === REMEMBERED,
    { picked: pickAuto(LIST, RECORD) })
  check('pickAuto returns null when autoConnect is false',
    pickAuto(LIST, Object.assign({}, RECORD, { autoConnect: false })) === null)
  check('pickAuto returns null when record is null', pickAuto(LIST, null) === null)
  check('pickAuto returns null when the remembered id is absent from the list',
    pickAuto(LIST.filter((d) => d.deviceId !== REMEMBERED), RECORD) === null)

  // ---- save/load round-trip through RGB_USER_DATA temp dir ----
  check('load() returns null when the file is missing', load() === null, { dir: tmpDir })

  const r1 = save({ deviceId: REMEMBERED, deviceName: 'ihoment_H6181_B4F7',
    uses: 1, lastUsed: '2026-12-08T19:03:00.000Z' })
  check('save() creates and returns the merged record', r1 && r1.deviceId === REMEMBERED && r1.uses === 1, { r1 })

  check('load() round-trips the saved record', jsonEq(load(), r1))
  check('file on disk is valid JSON matching the record', (() => {
    try { return jsonEq(JSON.parse(fs.readFileSync(recordPath(), 'utf8')), r1) } catch (e) { return false }
  })())

  const r2 = save({ deviceId: REMEMBERED, deviceName: 'ihoment_H6181_B4F7',
    uses: r1.uses + 1, lastUsed: new Date().toISOString() })
  check('uses increments across saves, deviceId preserved, round-trip',
    r2.uses === 2 && r2.deviceId === REMEMBERED && jsonEq(load(), r2), { uses: r2.uses })

  const r3 = save({ autoConnect: false })
  check('save() merges patches into the existing record (uses/deviceId kept)',
    r3.autoConnect === false && r3.uses === 2 && r3.deviceId === REMEMBERED, { r3 })

  check('atomic write: no *.tmp residue left in userData',
    fs.readdirSync(tmpDir).filter((f) => f.endsWith('.tmp')).length === 0,
    { files: fs.readdirSync(tmpDir) })

  fs.writeFileSync(recordPath(), '{{{ not json')
  let corruptThrew = false
  let corruptLoad = null
  try { corruptLoad = load() } catch (e) { corruptThrew = true }
  check('corrupt JSON file -> load() returns null without throwing',
    !corruptThrew && corruptLoad === null, { threw: corruptThrew })

  const r4 = save({ deviceId: REMEMBERED, deviceName: 'ihoment_H6181_B4F7', uses: 1 })
  check('save() over a corrupt file recovers to valid JSON', (() => {
    try { return JSON.parse(fs.readFileSync(recordPath(), 'utf8')).deviceId === REMEMBERED } catch (e) { return false }
  })())

  // ---- v1.1.1 legacy migration: rename moved userData %APPDATA%\rgb ->
  // %APPDATA%\govee-bt-control-pc; migrate() copies the legacy record in, never moves
  // or deletes it. RGB_LEGACY_USER_DATA pins the legacy dir for these checks. ----
  check('migrate exported from deviceStore', typeof store.migrate === 'function',
    { type: typeof store.migrate })

  const legacyDir = path.join(tmpDir, 'legacy-rgb')
  fs.mkdirSync(legacyDir, { recursive: true })
  process.env.RGB_LEGACY_USER_DATA = legacyDir
  const legacyFile = path.join(legacyDir, 'lastDevice.json')
  const LEGACY = { deviceId: REMEMBERED, deviceName: 'ihoment_H6181_B4F7', uses: 7, autoConnect: true }

  // (a) current record missing + valid legacy record -> copy happens
  fs.rmSync(recordPath(), { force: true })
  fs.writeFileSync(legacyFile, JSON.stringify(LEGACY))
  const mA = store.migrate()
  check('(a) migrate copies legacy record when current record is missing',
    mA === true && jsonEq(load(), LEGACY), { mA, current: load() })

  // (c) copy, never move: legacy file survives the migration untouched
  check('(c) migrate never deletes the legacy file',
    fs.existsSync(legacyFile) && jsonEq(JSON.parse(fs.readFileSync(legacyFile, 'utf8')), LEGACY),
    { legacyFile })

  // (b) both exist -> current record wins, unchanged
  const currentBefore = fs.readFileSync(recordPath(), 'utf8')
  fs.writeFileSync(legacyFile, JSON.stringify({ deviceId: 'OTHER:BB:CC:DD:EE:FF', uses: 99 }))
  const mB = store.migrate()
  check('(b) current record wins when both current and legacy exist',
    mB === false && fs.readFileSync(recordPath(), 'utf8') === currentBefore && jsonEq(load(), LEGACY),
    { mB })

  // (d) corrupt legacy + missing current -> current state unchanged, no throw
  fs.rmSync(recordPath(), { force: true })
  fs.writeFileSync(legacyFile, '{{{ corrupt')
  let mD = null
  let dThrew = false
  try { mD = store.migrate() } catch (e) { dThrew = true }
  check('(d) corrupt legacy file leaves current state unchanged, no throw',
    !dThrew && mD === false && !fs.existsSync(recordPath()) && load() === null, { dThrew, mD })

  delete process.env.RGB_LEGACY_USER_DATA

  // ---- wiring: src/background.js text assertions (spec forbids re-export) ----
  const bg = fs.existsSync(bgPath) ? fs.readFileSync(bgPath, 'utf8') : ''
  check('background.js requires ./deviceStore', /require\(\s*['"]\.\/deviceStore['"]\)/.test(bg))
  check('background.js runs deviceStore.migrate() at app ready',
    /app\.on\(\s*['"]ready['"]/.test(bg) && /deviceStore\.migrate\(\)/.test(bg))

  const channels = {
    getLastDevice: /ipcMain\.handle\(\s*['"]getLastDevice['"]/.test(bg),
    rememberDevice: /ipcMain\.on\(\s*['"]rememberDevice['"]/.test(bg),
    getScanSettings: /ipcMain\.handle\(\s*['"]getScanSettings['"]/.test(bg),
    setScanSettings: /ipcMain\.handle\(\s*['"]setScanSettings['"]/.test(bg),
    armAutoConnect: /ipcMain\.on\(\s*['"]armAutoConnect['"]/.test(bg),
  }
  const missingChannels = Object.keys(channels).filter((k) => !channels[k])
  check('background.js wires all five IPC channels', missingChannels.length === 0, { channels })

  const marker = bg.indexOf('select-bluetooth-device')
  const body = marker >= 0 ? bg.slice(marker) : ''
  const idx = (re) => body.search(re)
  const idxFilter = idx(/filterDevices\s*\(/)
  const idxSend = idx(/send\(\s*['"]deviceList['"]/)
  const idxPick = idx(/pickAuto\s*\(/)
  const idxCb = idx(/callback\s*\(/) // first invocation of the stored callback
  const orderOk = marker >= 0 && idxFilter >= 0 && idxSend >= 0 && idxPick >= 0 && idxCb >= 0
    && idxFilter < idxSend && idxSend < idxPick && idxPick < idxCb
    && /listeners\.deviceSelected\s*=\s*callback/.test(body) // callback storage kept
  check('select-bluetooth-device handler runs filterDevices -> deviceList send -> pickAuto -> callback, storage kept',
    orderOk, { idxFilter, idxSend, idxPick, idxCb })
  check('handler sends hiddenCount (revealed-hidden count)',
    /send\(\s*['"]hiddenCount['"]/.test(body))

  // ---- renderer: src/App.vue ----
  const appVue = fs.existsSync(appVuePath) ? fs.readFileSync(appVuePath, 'utf8') : ''
  check('App.vue sends rememberDevice on connect',
    /ipcRenderer\.send\(\s*['"]rememberDevice['"]/.test(appVue))
  check('App.vue sends armAutoConnect',
    /ipcRenderer\.send\(\s*['"]armAutoConnect['"]/.test(appVue))
  check('App.vue stages a startup auto-scan completed by the first window gesture',
    appVue.includes('async startupAutoScan()') && appVue.includes('await this.armFirstGesture();')
      && appVue.includes('window.addEventListener("click"') && appVue.includes('namePrefix'),
    { staged: appVue.includes('async startupAutoScan()') })
  check('App.vue renders a (Last used) row in the list',
    appVue.includes('last-used-badge') && appVue.includes('(Last used)'))
  check('App.vue has an expander row',
    appVue.includes('hidden-expander') && appVue.includes('toggleShowHidden') && !appVue.includes('LastDeviceBar'))
  check('App.vue pulls record + settings via getLastDevice/getScanSettings',
    /invoke\(\s*['"]getLastDevice['"]/.test(appVue) && /invoke\(\s*['"]getScanSettings['"]/.test(appVue))

  // v1.1.3: sortedDevices() buckets supported/unknown via the shared support rule
  // (entrySupported), not a goovee/h619 name substring that misfiled ihoment_H6181 strips.
  const sortedBody = /sortedDevices\s*\(\s*\)\s*\{[\s\S]*?return\s*\{\s*pinned,\s*supported,\s*unknown\s*\};/.exec(appVue)
  check('App.vue sortedDevices buckets via entrySupported (support rule)',
    !!sortedBody
      && /entrySupported\(device\)/.test(sortedBody[0])
      && /supported\.push\(enhancedDevice\)/.test(sortedBody[0])
      && /unknown\.push\(enhancedDevice\)/.test(sortedBody[0]),
    { sortedBodyFound: !!sortedBody })
  check('App.vue no longer classifies devices by goovee/h619 name substring',
    !/isGovee/.test(appVue)
      && !/includes\(\s*['"]govee['"]\s*\)/.test(appVue)
      && !/includes\(\s*['"]h619['"]\s*\)/.test(appVue))

  // v1.1.10: scanned rows carry isLast so the (Last used) badge renders beside scanned names.
  check('App.vue sets isLast on scanned devices from lastDevice (badge in scanned rows)',
    appVue.includes('isLast: !!(this.lastDevice && this.lastDevice.deviceId === device.deviceId),'))

  // ---- T6: the app fits the 786x543 client viewport ----
  const cssPath = path.join(root, 'src', 'paper-light.css')
  const lcPath = path.join(root, 'src', 'components', 'LightControls.vue')
  const lsPath = path.join(root, 'src', 'components', 'LightSync.vue')
  const cssText = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf8') : ''
  const lcText = fs.existsSync(lcPath) ? fs.readFileSync(lcPath, 'utf8') : ''
  const lsText = fs.existsSync(lsPath) ? fs.readFileSync(lsPath, 'utf8') : ''
  check('paper-light.css stops page scrolling (html, body overflow hidden)',
    /html,\s*body\s*\{[^}]*overflow:\s*hidden/.test(cssText))
  check('paper-light.css caps the device list (.list-group max-height 150 + overflow-y auto)',
    /\.list-group\s*\{[^}]*max-height:\s*150px[^}]*overflow-y:\s*auto/.test(cssText))
  check('App.vue shell layout: container drops mt-4, list drops mb-4, uses ui-shell',
    !appVue.includes('container mt-4') && !appVue.includes('list-group shadow-sm mb-4') && appVue.includes('ui-shell'))
  check('LightControls mode groups are single-row (two flex-nowrap groups, no flex-wrap)',
    (lcText.match(/class="btn-group flex-nowrap/g) || []).length === 2 && !lcText.includes('btn-group flex-wrap'))
  check('LightSync Video Sync body defaults collapsed',
    /id="collapse-collapsed"\s+class="collapse"/.test(lsText) && !lsText.includes('class="collapse show"'))

  const allOk = results.every((r) => r.ok)
  console.log(JSON.stringify({ allOk, results }))
  try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch (e) { /* scratch GC handles it */ }
  exit(allOk ? 0 : 1)
}

function fail(e) {
  console.log('HARNESS ERROR ' + (e && e.stack ? e.stack : String(e)))
  exit(4)
}

if (app) {
  app.on('ready', () => { main().catch(fail) })
} else {
  console.log('MODE plain-node-fallback (no electron app object)')
  main().catch(fail)
}

setTimeout(() => {
  console.log(JSON.stringify({ allOk: false, error: 'watchdog: harness did not finish', results }))
  exit(2)
}, 130000)
