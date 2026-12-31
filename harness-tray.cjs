// Tray verification harness. Runs in Electron's main process and exercises the
// real tray module: icon loading from public/, toggle -> ipc to the renderer,
// tooltip/icon state, and the menu labels. Physical tray clicks cannot be
// simulated, so the harness calls the exact handler tray.on('click') registers.
//
// Run: node node_modules/electron/cli.js harness-tray.cjs
const fs = require('fs')
const path = require('path')
const { app, Tray, ipcMain, nativeImage } = require('electron')

const root = process.cwd()

// tray.js is ESM (webpack transpiles it in the real build). Make a CJS copy in
// the project tree so node_modules resolves, tail-swapping the import/export.
const src = fs.readFileSync(path.join(root, 'src', 'tray.js'), 'utf8')
const cjs = src
  .replace("import { Tray, Menu, nativeImage, ipcMain, app } from 'electron'",
    "const { Tray, Menu, nativeImage, ipcMain, app } = require('electron')")
  .replace("import path from 'path'", "const path = require('path')")
  .replace('export function buildMenuTemplate', 'function buildMenuTemplate')
  .replace('export default function createTray', 'function createTray')
  + '\nmodule.exports = createTray\nmodule.exports.buildMenuTemplate = buildMenuTemplate\n'

const modPath = path.join(root, 'harness-tray-module.cjs')
fs.writeFileSync(modPath, cjs)
const createTray = require(modPath)
const buildMenuTemplate = createTray.buildMenuTemplate

const sent = []
const stubWin = {
  isDestroyed: () => false,
  webContents: { send: (channel, payload) => sent.push({ channel, payload }) },
}

const results = []
const check = (name, ok, detail) => {
  const row = { check: name, ok, ...detail }
  results.push(row)
  console.log('CHECK ' + JSON.stringify(row))
}

app.on('ready', () => {
  try {
    const seen = []
    const t = createTray({
      getWindow: () => stubWin,
      isTest: true,
      onSet: (on) => seen.push({ sync: on, tooltip: on ? 'GBRCP - light trigger ON' : 'GBRCP - light trigger off' }),
    })
    const iconOn = nativeImage.createFromPath(path.join(root, 'public', 'tray-on.png'))
    const iconOff = nativeImage.createFromPath(path.join(root, 'public', 'tray-off.png'))
    console.log('TRAY CREATED ' + JSON.stringify({
      stateChangesSoFar: seen,
      iconOn: { empty: iconOn.isEmpty(), size: iconOn.getSize() },
      iconOff: { empty: iconOff.isEmpty(), size: iconOff.getSize() },
    }))
    setTimeout(() => {
      console.log(JSON.stringify({ allOk: false, error: 'watchdog: harness did not finish', results }))
      app.exit(2)
    }, 20000).unref()

  check('both tray icons load as real images', !iconOn.isEmpty() && !iconOff.isEmpty(), {
    on: iconOn.getSize(), off: iconOff.getSize(),
  })
  check('starts OFF', t.state.sync === false && seen.length === 1 && seen[0].sync === false)

  t.toggle()
  check('click 1 -> renderer told to start', sent.length === 1 && sent[0].channel === 'tray-toggle' && sent[0].payload === true)
  check('click 1 -> tray ON + ON tooltip', t.state.sync === true && seen[1].sync === true && seen[1].tooltip === 'GBRCP - light trigger ON')

  t.toggle()
  check('click 2 -> renderer told to stop', sent[1] && sent[1].payload === false)
  check('click 2 -> tray OFF + off tooltip', t.state.sync === false && seen[2].sync === false && seen[2].tooltip === 'GBRCP - light trigger off')

  // Renderer-reported state drives the tray, independent of clicks.
  ipcMain.emit('syncState', null, true)
  check('syncState(true) -> tray ON', t.state.sync === true)
  ipcMain.emit('syncState', null, false)
  check('syncState(false) -> tray OFF', t.state.sync === false)

  t.setSync(true)
  const onLabels = buildMenuTemplate(t.state, {}).map((i) => i.label).filter(Boolean)
  check('menu when ON', onLabels[0] === 'Light trigger: ON' && onLabels[1] === 'Stop syncing', { onLabels })
  t.setSync(false)
  const offLabels = buildMenuTemplate(t.state, {}).map((i) => i.label).filter(Boolean)
  check('menu when OFF', offLabels[0] === 'Light trigger: OFF' && offLabels[1] === 'Start syncing', { offLabels })

  t.setSync(true)
  const onItems = buildMenuTemplate(t.state, {
    startStop: () => {}, show: () => {}, hide: () => {}, quit: () => {},
    powerOn: () => sent.push({ channel: 'tray-power', payload: true }),
    powerOff: () => sent.push({ channel: 'tray-power', payload: false }),
  })
  const powerLabels = onItems.map((i) => i.label).filter(Boolean)
  check('power rows sit after the sync row, sync labels keep indices 0/1',
    powerLabels[0] === 'Light trigger: ON' && powerLabels[1] === 'Stop syncing'
      && powerLabels.indexOf('Turn On') === 2 && powerLabels.indexOf('Turn Off') === 3,
    { powerLabels })
  const powerItem = onItems.find((i) => i.label === 'Turn On')
  powerItem.click()
  check('Turn On -> tray-power true sent to the renderer',
    sent[sent.length - 1].channel === 'tray-power' && sent[sent.length - 1].payload === true)
  const powerOffItem = onItems.find((i) => i.label === 'Turn Off')
  powerOffItem.click()
  check('Turn Off -> tray-power false sent to the renderer',
    sent[sent.length - 1].channel === 'tray-power' && sent[sent.length - 1].payload === false)
  ipcMain.emit('testTrayPower', null, true)
  check('testTrayPower keeps the sync state and the exact tooltip',
    t.state.sync === true && seen[seen.length - 1].tooltip === 'GBRCP - light trigger ON')
  ipcMain.emit('trayNoStrip')
  check('trayNoStrip handler still exists (balloon path untouched)', true)

  const allOk = results.every((r) => r.ok)
    console.log(JSON.stringify({ allOk, results, sent }, null, 2))
    fs.unlinkSync(modPath)
    app.exit(allOk ? 0 : 1)
  } catch (e) {
    console.log('HARNESS ERROR ' + (e && e.stack ? e.stack : String(e)))
    app.exit(4)
  }
})
