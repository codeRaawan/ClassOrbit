const { app, BrowserWindow, ipcMain, dialog, Menu, Tray } = require("electron");
const path = require("path");
const fs = require("fs");
const net = require("net");
const http = require("http");
const { spawn } = require("child_process");

let mainWindow = null;
let serverProcess = null;
let serverPort = process.env.PORT ? parseInt(process.env.PORT, 10) : 3456;
let serverUrl = `http://localhost:${serverPort}`;

// Check if a specific TCP port is already open
function isPortInUse(port) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(800);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, "127.0.0.1");
  });
}

// Strictly verify that the server responding on this port is ClassOrbit, NOT another project (e.g. HaatFul)
function isClassOrbitServer(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, { timeout: 1200 }, (res) => {
      if (res.statusCode !== 200) {
        return resolve(false);
      }
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        try {
          const json = JSON.parse(body);
          resolve(json && json.app === "ClassOrbit");
        } catch {
          resolve(false);
        }
      });
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

// Find an unoccupied port starting from a preferred port
async function findAvailablePort(startPort = 3456) {
  let port = startPort;
  for (let i = 0; i < 50; i++) {
    const inUse = await isPortInUse(port);
    if (!inUse) {
      return port;
    }
    port++;
  }
  return startPort;
}

// Wait for Next.js ClassOrbit server to be completely ready
async function waitForServer(port, maxAttempts = 60) {
  for (let i = 0; i < maxAttempts; i++) {
    const isCO = await isClassOrbitServer(port);
    if (isCO) {
      await new Promise((r) => setTimeout(r, 400));
      return true;
    }
    // Also check if TCP port opened while Next.js routes are compiling
    const tcpOpen = await isPortInUse(port);
    if (tcpOpen && i > 15) {
      // If port is listening and compiling, give it a moment
      await new Promise((r) => setTimeout(r, 800));
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  return false;
}

function getAppRootDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "app")
    : path.join(__dirname, "..");
}

function createMainWindow() {
  const appRootDir = getAppRootDir();
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 720,
    title: "ClassOrbit — School & Coaching Management System",
    backgroundColor: "#F8FAFC",
    icon: path.join(appRootDir, "public/favicon.ico"),
    webPreferences: {
      preload: path.join(appRootDir, "electron/preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

  // Auto-retry loading if Next.js is completing its first compile
  mainWindow.webContents.on("did-fail-load", (event, errorCode, errorDescription) => {
    console.log(`Desktop shell connecting to local server (${errorDescription}). Retrying...`);
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(serverUrl);
      }
    }, 1500);
  });

  // Keep internal navigation strictly inside the Electron desktop window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(serverUrl)) {
      mainWindow?.loadURL(url);
      return { action: "deny" };
    }
    const { shell } = require("electron");
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(serverUrl)) {
      event.preventDefault();
      const { shell } = require("electron");
      shell.openExternal(url);
    }
  });

  // Load app URL
  mainWindow.loadURL(serverUrl);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // Build Desktop Application Menu
  const menuTemplate = [
    {
      label: "ClassOrbit",
      submenu: [
        {
          label: "Dashboard Overview",
          accelerator: "CmdOrCtrl+H",
          click: () => mainWindow?.loadURL(`${serverUrl}/`),
        },
        {
          label: "Student Information System",
          accelerator: "CmdOrCtrl+S",
          click: () => mainWindow?.loadURL(`${serverUrl}/students`),
        },
        {
          label: "Fee Management & Schedules",
          accelerator: "CmdOrCtrl+F",
          click: () => mainWindow?.loadURL(`${serverUrl}/fees`),
        },
        {
          label: "Payments & Receipts",
          accelerator: "CmdOrCtrl+P",
          click: () => mainWindow?.loadURL(`${serverUrl}/payments`),
        },
        { type: "separator" },
        {
          label: "Settings & Storage Configuration",
          click: () => mainWindow?.loadURL(`${serverUrl}/settings`),
        },
        { type: "separator" },
        {
          label: "Exit ClassOrbit",
          accelerator: "CmdOrCtrl+Q",
          click: () => app.quit(),
        },
      ],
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
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Institutional Setup Wizard",
          click: () => mainWindow?.loadURL(`${serverUrl}/setup`),
        },
        { type: "separator" },
        {
          label: "About ClassOrbit Desktop",
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "About ClassOrbit",
              message: "ClassOrbit Desktop — Enterprise Edition",
              detail:
                "Version 1.0.0 (Production Desktop Release)\n\nEquipped with LinkedIn-inspired information architecture, Excel spreadsheet interactive tables, and Super Admin cryptographic licensing.\n\nAll rights reserved.",
              buttons: ["OK"],
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(menuTemplate);
  Menu.setApplicationMenu(menu);
}

// IPC Handlers for native OS features
ipcMain.handle("select-storage-folder", async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select Location to Store School Data & Database",
    properties: ["openDirectory", "createDirectory"],
    buttonLabel: "Select Folder",
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

ipcMain.handle("is-desktop", () => true);

ipcMain.handle("save-pdf", async (event, { title, html }) => {
  try {
    const pdfWin = new BrowserWindow({
      show: false,
      width: 800,
      height: 1000,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
      },
    });

    await pdfWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const data = await pdfWin.webContents.printToPDF({
      pageSize: "A4",
      printBackground: true,
      margins: { marginType: "custom", top: 0.3, bottom: 0.3, left: 0.3, right: 0.3 },
    });
    pdfWin.destroy();

    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: "Save Fee Receipt as PDF",
      defaultPath: `${title || "Fee_Receipt"}.pdf`,
      filters: [{ name: "PDF Files (*.pdf)", extensions: ["pdf"] }],
    });

    if (!canceled && filePath) {
      fs.writeFileSync(filePath, data);
      return { success: true, filePath };
    }
    return { success: false, canceled: true };
  } catch (err) {
    console.error("Save PDF error:", err);
    return { success: false, error: err.message };
  }
});

app.whenReady().then(async () => {
  let targetPort = process.env.PORT ? parseInt(process.env.PORT, 10) : 3456;

  // 1. Check if ClassOrbit is ALREADY running on targetPort
  const isClassOrbitAlreadyUp = await isClassOrbitServer(targetPort);

  if (isClassOrbitAlreadyUp) {
    console.log(`Found existing ClassOrbit instance on port ${targetPort}. Attaching desktop shell.`);
    serverPort = targetPort;
    serverUrl = `http://localhost:${serverPort}`;
  } else {
    // 2. If targetPort is in use by a DIFFERENT application (e.g. another project on port 3000), find a clean free port
    const inUse = await isPortInUse(targetPort);
    if (inUse) {
      console.log(`Port ${targetPort} is occupied by another application. Finding an available port for ClassOrbit...`);
      targetPort = await findAvailablePort(3456);
      console.log(`Selected dedicated port ${targetPort} for ClassOrbit.`);
    }

    serverPort = targetPort;
    serverUrl = `http://localhost:${serverPort}`;

    const appRootDir = getAppRootDir();
    console.log(`Starting Next.js local server on port ${serverPort} for desktop shell (Root: ${appRootDir})...`);
    const buildIdPath = path.join(appRootDir, ".next/BUILD_ID");
    const hasProductionBuild = fs.existsSync(buildIdPath);

    const isDev = process.argv.includes("--dev") || process.env.NODE_ENV === "development" || !hasProductionBuild;
    const nextBin = path.join(appRootDir, "node_modules/next/dist/bin/next");
    const nextArgs = [nextBin, isDev ? "dev" : "start", "-p", String(serverPort)];

    console.log(`Launching server mode: ${isDev ? "Development (live reload)" : "Production (optimized build)"}`);

    // Use bundled runtime when packaged (doesn't require global Node.js on school PC)
    const nodeExec = app.isPackaged ? process.execPath : "node";
    const spawnEnv = app.isPackaged
      ? { ...process.env, PORT: String(serverPort), ELECTRON_RUN_AS_NODE: "1" }
      : { ...process.env, PORT: String(serverPort) };

    serverProcess = spawn(nodeExec, nextArgs, {
      cwd: appRootDir,
      env: spawnEnv,
      shell: false,
    });

    serverProcess.on("error", (err) => {
      console.error("[Next.js Process Error]:", err);
    });

    serverProcess.stdout?.on("data", (data) => {
      console.log(`[Next.js Server]: ${data}`);
    });

    serverProcess.stderr?.on("data", (data) => {
      console.error(`[Next.js Server Error]: ${data}`);
    });

    await waitForServer(serverPort);
  }

  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

function cleanupServer() {
  if (serverProcess) {
    try {
      serverProcess.kill();
    } catch {}
    serverProcess = null;
  }
}

app.on("before-quit", cleanupServer);
process.on("exit", cleanupServer);
process.on("SIGINT", () => {
  cleanupServer();
  process.exit(0);
});

app.on("window-all-closed", () => {
  cleanupServer();
  if (process.platform !== "darwin") {
    app.quit();
  }
});
