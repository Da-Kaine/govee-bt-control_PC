const { defineConfig } = require('@vue/cli-service')
module.exports = defineConfig({
  publicPath: process.env.NODE_ENV === 'production' ? './' : '/',
  transpileDependencies: true,
  pluginOptions: {
    electronBuilder: {
      nodeIntegration: true,
      // Extra args handed to the Electron main process on electron:serve.
      // Set RGB_MAIN_ARGS="--mock --mocklog=path" to run the app in mock mode.
      mainProcessArgs: process.env.RGB_MAIN_ARGS
        ? process.env.RGB_MAIN_ARGS.split(" ")
        : [],
      // List native deps here if they don't work
      externals: ['electron'],
      // If you are using Yarn Workspaces, you may have multiple node_modules folders
      // List them all here so that VCP Electron Builder can find them
      nodeModulesPath: ['./node_modules'],
      builderOptions: {
        // options placed here will be merged with default configuration and passed to electron-builder
        productName: "govee-bt-control_PC",
        artifactName: "${productName}-Portable-${version}.${ext}",
        win: {
          icon: "./rgb.ico",
          target: [
            {
              target: "portable",
              arch: [
                "x64",
                "ia32"
              ]
            }
          ]
        },
        linux: {
          target: [
            "AppImage"
          ]
        }
      }
    }
  }
})
