'use strict'

import { app, protocol, BrowserWindow, ipcMain } from 'electron'
import { createProtocol } from 'vue-cli-plugin-electron-builder/lib'
import installExtension, { VUEJS3_DEVTOOLS } from 'electron-devtools-installer'
import createTray from './tray'
const isDevelopment = process.env.NODE_ENV !== 'production'
// --traytest opens the ipc hook a verification run uses to fire the tray click
// handler; it is not set in normal runs.
const TRAY_TEST = process.argv.includes('--traytest')
const path = require('path')
const fs = require('fs')
// Last-device + auto-connect store (SPEC-FEATURES.md F1-F4). webpack transpiles the
// main process, so a plain CommonJS require is fine here.
const deviceStore = require('./deviceStore')

const MOCK = process.argv.includes('--mock')
const MOCK_LOG = (process.argv.find(a => a.startsWith('--mocklog=')) || '').split('=')[1] || null

// Scheme must be registered before the app is ready
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { secure: true, standard: true } }
])

// Redirect userData to a local 'data' folder for true portability
if (!isDevelopment) {
  let dataPath;
  if (process.platform === 'win32' && process.env.PORTABLE_EXECUTABLE_DIR) {
    dataPath = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data');
  } else if (process.platform === 'linux' && process.env.APPIMAGE) {
    dataPath = path.join(path.dirname(process.env.APPIMAGE), 'data');
  }

  if (dataPath) {
    app.setPath('userData', dataPath);
  }
}

let listeners = {
  deviceSelected: null
}
// One-shot flag: ipcMain.on('armAutoConnect') marks the NEXT select-bluetooth-device
// event as an explicit auto-connect attempt (the renderer's CONNECT LAST button).
let armAutoConnectOnce = false
async function createWindow() {
  // Create the browser window.
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {

      // Use pluginOptions.nodeIntegration, leave this alone
      // See nklayman.github.io/vue-cli-plugin-electron-builder/guide/security.html#node-integration for more info
      nodeIntegration: true,
      contextIsolation: false,
      enableRemoteModule: true,
    },
  })
  win.webContents.on('select-bluetooth-device', (event, deviceList, callback) => {
    event.preventDefault()
    listeners.deviceSelected = callback
    // F4: send only supported, named devices; report how many were hidden.
    const record = deviceStore.load()
    const { visible, hidden } = deviceStore.filterDevices(deviceList, record)
    win.webContents.send('deviceList', visible)
    win.webContents.send('hiddenCount', hidden.length)
    // F2: auto-pick the remembered device when it is in the list. pickAuto already
    // returns null when autoConnect is falsy, the record is null, or the id is absent.
    // The armed flag makes the next event an explicit attempt; it is consumed here.
    const auto = deviceStore.pickAuto(deviceList, record)
    const armed = armAutoConnectOnce
    armAutoConnectOnce = false
    if (auto && (armed || record.autoConnect)) {
      console.log('AUTOCONNECT ' + auto)
      callback(auto)
    }
    // Otherwise the callback stays pending: the renderer's Connect button uses the
    // existing ipcMain.on('deviceSelected') path.
  })
  ipcMain.handle('isMock', () => MOCK)
  ipcMain.on('mockLog', (event, line) => {
    if (MOCK_LOG) fs.appendFileSync(MOCK_LOG, line + '\n')
  })
  ipcMain.on('deviceSelected', (event, deviceId) => {
    listeners.deviceSelected(deviceId); //reference to callback of win.webContents.on('select-bluetooth-device'...)   
  })
  // F1: every connect records the device; `uses` increments on the existing record.
  ipcMain.handle('getLastDevice', () => deviceStore.load())
  ipcMain.on('rememberDevice', (event, payload) => {
    const deviceId = payload && payload.deviceId
    if (!deviceId) return
    const prev = deviceStore.load()
    const uses = (prev && Number(prev.uses)) || 0
    deviceStore.save({
      deviceId,
      deviceName: payload.deviceName,
      uses: uses + 1,
      lastUsed: new Date().toISOString(),
    })
  })
  // Scan settings, defaults true/true when no record exists yet.
  ipcMain.handle('getScanSettings', () => {
    const record = deviceStore.load()
    return {
      autoConnect: record && record.autoConnect !== undefined ? record.autoConnect : true,
      hideUnsupported: record && record.hideUnsupported !== undefined ? record.hideUnsupported : true,
    }
  })
  ipcMain.handle('setScanSettings', (event, patch) => deviceStore.save(patch || {}))
  ipcMain.on('armAutoConnect', () => {
    armAutoConnectOnce = true
  })
  // Notification-area icon: left-click toggles the light trigger (video sync).
  const tray = createTray({ getWindow: () => win, isTest: TRAY_TEST })
  // Startup auto-scan: App.vue stages one requestDevice on mount; the window's
  // first click fires it, armAutoConnect (ipcMain.on above) makes the next
  // select-bluetooth-device event an explicit auto-pick, and pickAuto resolves
  // the stored callback with the remembered device id. Web Bluetooth demands
  // that first click: a window with no gesture can never complete the chooser.

  if (process.env.WEBPACK_DEV_SERVER_URL) {
    // Load the url of the dev server if in development mode
    await win.loadURL(process.env.WEBPACK_DEV_SERVER_URL)
    if (!process.env.IS_TEST) win.webContents.openDevTools()
  } else {
    createProtocol('app')
    // Load the index.html when not in development
    win.loadURL('app://./index.html')
  }
}

// Quit when all windows are closed.
app.on('window-all-closed', () => {
  // On macOS it is common for applications and their menu bar
  // to stay active until the user quits explicitly with Cmd + Q
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  // On macOS it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.on('ready', async () => {
  deviceStore.migrate() // v1.1.1: one-time copy of legacy %APPDATA%\rgb lastDevice.json
  if (isDevelopment && !process.env.IS_TEST) {
    // Install Vue Devtools
    try {
      await installExtension(VUEJS3_DEVTOOLS)
    } catch (e) {
      console.error('Vue Devtools failed to install:', e.toString())
    }
  }
  createWindow()
})

// Exit cleanly on request from parent process in development mode.
if (isDevelopment) {
  if (process.platform === 'win32') {
    process.on('message', (data) => {
      if (data === 'graceful-exit') {
        app.quit()
      }
    })
  } else {
    process.on('SIGTERM', () => {
      app.quit()
    })
  }
}
