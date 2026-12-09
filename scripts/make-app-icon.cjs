const sharp = require('sharp')

// App icon = the tray ON icon at 256x256 on a solid dark plate, so electron-builder
// has a real >=256px .png for the Windows icon.
;(async () => {
  const base = sharp({ create: { width: 256, height: 256, channels: 4, background: '#0d1419' } })
  const art = await sharp('public/tray-on.png').resize(184, 184, { kernel: 'lanczos3' }).toBuffer()
  await base
    .composite([{ input: art, left: 36, top: 36 }])
    .flatten({ background: '#0d1419' })
    .png()
    .toFile('public/icon-256.png')
  console.log('public/icon-256.png written')
})()
