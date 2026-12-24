// Harness for the brightness byte mapping. Extracts the PURE block from src/models/Strip.js,
// runs it standalone (no electron, no Bluetooth), checks the wire bytes.
// Run: node scripts/harness-brightness.cjs  (exit 0 = all checks pass)
const fs = require("fs")
const os = require("os")
const path = require("path")

const src = fs.readFileSync(path.join(__dirname, "..", "src", "models", "Strip.js"), "utf8")
const start = src.indexOf("// === BEGIN PURE")
const end = src.indexOf("// === END PURE")
if (start === -1 || end === -1) {
  console.log(JSON.stringify({ allOk: false, results: [{ check: "PURE block present", ok: false }] }))
  process.exit(1)
}
const scratch = path.join(process.env.TMPDIR || os.tmpdir(), "brightness-pure.cjs")
fs.writeFileSync(scratch, src.slice(start, end) + "\nmodule.exports = { brightnessPacket, getChecksum }\n")
const { brightnessPacket } = require(scratch)

const results = []
const check = (name, ok) => {
  results.push({ check: name, ok })
  console.log(`CHECK ${JSON.stringify({ check: name, ok })}`)
}

const xorAll = (packet) =>
  packet.match(/[\da-f]{2}/gi).reduce((acc, h) => acc ^ parseInt(h, 16), 0)

const monotonic = () => {
  let prev = -1
  for (let n = 0; n <= 100; n++) {
    const b = parseInt(brightnessPacket(n).slice(4, 6), 16)
    if (b < prev) return false
    prev = b
  }
  return true
}

check("100% sends byte ff", brightnessPacket(100) === "3304ff00000000000000000000000000000000c8")
check("packet is 20 bytes", brightnessPacket(100).length === 40)
check("packet XOR is 0", xorAll(brightnessPacket(100)) === 0)
check("0% sends byte 00", brightnessPacket(0) === "3304000000000000000000000000000000000037")
check("50% sends byte 7f", brightnessPacket(50).slice(4, 6) === "7f")
check("100% byte at 4:6 is ff", brightnessPacket(100).slice(4, 6) === "ff")
check("monotonic 0..100", monotonic())

const allOk = results.every((r) => r.ok)
console.log(JSON.stringify({ allOk, results }))
process.exit(allOk ? 0 : 1)
