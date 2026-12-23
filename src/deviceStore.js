'use strict'

// Last-device / auto-connect store for the Govee BLE client (SPEC-FEATURES.md F1-F4).
// Plain CommonJS: must load under `node` with no Electron present (harness), so `app`
// is required lazily inside recordPath() and only when no RGB_USER_DATA override is set.

const path = require('path')
const fs = require('fs')

// F4 support rule: a device is supported when its advertised name matches this pattern.
const SUPPORT_PATTERN = /(ihoment|h61|h619e|h619|h3120|govee|bppr|glxy|bawo|anudio|sunlightfly|sunlight)/i

function recordPath() {
  // app is read lazily inside the function so the module loads outside Electron.
  const dir = process.env.RGB_USER_DATA || require('electron').app.getPath('userData')
  return path.join(dir, 'lastDevice.json')
}

// Pre-rename userData: Electron names userData after package.json name, so before the
// v1.1.0 rename the record lived in %APPDATA%\rgb. RGB_LEGACY_USER_DATA pins it for
// the harness, same as RGB_USER_DATA pins the current dir.
function legacyRecordPath() {
  const dir = process.env.RGB_LEGACY_USER_DATA
    || path.join(require('electron').app.getPath('appData'), 'rgb')
  return path.join(dir, 'lastDevice.json')
}

// One-time migration at app data init (v1.1.1): the rename moved userData from
// %APPDATA%\rgb to %APPDATA%\govee-bt-control-pc, orphaning lastDevice.json. When the
// current record is missing and a valid legacy record exists, copy it in. Copy only —
// never move, never delete the legacy file. Current record wins when both exist; a
// corrupt legacy file is ignored and current state stays untouched. Never throws.
function migrate() {
  const file = recordPath()
  if (fs.existsSync(file)) return false
  try {
    const rec = JSON.parse(fs.readFileSync(legacyRecordPath(), 'utf8'))
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.copyFileSync(legacyRecordPath(), file)
    return true
  } catch (e) {
    return false // missing or corrupt legacy: leave current state untouched
  }
}

// load() -> record | null. Missing/invalid file is null, never a throw.
function load() {
  try {
    const rec = JSON.parse(fs.readFileSync(recordPath(), 'utf8'))
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return null
    return rec
  } catch (e) {
    return null
  }
}

// save(patch) merges into the existing record (or creates one) and returns the merged
// record. Writes are atomic: write `<file>.tmp` then renameSync over the target.
function save(patch) {
  const merged = Object.assign({}, load() || {}, patch || {})
  const file = recordPath()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(merged, null, 2))
  fs.renameSync(tmp, file)
  return merged
}

// Unnamed / placeholder names are hidden by F4 (only when hideUnsupported applies).
function isUnnamed(name) {
  if (!name) return true
  const s = String(name).trim()
  return s === '' || s === 'undefined' || s === 'null' || s === 'Unknown'
}

function isSupported(name) {
  return !!name && SUPPORT_PATTERN.test(String(name))
}

// Each entry gains `supported` (bool) and `isLast` (true when deviceId equals the
// remembered deviceId). Input entries are not mutated.
function enrich(device, record) {
  return Object.assign({}, device, {
    supported: isSupported(device && device.deviceName),
    isLast: !!(record && record.deviceId && device && device.deviceId === record.deviceId),
  })
}

// filterDevices(list, record) — PURE (no Electron, no fs): returns {visible, hidden}.
// When record.hideUnsupported is true (default when the record is absent), drop entries
// whose deviceName is falsy / 'undefined' / 'null' / 'Unknown' AND entries that do not
// match SUPPORT_PATTERN; hidden entries are the ones the "show N hidden" toggle reveals.
function filterDevices(list, record) {
  const devices = Array.isArray(list) ? list : []
  const hideUnsupported = !(record && record.hideUnsupported === false)
  const visible = []
  const hidden = []
  for (const device of devices) {
    const entry = enrich(device, record)
    if (hideUnsupported && (isUnnamed(entry.deviceName) || !entry.supported)) {
      hidden.push(entry)
    } else {
      visible.push(entry)
    }
  }
  return { visible, hidden }
}

// pickAuto(list, record) — PURE (no Electron, no fs): returns the remembered deviceId
// when auto-connect applies and the device is in `list`, else null.
function pickAuto(list, record) {
  if (!record || !record.autoConnect || !record.deviceId) return null
  const devices = Array.isArray(list) ? list : []
  for (const device of devices) {
    if (device && device.deviceId === record.deviceId) return record.deviceId
  }
  return null
}

module.exports = { recordPath, load, save, filterDevices, pickAuto, SUPPORT_PATTERN, migrate }
