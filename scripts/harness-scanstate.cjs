// Source-level harness for the scanning state in src/App.vue. Nothing is executed:
// the SCAN button's disabled/spinner/'Scanning...' feedback is only real if scan()
// sets this.scanning and clears it on every path, so that is checked as source text.
// Run: node scripts/harness-scanstate.cjs  (exit 0 = all checks pass)
const fs = require("fs")

const app = fs.readFileSync(__dirname + "/../src/App.vue", "utf8")

// Slice out the scan() method body by brace matching so the checks below cannot be
// satisfied by a copy of the same lines living in another method.
function scanBody(src) {
  const head = src.search(/async\s+scan\s*\(\s*\)\s*\{/)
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

const results = []
const check = (name, ok) => {
  results.push({ check: name, ok })
  console.log(`CHECK ${JSON.stringify({ check: name, ok })}`)
}

const body = scanBody(app) || ""
check("scan() has a re-entry guard", /if\s*\(\s*this\.scanning\s*\)\s*return\b/.test(body))
check("scan() sets scanning true", /this\.scanning\s*=\s*true\b/.test(body))
check("scan() clears scanning in a finally block",
  /\bfinally\b/.test(body) && /this\.scanning\s*=\s*false\b/.test(body))
check("template still binds the scanning feedback",
  app.includes(':disabled="scanning"') &&
  app.includes('v-if="scanning"') &&
  app.includes("'Scanning...'"))

const allOk = results.every((r) => r.ok)
console.log(JSON.stringify({ allOk, results }))
process.exit(allOk ? 0 : 1)