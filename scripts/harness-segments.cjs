// Source + PURE-block harness for the Video Sync segment layout validation.
// Extracts the PURE block from LightSync.vue, evals validateSegments, exercises it on
// junk layouts, checks the Save/Sync Colors bindings, and compares the accepted numbers
// with the segmentsMap keys in src/models/Strip.js (read-only). Also re-runs the capture
// hot path baseline (harness.mjs).
// Run: node scripts/harness-segments.cjs  (exit 0 = all checks pass)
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
// by copies of the same lines living in another method.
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
  const ls = fs.readFileSync(__dirname + "/../src/components/LightSync.vue", "utf8")

  // PURE block: extract verbatim, eval, exercise validateSegments
  const pure = ls.match(/\/\/ === BEGIN PURE[^\n]*\n([\s\S]*?)\n\/\/ === END PURE ===/)
  check("PURE block present in LightSync.vue", pure !== null)
  if (pure) (0, eval)(pure[1])
  check("validateSegments is defined", typeof validateSegments === "function")

  // Empty fields: ok=false and the problem names the field
  const empty = validateSegments({ left: "", right: "", top: "", bottom: "" })
  check("empty fields report ok=false, count=0, field named",
    empty.ok === false && empty.count === 0 &&
    ["left", "right", "top", "bottom"].every((n) => empty.problems.some((p) => p.includes(n))))

  // Duplicate across fields: both field names in the problem
  const dup = validateSegments({ left: "1,2", right: "2", top: "3", bottom: "4" })
  check("duplicate segment reported with both field names",
    dup.ok === false &&
    dup.problems.some((p) => p.includes("left") && p.includes("right") && p.includes("2")))

  // Out of range on both ends
  const range = validateSegments({ left: "0", right: "16", top: "3", bottom: "4" })
  check("out-of-range 0 and 16 reported",
    range.ok === false &&
    range.problems.some((p) => p.includes("left") && p.includes("0")) &&
    range.problems.some((p) => p.includes("right") && p.includes("16")))

  // Non-numeric token
  const junk = validateSegments({ left: "a", right: "1", top: "2", bottom: "3" })
  check("non-numeric token reported",
    junk.ok === false && junk.problems.some((p) => p.includes("left") && p.includes("a")))

  // Whitespace inside a field normalizes to "1,2,3"
  const space = validateSegments({ left: " 1, 2 ,3", right: "4", top: "5", bottom: "6" })
  check("spaced field normalizes to 1,2,3",
    space.ok === true && space.normalized.left === "1,2,3" && space.count === 6)

  // Trailing and repeated commas are tolerated
  const commas = validateSegments({ left: "1,2,,3,", right: "4", top: "5", bottom: "6" })
  check("extra/trailing commas tolerated",
    commas.ok === true && commas.normalized.left === "1,2,3" && commas.count === 6)

  // All 15 segments covered
  const full = validateSegments({
    left: "1,2,3,4",
    right: "5,6,7,8",
    top: "9,10,11,12",
    bottom: "13,14,15",
  })
  check("all 15 segments map, count=15", full.ok === true && full.count === 15)

  // Normalized output re-validates identically (idempotent)
  const again = validateSegments(full.normalized)
  check("normalized output re-validates (idempotent)",
    again.ok === true && JSON.stringify(again.normalized) === JSON.stringify(full.normalized))

  // Source: save() runs validateSegments and persists the normalized values
  const saveBody = methodBody(ls, "save") || ""
  check("save() calls validateSegments and stores normalized values",
    saveBody.includes("validateSegments(") &&
    saveBody.includes("check.normalized") &&
    saveBody.includes('localStorage.setItem("segments"'))

  // Source: status line under Save with aria-live, and the Sync Colors gate
  check("status line has id=segment-status + aria-live=polite",
    ls.includes('id="segment-status"') && ls.includes('aria-live="polite"'))
  const syncButton = ls.match(/<button[^>]*>\s*Sync Colors\s*<\/button>/)
  check("Sync Colors is gated on segCheck.ok",
    syncButton !== null && syncButton[0].includes(':disabled="!segCheck.ok"'))
  check("mapped count is shown and the label typo is fixed",
    ls.includes("{{ segCheck.count }}") && ls.includes("Segments format") && !ls.includes("formart"))

  // Accepted numbers must be exactly the segmentsMap keys in Strip.js (read-only)
  const strip = fs.readFileSync(__dirname + "/../src/models/Strip.js", "utf8")
  const mapBlock = strip.match(/let segmentsMap = \{([\s\S]*?)\n\}/)
  const keys = mapBlock
    ? [...mapBlock[1].matchAll(/(\d+)\s*:/g)].map((m) => Number(m[1])).sort((a, b) => a - b)
    : []
  const accepted = []
  for (let k = 0; k <= 20; k++) {
    const r = validateSegments({ left: String(k), right: "", top: "", bottom: "" })
    if (!r.problems.some((p) => p.startsWith("left"))) accepted.push(k)
  }
  check("accepted numbers match segmentsMap keys",
    keys.length === 15 && accepted.join() === keys.join())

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
