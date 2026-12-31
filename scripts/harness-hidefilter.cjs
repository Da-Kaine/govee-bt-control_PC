'use strict'
// v1.1.11 harness: the show-all-devices switch for the hide-unsupported rule.
// Plain node, no Electron. Run: node scripts/harness-hidefilter.cjs
// CHECK lines print as `CHECK {...}`; one JSON summary line closes the run.
// Exit codes: 0 = all pass, 1 = failures.
const fs = require('fs')
const path = require('path')

const appVue = fs.readFileSync(path.join(process.cwd(), 'src', 'App.vue'), 'utf8')

const results = []
const check = (name, ok, detail) => {
  const row = { check: name, ok }
  if (detail) row.detail = detail
  results.push(row)
  console.log('CHECK ' + JSON.stringify(row))
}

// 1. show-all switch markup
check('App.vue has the show-all switch markup',
  appVue.includes('id="show-all-check"')
    && appVue.includes(':checked="!hideUnsupported"')
    && appVue.includes('@change="setHideUnsupported(!$event.target.checked)"')
    && appVue.includes('for="show-all-check"'))

// 2. expander must not claim hidden devices while show-all is on
const expander = (appVue.match(/^.*hidden-expander.*$/m) || [''])[0]
check('expander v-if gates on hideUnsupported',
  expander.includes('v-if="hideUnsupported && sortedDevices.unknown.length"'), { expander })

// 3. show-all renders the unknown rows directly
const hiddenRows = (appVue.match(/^.*v-for="device in.*sortedDevices\.unknown.*$/m) || [''])[0]
check('hidden rows render directly when show-all on',
  hiddenRows.includes('(showHidden || !hideUnsupported) ? sortedDevices.unknown : []'), { hiddenRows })

// 4. the method persists via setScanSettings
check('setHideUnsupported persists hideUnsupported via setScanSettings',
  /async setHideUnsupported\(value\) \{[^}]*invoke\(\s*"setScanSettings"\s*,\s*\{\s*hideUnsupported:\s*on\s*\}/.test(appVue))

// 5. behaviour: evaluate the PURE block between the markers
const start = appVue.indexOf('// === BEGIN PURE')
const end = appVue.indexOf('// === END PURE')
let api = null
let evalErr = null
if (start >= 0 && end > start) {
  try {
    const block = appVue.slice(appVue.indexOf('\n', start) + 1, end)
    api = new Function(block + '\nreturn { splitDevices, visibleRowsFor, entrySupported, isUnnamedName };')()
  } catch (e) { evalErr = String(e && e.message ? e.message : e) }
}
check('PURE block evaluates (splitDevices/visibleRowsFor/entrySupported/isUnnamedName)',
  !!api && [api.splitDevices, api.visibleRowsFor, api.entrySupported, api.isUnnamedName].every((f) => typeof f === 'function'),
  { evalErr })

if (api) {
  const LIST = [
    { deviceName: 'MOCK H619E', deviceId: 'AA' },
    { deviceName: 'undefined', deviceId: 'BB' },
    { deviceName: 'Unknown', deviceId: 'CC' },
    { deviceName: 'SomeBrand Light XZ', deviceId: 'DD' },
  ]
  const snapshot = JSON.stringify(LIST)
  const record = { deviceId: 'AA', deviceName: 'MOCK H619E' }

  const s1 = api.splitDevices(LIST, record, true)
  check('hideUnsupported=true: visible 1, hidden 3',
    s1.visible.length === 1 && s1.hidden.length === 3 && s1.visible[0].deviceId === 'AA',
    { visible: s1.visible.map((d) => d.deviceId), hidden: s1.hidden.map((d) => d.deviceId) })
  check('visibleRowsFor keeps hidden rows out when showHidden false',
    api.visibleRowsFor(LIST, record, true, false).length === 1)

  const s2 = api.splitDevices(LIST, record, false)
  check('hideUnsupported=false: visible 4, hidden 0',
    s2.visible.length === 4 && s2.hidden.length === 0,
    { visible: s2.visible.map((d) => d.deviceId), hidden: s2.hidden.map((d) => d.deviceId) })
  check('visibleRowsFor renders every row when show-all on',
    api.visibleRowsFor(LIST, record, false, false).length === 4)
  check('isUnnamedName("undefined") true', api.isUnnamedName('undefined') === true)
  check('input list not mutated', JSON.stringify(LIST) === snapshot)
}

const allOk = results.every((r) => r.ok)
console.log(JSON.stringify({ allOk, results }))
process.exit(allOk ? 0 : 1)
