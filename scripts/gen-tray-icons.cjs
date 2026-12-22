// Generates the tray icons from rgb.ico using Electron's nativeImage:
// tray-on.png = the app icon, tray-off.png = the same pixels dimmed (0.45).
// Run inside Electron: node node_modules/electron/cli.js scripts/gen-tray-icons.cjs
const { app, nativeImage } = require('electron')
const fs = require('fs')
const path = require('path')

const root = process.env.RGB_ROOT || process.cwd()
const src = path.join(root, 'rgb.ico')

app.on('ready', () => {
  const base = nativeImage.createFromPath(src)
  if (base.isEmpty()) {
    console.error('nativeImage could not read ' + src)
    app.exit(1)
    return
  }
  const on = base.resize({ width: 32, height: 32, quality: 'best' })
  const bmp = Buffer.from(on.toBitmap()) // BGRA
  for (let i = 0; i < bmp.length; i += 4) {
    bmp[i] = Math.round(bmp[i] * 0.45)
    bmp[i + 1] = Math.round(bmp[i + 1] * 0.45)
    bmp[i + 2] = Math.round(bmp[i + 2] * 0.45)
  }
  const off = nativeImage.createFromBitmap(bmp, on.getSize())
  fs.writeFileSync(path.join(root, 'public', 'tray-on.png'), on.toPNG())
  fs.writeFileSync(path.join(root, 'public', 'tray-off.png'), off.toPNG())
  console.log(JSON.stringify({
    sourceSize: base.getSize(),
    on: on.getSize(),
    off: off.getSize(),
    onBytes: on.toPNG().length,
    offBytes: off.toPNG().length,
  }))
  app.quit()
})
