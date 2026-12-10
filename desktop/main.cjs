const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app, BrowserWindow, net, protocol } = require('electron')

const host = 'villa://app'
const dist = path.join(__dirname, '..', 'dist')

protocol.registerSchemesAsPrivileged([{
  scheme: 'villa',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}])
app.setAppUserModelId('com.cele.whiteelm')
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-sync')
if (process.env.WHITE_ELM_PROFILE) app.setPath('userData', process.env.WHITE_ELM_PROFILE)

function openWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 930,
    minWidth: 390,
    minHeight: 620,
    title: '白榆温特家别墅',
    backgroundColor: '#120811',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(host + '/')) event.preventDefault()
  })
  win.webContents.session.setPermissionRequestHandler((_wc, _permission, done) => done(false))
  win.webContents.session.webRequest.onBeforeRequest((details, done) => {
    const local = [host + '/', 'blob:' + host, 'data:', 'file:'].some(prefix => details.url.startsWith(prefix))
    done({ cancel: !local })
  })
  win.loadURL(host + '/index.html')
}

app.whenReady().then(() => {
  protocol.handle('villa', async request => {
    try {
      const url = new URL(request.url)
      if (url.hostname !== 'app') return new Response('Not found', { status: 404 })
      const target = path.resolve(dist, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
      const relative = path.relative(dist, target)
      if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return new Response('Not found', { status: 404 })
      return await net.fetch(pathToFileURL(target).href)
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
  openWindow()
})
app.on('window-all-closed', () => app.quit())
