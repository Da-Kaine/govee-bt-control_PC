// Source + PURE-block harness for the active-mode highlight and command status feedback.
// Extracts the PURE block from LightControls.vue, evals statusLabel, and checks the
// template/method bindings. Also re-runs the capture hot path baseline (harness.mjs).
// Run: node scripts/harness-modefeedback.cjs  (exit 0 = all checks pass)
const fs = require("fs")
const { execSync } = require("child_process")

const results = []
const check = (name, ok) => {
  results.push({ check: name, ok })
  console.log(`CHECK ${JSON.stringify({ check: name, ok })}`)
}

const BASELINE =
  'segments painted: {"1":"#ff7f27","2":"#ff7f27","3":"#ff7f27","4":"#ff7f27","5":"#ff7f27","6":"#7f7f7f","7":"#000000","8":"#000000","9":"#000000","10":"#000000","11":"#000000","12":"#000000","13":"#000000","14":"#7f7f7f","15":"#ff7f27"}'

// Slice out a method body by brace matching so source checks cannot be satisfied
// by copies of the same lines living in another method. Allows methods with params.
function methodBody(src, name) {
  const head = src.search(new RegExp(`(async\\s+)?${name}\\s*\\([^()]*\\)\\s*\\{`))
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

function main() {
  const lc = fs.readFileSync(__dirname + "/../src/components/LightControls.vue", "utf8")

  // PURE block: extract verbatim, eval, exercise statusLabel
  const pure = lc.match(/\/\/ === BEGIN PURE[^\n]*\n([\s\S]*?)\n\/\/ === END PURE ===/)
  check("PURE block present in LightControls.vue", pure !== null)
  let labelOk = false
  if (pure) {
    ;(0, eval)(pure[1])
    labelOk =
      typeof statusLabel === "function" &&
      statusLabel("idle", null) === "idle" &&
      statusLabel("sent", "rainbow") === "sent rainbow" &&
      statusLabel("failed", "rainbow") === "failed rainbow"
  }
  check("statusLabel maps idle/sent/failed labels", labelOk)

  // Data + template bindings
  check("activeMode data field starts null", /activeMode:\s*null/.test(lc))
  check("scene buttons bind active class + aria-pressed",
    lc.includes(':class="activeMode === scene') &&
    lc.includes(':aria-pressed="activeMode === scene'))
  check("music buttons bind active class + aria-pressed",
    lc.includes(':class="activeMode === music') &&
    lc.includes(':aria-pressed="activeMode === music'))
  check("status line bound to statusText in the card",
    lc.includes("Command status: {{ statusText }}"))

  // Click handlers
  const sceneBody = methodBody(lc, "setScene") || ""
  const musicBody = methodBody(lc, "setMusic") || ""
  check("setScene sets activeMode to the scene name", sceneBody.includes("activeMode = scene"))
  check("setMusic sets activeMode to the music name", musicBody.includes("activeMode = music"))
  const onBody = methodBody(lc, "turnOn") || ""
  const offBody = methodBody(lc, "turnOff") || ""
  check("turnOn clears activeMode", onBody.includes("activeMode = null"))
  check("turnOff clears activeMode", offBody.includes("activeMode = null"))

  // Every command path awaits its strip call inside try/catch and updates the status
  const COMMANDS = ["turnOn", "turnOff", "setScene", "setMusic", "brightnessChange", "onChangeHandler", "sendCustomCommand"]
  const cmdOk = COMMANDS.every((n) => {
    const b = methodBody(lc, n)
    return b !== null && b.includes("try") && b.includes("catch") && b.includes("mark(") &&
      b.includes("await this.strip")
  })
  check("all command methods await strip call in try/catch updating status", cmdOk)

  check("no console.log left in LightControls.vue", !/console\.log/.test(lc))

  // Capture hot path baseline must be intact
  const out = execSync("node harness.mjs", {
    cwd: __dirname + "/..",
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  })
  check("harness.mjs prints the capture baseline exactly", out.trim() === BASELINE)

  const allOk = results.every((r) => r.ok)
  console.log(JSON.stringify({ allOk, results }))
  process.exit(allOk ? 0 : 1)
}

main()
