// Behavioural + source harness for the honest connection state (v1.1.6).
// A stub gatt lets a real Strip run against a fake characteristic, so ready/readyPromise
// must flip for real; App.connect/awaitReady/disconnect run against injected stubs so the
// UI state machine is checked as behaviour, not just as source text.
// Run: node scripts/harness-connectstate.cjs  (exit 0 = all checks pass)
const fs = require("fs")

const results = []
const check = (name, ok) => {
  results.push({ check: name, ok })
  console.log(`CHECK ${JSON.stringify({ check: name, ok })}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Slice a method body by brace matching (async methods, any params), so source checks
// cannot be satisfied by a copy of the same lines living in another method.
function methodBody(src, name) {
  const head = src.search(new RegExp(`async\\s+${name}\\s*\\([^)]*\\)\\s*\\{`))
  if (head === -1) return null
  let depth = 0
  for (let i = head; i < src.length; i++) {
    if (src[i] === "{") depth++
    else if (src[i] === "}") {
      depth--
      if (depth === 0) return src.slice(src.indexOf("{", head) + 1, i)
    }
  }
  return null
}

function makeCharacteristic() {
  return { writeValue: async () => {}, writeValueWithoutResponse: async () => {} }
}
function makeServer() {
  return {
    connected: true,
    connect: async () => {},
    disconnect() { this.connected = false },
    getPrimaryService: async () => ({ getCharacteristic: async () => makeCharacteristic() }),
  }
}

// Run one extracted App.vue method body against injected stubs. The body runs inside an
// async closure (the bodies contain await); bare identifiers resolve to the parameters,
// this.<field> resolves to the fake component instance.
// eval here is test-only: the string is this repo's own source file, read from disk,
// never untrusted input.
function runBody(body, fakeThis, globals = {}, locals = {}) {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const gnames = ["state", "localStorage", "ipcRenderer", "window", "MockStrip",
    "setTimeout", "clearTimeout"]
  const names = [...gnames, ...Object.keys(locals)]
  const f = AsyncFunction(...names, `with (this) {\n${body}\n}`)
  const storage = fakeThis.__storage
  const ls = {
    getItem: (k) => (k in storage ? storage[k] : null),
    setItem: (k, v) => { storage[k] = v },
  }
  const g = {
    state: fakeThis.state, localStorage: ls, ipcRenderer: null,
    window: { strip: null }, MockStrip: class { },
    setTimeout, clearTimeout, ...globals,
  }
  // Parameters bind by position, so pass every global value in names order, then the locals.
  // fakeThis is the this-target, so the body's writes land where the asserts read them.
  const vals = gnames.map((n) => g[n])
  return f.call(Object.assign(fakeThis, g), ...vals, ...Object.values(locals))
}

function mkFakeThis() {
  return {
    connected: false, connecting: false, connectStalled: false, stallTimer: null,
    strip: null, state: { device: null }, lastConnectedId: null,
    $refs: { sync: null },
    refreshLastDevice: async () => {},
    __storage: {},
  }
}

async function main() {
  const stripSrc = fs.readFileSync(__dirname + "/../src/models/Strip.js", "utf8")
  const mockSrc = fs.readFileSync(__dirname + "/../src/models/MockStrip.js", "utf8")
  const app = fs.readFileSync(__dirname + "/../src/App.vue", "utf8")

  // Stub window before loading MockStrip: its log() writes through window.ipcRenderer,
  // and node has no window, so every constructor log line threw before.
  global.window = { ipcRenderer: { send: () => {} }, cap: null, strip: null }

  const Strip = (await import("../src/models/Strip.js")).default
  const MockStrip = (await import("../src/models/MockStrip.js")).default

  // --- source: Strip readiness flags ---
  const ctor = stripSrc.slice(stripSrc.indexOf("constructor("), stripSrc.indexOf("async createServer"))
  check("Strip constructor sets ready=false and creates readyPromise before createServer",
    ctor.includes("this.ready = false") &&
    ctor.includes("this.readyPromise = new Promise") &&
    ctor.indexOf("this.readyPromise") < ctor.indexOf("this.createServer()"))
  const cs = methodBody(stripSrc, "createServer") || ""
  check("Strip createServer resets ready=false on re-entry", cs.includes("this.ready = false"))
  check("Strip sets ready=true after the characteristic is acquired",
    cs.includes("this.ready = true") &&
    cs.indexOf("this.characteristic =") < cs.indexOf("this.ready = true") &&
    cs.includes("this._resolveReady(true)"))
  check("Strip disconnect clears ready",
    (methodBody(stripSrc, "disconnect") || "").includes("this.ready = false"))
  check("keepAlive cadence untouched (sleep(2000) + retry recursion intact)",
    cs.includes("await sleep(2000)") && cs.includes("return this.createServer()"))
  check("MockStrip exposes ready=true and a ready promise",
    mockSrc.includes("this.ready = true") && mockSrc.includes("this.readyPromise"))

  // --- source: App.vue state + bindings ---
  check("App data declares connecting and connectStalled",
    /\bconnecting:\s*false\b/.test(app) && /\bconnectStalled:\s*false\b/.test(app))
  const connectBody = methodBody(app, "connect") || ""
  check("connect(device) sets connecting=true", connectBody.includes("this.connecting = true"))
  check("connect does NOT set connected=true for a real device (only inside the mock branch)",
    connectBody.includes("device.mock") &&
    connectBody.indexOf("this.connected = true") > connectBody.indexOf("device.mock") &&
    !connectBody.slice(0, connectBody.indexOf("device.mock")).includes("this.connected = true"))
  const readyBody = methodBody(app, "awaitReady") || ""
  check("awaitReady races readyPromise against a single 20000 ms stall deadline",
    readyBody.includes("strip.readyPromise") && readyBody.includes("20000") &&
    readyBody.includes("setTimeout") && !readyBody.includes("setInterval"))
  check("stall path sets connectStalled and keeps connected false",
    readyBody.includes("this.connectStalled = true") &&
    readyBody.indexOf("this.connected = true") < readyBody.indexOf("this.connectStalled = true"))
  check("awaitReady cancels when the strip was replaced (disconnect while connecting)",
    readyBody.includes("this.strip !== strip"))
  const discBody = methodBody(app, "disconnect") || ""
  check("disconnect clears connecting, connectStalled and the stall timer",
    discBody.includes("this.connecting = false") &&
    discBody.includes("this.connectStalled = false") &&
    discBody.includes("clearTimeout(this.stallTimer)"))
  const rrd = methodBody(app, "runRequestDevice") || ""
  check("runRequestDevice awaits strip readiness after creating the strip",
    rrd.includes("this.strip = strip") &&
    rrd.indexOf("this.strip = strip") < rrd.indexOf("this.awaitReady(strip)"))
  check("header badge: success / connecting spinner / stalled / not connected",
    app.includes("Connected: {{ state.device.customName || state.device.deviceName }}") &&
    app.includes('class="badge bg-warning text-dark me-2">Connecting - no response from {{') &&
    app.includes('class="badge bg-warning text-dark me-2"><span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Connecting: {{') &&
    app.includes(">Not connected<"))
  check("row button: disabled while connecting, spinner + Connecting... label, Disconnect available",
    app.includes(':disabled="connected || (connectingTo(device) && !connectStalled)"') &&
    app.includes('v-if="connectingTo(device) && !connectStalled" class="spinner-border') &&
    app.includes("'Connecting...'") &&
    app.includes('v-if="(connected && state.device && state.device.deviceId === device.deviceId) || connectingTo(device)"') &&
    app.includes('@click="disconnect"'))
  const scanBody = methodBody(app, "scan") || ""
  check("scan() re-entry guard intact",
    /if\s*\(\s*this\.scanning\s*\)\s*return\b/.test(scanBody) &&
    scanBody.includes("this.scanning = true") && scanBody.includes("finally"))
  const syncSrc = fs.readFileSync(__dirname + "/../src/components/LightSync.vue", "utf8")
  check("capture hot path untouched (LightSync has no connecting/connectStalled)",
    !syncSrc.includes("connecting") && !syncSrc.includes("connectStalled"))

  // --- behavioural: Strip readiness ---
  const server = makeServer()
  const goodDevice = { gatt: { connect: async () => server } }
  const strip = new Strip(goodDevice)
  check("Strip ready=false at construction, readyPromise created",
    strip.ready === false && strip.readyPromise instanceof Promise)
  await sleep(150)
  const resolved = await Promise.race([strip.readyPromise, sleep(50).then(() => "pending")])
  check("Strip becomes ready after the characteristic is acquired",
    strip.ready === true && resolved === true)

  const logSave = console.log
  console.log = () => {} // silence Strip's retry logging for the failing-gatt section
  const failDevice = { gatt: { connect: async () => { throw new Error("no gatt") } } }
  const strip2 = new Strip(failDevice)
  await sleep(300)
  console.log = logSave
  const raced = await Promise.race([strip2.readyPromise, sleep(50).then(() => "pending")])
  check("failing gatt keeps ready=false and the ready promise unresolved",
    strip2.ready === false && raced === "pending")

  const mockStrip = new MockStrip({ name: "Mock", id: "x" })
  const mockResolved = await Promise.race([mockStrip.readyPromise, sleep(50).then(() => "pending")])
  check("MockStrip is ready immediately", mockStrip.ready === true && mockResolved === true)

  // --- behavioural: App.connect / awaitReady / disconnect via extracted bodies ---
  const fake = mkFakeThis()
  await runBody(connectBody, fake, {},
    { device: { deviceId: "AA:BB:CC:DD:EE:FF", deviceName: "Strip A" } })
  // connect() writes via the injected localStorage stub; read it back.
  const lsAfter = { ...fake.__storage }
  check("connect(real device): connecting=true, connected stays false, localStorage bookkeeping kept",
    fake.connecting === true && fake.connected === false &&
    fake.state.device.deviceId === "AA:BB:CC:DD:EE:FF" &&
    lsAfter.lastConnectedId === "AA:BB:CC:DD:EE:FF" && lsAfter.lastConnectedName === "Strip A")

  const fakeMock = mkFakeThis()
  const mockDevice = { deviceId: "MOCK1", deviceName: "Mock Strip", mock: true }
  await runBody(connectBody, fakeMock, { MockStrip: class { } }, { device: mockDevice })
  check("connect(mock device): connected=true, connecting=false",
    fakeMock.connected === true && fakeMock.connecting === false && fakeMock.strip !== null)

  const fakeStalled = mkFakeThis()
  fakeStalled.connecting = true
  fakeStalled.connectStalled = true
  await runBody(connectBody, fakeStalled, {},
    { device: { deviceId: "AA:BB:CC:DD:EE:FF", deviceName: "Strip A" } })
  check("stalled connect re-arms (connectStalled frees the guard)",
    fakeStalled.connectStalled === false && fakeStalled.connecting === true)

  const readyFake = mkFakeThis()
  readyFake.strip = { readyPromise: Promise.resolve(true) }
  readyFake.connecting = true
  await runBody(readyBody, readyFake, {}, { strip: readyFake.strip })
  check("awaitReady: ready resolution sets connected=true, connecting=false",
    readyFake.connected === true && readyFake.connecting === false && readyFake.stallTimer === null)

  const stallFake = mkFakeThis()
  stallFake.strip = { readyPromise: new Promise(() => {}) }
  stallFake.connecting = true
  const seenMs = []
  await runBody(readyBody, stallFake, {
    setTimeout: (fn, ms) => { seenMs.push(ms); setImmediate(fn); return 7 },
    clearTimeout: () => {},
  }, { strip: stallFake.strip })
  check("awaitReady: 20000 ms stall deadline fires, connectStalled set, connected stays false",
    seenMs.length === 1 && seenMs[0] === 20000 &&
    stallFake.connectStalled === true && stallFake.connected === false &&
    stallFake.stallTimer === null)

  const cancelFake = mkFakeThis()
  // delete (not null): a strip property on fakeThis would shadow the strip parameter
  // inside `with (this)` and the guard would compare null against null.
  delete cancelFake.strip // disconnect() replaced the strip
  await runBody(readyBody, cancelFake,
    { setTimeout: (fn) => { fn(); return 1 }, clearTimeout: () => {} },
    { strip: { readyPromise: Promise.resolve(true) } })
  check("awaitReady cancels after disconnect (no late connected=true)",
    cancelFake.connected === false)

  const discFake = mkFakeThis()
  discFake.strip = { disconnect: async () => {} }
  discFake.connected = true
  discFake.connecting = true
  discFake.connectStalled = true
  discFake.stallTimer = 7
  const cleared = []
  await runBody(discBody, discFake, { clearTimeout: (t) => cleared.push(t) })
  check("disconnect(): connecting, connectStalled cleared and stall timer cancelled",
    discFake.connecting === false && discFake.connectStalled === false &&
    discFake.stallTimer === null && cleared.length === 1 && cleared[0] === 7 &&
    discFake.strip === null && discFake.state.device === null)

  const allOk = results.every((r) => r.ok)
  console.log(JSON.stringify({ allOk, results }))
  process.exit(allOk ? 0 : 1)
}

main()
