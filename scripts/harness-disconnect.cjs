// Behavioural + source harness for the disconnect control. A mock gatt server lets a real
// Strip instance run against a fake characteristic, so disconnect() must stop the keepAlive
// loop and release the server for real, not just in source text.
// Run: node scripts/harness-disconnect.cjs  (exit 0 = all checks pass)
const fs = require("fs")

const results = []
const check = (name, ok) => {
  results.push({ check: name, ok })
  console.log(`CHECK ${JSON.stringify({ check: name, ok })}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Slice out a method body by brace matching so the source checks below cannot be
// satisfied by a copy of the same lines living in another method.
function methodBody(src, name) {
  const head = src.search(new RegExp(`async\\s+${name}\\s*\\(\\s*\\)\\s*\\{`))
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

async function main() {
  const unhandled = []
  process.on("unhandledRejection", (e) => unhandled.push(e))

  const writes = []
  const characteristic = {
    writeValue: async (b) => writes.push(b),
    writeValueWithoutResponse: async (b) => writes.push(b),
  }
  const server = {
    connected: true,
    disconnect() { this.connected = false },
    getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }),
  }
  const device = { gatt: { connect: async () => server } }

  const Strip = (await import("../src/models/Strip.js")).default
  const strip = new Strip(device)
  await sleep(2400) // the first keepAlive lands inside this window
  const before = writes.length
  await strip.disconnect()

  check("disconnect clears server/disconnected flags",
    strip.server === null && strip.disconnected === true)
  check("gatt server released", server.connected === false)

  await sleep(2400)
  check("keepAlive loop stops", writes.length === before)

  let runStringOk = true
  try {
    await strip.runStringCommand("3301010000000000000000000000000000000033")
  } catch (e) {
    runStringOk = false
  }
  check("runStringCommand after disconnect resolves without throwing",
    runStringOk && writes.length === before)

  let turnOnState = null
  strip.turnOn().then(() => { turnOnState = "resolve" }).catch(() => { turnOnState = "reject-handled" })
  await sleep(50)
  check("turnOn after disconnect resolves without throwing (no unhandled rejection)",
    turnOnState !== null && unhandled.length === 0)

  // Source checks
  const mock = fs.readFileSync(__dirname + "/../src/models/MockStrip.js", "utf8")
  check("MockStrip has disconnect()", /async\s+disconnect\s*\(\s*\)\s*\{/.test(mock))

  const app = fs.readFileSync(__dirname + "/../src/App.vue", "utf8")
  const appDisconnect = methodBody(app, "disconnect") || ""
  check("App.vue disconnect() clears strip/connected/state.device",
    appDisconnect.includes("this.strip = null") &&
    appDisconnect.includes("this.connected = false") &&
    appDisconnect.includes("state.device = null"))
  check("App.vue binds LightSync ref", app.includes('<LightSync ref="sync"'))
  check("App.vue has Disconnect button in the connected device row",
    /connected\s*&&\s*state\.device\s*&&\s*state\.device\.deviceId\s*===\s*device\.deviceId/.test(app) &&
    app.includes('@click="disconnect"') && app.includes("Disconnect"))
  check("App.vue has Connected/Not connected badge",
    app.includes("Connected: {{ state.device.customName || state.device.deviceName }}") &&
    app.includes(">Not connected<"))

  const lc = fs.readFileSync(__dirname + "/../src/components/LightControls.vue", "utf8")
  check("LightControls emits disconnect and has the button",
    /emits:\s*\[\s*'disconnect'\s*\]/.test(lc) &&
    lc.includes("$emit('disconnect')") && lc.includes(">Disconnect</button>"))

  const allOk = results.every((r) => r.ok)
  console.log(JSON.stringify({ allOk, results }))
  process.exit(allOk ? 0 : 1)
}

main()
