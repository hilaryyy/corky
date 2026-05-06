const { app, BrowserWindow, Menu, ipcMain } = require("electron"); // Added ipcMain here
const path = require("path");

function createMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: "corky",
      submenu: [
        { role: "about" },
        { type: "separator" },
        { role: "quit" }
      ]
    }] : []),
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
      ]
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 430,
    height: 293,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    frame: false, 
    icon: path.join(__dirname, 'assets/icon.icns'),
    webPreferences: {
      nodeIntegration: true, 
      contextIsolation: false, 
      autoplayPolicy: 'no-user-gesture-required'
    }
  });

  win.loadFile("index.html");
}

app.whenReady().then(() => {
  createMenu();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// FIXED: Added the listener with the correct hyphenated name
ipcMain.on("quit-app", () => {
  app.quit();
});

// Added this to handle Mac behavior correctly
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});