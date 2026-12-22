const { app } = require('electron')
app.on('ready', () => {
  console.log('ELECTRON READY ' + JSON.stringify(process.versions))
  app.exit(0)
})
setTimeout(() => { console.log('WATCHDOG: ready never fired'); app.exit(3) }, 15000)
