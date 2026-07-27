const { app, BrowserWindow, Menu } = require("electron");
const path = require("path");
const fs = require("fs");
const net = require("net");

// Disabilita la cache HTTP di Chromium a livello nativo prima dell'avvio per prevenire il caricamento di file grafici vecchi
app.commandLine.appendSwitch("disable-http-cache");

// Portable Self-Contained Data Directory strictly located inside/adjacent to the application folder
function getPortableDataDir() {
  const baseDir = process.env.PORTABLE_EXECUTABLE_DIR || process.cwd();
  const dataDir = path.join(baseDir, "data");
  if (!fs.existsSync(dataDir)) {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
    } catch (e) {
      console.error("Failed to create portable data directory:", e);
    }
  }
  return dataDir;
}

const portableDataDir = getPortableDataDir();

// Set up local file log redirection for troubleshooting packaged run errors
const logFilePath = path.join(portableDataDir, "app-debug.log");
try {
  fs.writeFileSync(
    logFilePath,
    `=== LB.COM TRACKER DEBUG LOG ===\n` +
    `Timestamp: ${new Date().toISOString()}\n` +
    `Platform: ${process.platform} (${process.arch})\n` +
    `App version: ${app.getVersion()}\n` +
    `App packaged: ${app.isPackaged}\n\n`
  );
  
  // Intercept process stdout and stderr to write to file
  const logStream = fs.createWriteStream(logFilePath, { flags: "a" });
  process.stdout.write = (chunk) => {
    logStream.write(chunk);
    return true;
  };
  process.stderr.write = (chunk) => {
    logStream.write(chunk);
    return true;
  };
  
  // Also hook console functions
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...args) => {
    originalLog(...args);
    try {
      logStream.write(`[INFO] ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ')}\n`);
    } catch (_) {}
  };
  console.error = (...args) => {
    originalError(...args);
    try {
      logStream.write(`[ERROR] ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ')}\n`);
    } catch (_) {}
  };
  
  console.log("Log redirection successfully initialized.");
} catch (e) {
  // Safe fallback if write permission fails
}

// Set the application-wide user agent to a standard desktop Chrome browser on macOS.
// This prevents Google and Firebase from detecting Electron, avoiding 'disallowed_useragent' locks and unexpected window drops.
app.userAgentFallback = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

let mainWindow = null;
let expressServerProcess = null;
let appPort = 3000;

// Find an available port starting from 3000
function findAvailablePort(startPort, callback) {
  let port = startPort;
  
  function tryPort() {
    const server = net.createServer();
    server.once("error", (err) => {
      if (err.code === "EADDRINUSE") {
        port++;
        tryPort();
      } else {
        callback(port);
      }
    });
    
    server.once("listening", () => {
      server.close(() => {
        callback(port);
      });
    });
    
    server.listen(port, "127.0.0.1");
  }
  
  tryPort();
}

// Determine if running in developer mode
const isDev = process.env.ELECTRON_DEV === "true" || !app.isPackaged;

// State preservation configuration for macOS resizable window
const stateFilePath = path.join(portableDataDir, "window-state.json");

function getSavedWindowState() {
  try {
    if (fs.existsSync(stateFilePath)) {
      const data = JSON.parse(fs.readFileSync(stateFilePath, "utf8"));
      if (data && typeof data.width === "number" && typeof data.height === "number") {
        return data;
      }
    }
  } catch (err) {
    console.error("Failed to read window-state.json:", err);
  }
  return { width: 1200, height: 850, x: undefined, y: undefined };
}

function saveWindowState(bounds) {
  try {
    fs.writeFileSync(stateFilePath, JSON.stringify(bounds, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to save window state:", err);
  }
}

// Check if Express server port 3000 is listening and open
function checkPortAvailable(port, callback) {
  const client = new net.Socket();
  client.setTimeout(150);

  client.on("connect", () => {
    client.destroy();
    callback(true);
  });

  client.on("error", () => {
    client.destroy();
    callback(false);
  });

  client.on("timeout", () => {
    client.destroy();
    callback(false);
  });

  client.connect({ port, host: "127.0.0.1" });
}

// Graceful polling wait for local Express server
function waitForServer(port, timeoutMs, intervalMs, callback) {
  const startTime = Date.now();
  
  function poll() {
    checkPortAvailable(port, (available) => {
      if (available) {
        callback(true);
      } else if (Date.now() - startTime > timeoutMs) {
        callback(false);
      } else {
        setTimeout(poll, intervalMs);
      }
    });
  }
  
  poll();
}

function startBackendServer() {
  process.env.PORT = String(appPort);
  if (!isDev) {
    // Production Mode: Invoke the bundled CJS server directly
    process.env.NODE_ENV = "production";
    process.env.USER_DATA_PATH = portableDataDir;
    const serverPath = path.join(__dirname, "dist", "server.cjs");
    
    if (fs.existsSync(serverPath)) {
      console.log("Starting production Express backend from:", serverPath);
      try {
        // Require the bundled CJS file. Since `server.cjs` calls `startServer()` at bottom,
        // importing it initializes Express on port 3000.
        require(serverPath);
      } catch (err) {
        console.error("Failed to require packaged server.cjs module:", err);
      }
    } else {
      console.error("Production server.cjs bundles not found at expected path:", serverPath);
    }
  } else {
    console.log("Development Mode: Expecting external Vite / Express daemon on port 3000");
  }
}

function createMainWindow(serverReady = true) {
  const windowState = getSavedWindowState();

  mainWindow = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    x: windowState.x,
    y: windowState.y,
    minWidth: 900,
    minHeight: 650,
    resizable: true, // macOS resizable enabled
    maximizable: true,
    minimizable: true,
    fullscreenable: true,
    show: false, // Hidden initially to avoid white-transitional flashes
    backgroundColor: "#fcfaf7", // Sets brand cream background on native window drawing
    title: "LB.com Tracker",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: false,
      sandbox: false,
    },
  });

  // Safe popup windows configuration for Firebase & Google OAuth
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    console.log("Window open request intercepted for URL:", url);
    
    // Check if the URL belongs to Firebase auth, Google OAuth, Google logins, or is an empty/blank initialization page
    if (
      url === "about:blank" ||
      url === "" ||
      url.startsWith("about:") ||
      url.includes("firebaseapp.com") || 
      url.includes("accounts.google.com") || 
      url.includes("google.com/o/oauth2") ||
      url.includes("/__/auth/")
    ) {
      console.log("Allowing Google/Firebase login popup with customized preferences");
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 550,
          height: 680,
          resizable: true,
          minimizable: true,
          maximizable: true,
          fullscreenable: false,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: false, // Disabling isolation for login popups allows cross-window opener communication
            sandbox: false,          // Disabling sandbox allows opener postMessage channel to work
          },
          // Full Chromium desktop User Agent to bypass Google's disallowed_useragent embedded browser block
          userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
      };
    }

    // For other external links, open them directly in the macOS default browser instead of an Electron popup
    if (url && url !== "about:blank" && !url.startsWith("about:")) {
      const { shell } = require("electron");
      shell.openExternal(url).catch((err) => {
        console.error("Failed to open external link:", err);
      });
    }
    return { action: "deny" };
  });

  // Safety net: ensure any newly created child window (including popup) has the custom user agent correctly set
  app.on("browser-window-created", (event, childWindow) => {
    if (childWindow !== mainWindow) {
      childWindow.webContents.setUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      );
    }
  });

  // Inject window.isElectron = true as soon as DOM is ready, so the application can detect the native shell context
  mainWindow.webContents.on("dom-ready", () => {
    mainWindow.webContents.executeJavaScript("window.isElectron = true;");
  });

  // Load local or dev URL
  if (serverReady) {
    const isWin = process.platform === "win32";
    // We use 127.0.0.1 instead of localhost to bypass local DNS resolution delay and avoid IPv6 mismatches on Windows
    const targetUrl = isWin ? `http://127.0.0.1:${appPort}?win=true` : `http://127.0.0.1:${appPort}?mac=true`;
    console.log(`Electron loading target frame URL: ${targetUrl}`);
    mainWindow.loadURL(targetUrl);
  } else {
    // Show a beautiful, native-looking recovery screen
    const logFilePath = path.join(app.getPath("userData"), "app-debug.log");
    const errorHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>Errore di Inizializzazione - LB.com Tracker</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background-color: #fcfaf7;
            color: #111;
            padding: 3rem;
            text-align: center;
          }
          .container {
            max-width: 600px;
            margin: 0 auto;
            background: white;
            border-radius: 12px;
            padding: 2.5rem;
            box-shadow: 0 4px 15px rgba(0,0,0,0.05);
            border: 1px solid #eae6df;
          }
          h1 {
            color: #b91c1c;
            font-size: 1.8rem;
            margin-bottom: 1rem;
          }
          p {
            line-height: 1.6;
            color: #4b5563;
            margin-bottom: 1.5rem;
          }
          .path-box {
            background-color: #f3f4f6;
            border: 1px solid #e5e7eb;
            border-radius: 8px;
            padding: 12px;
            font-family: monospace;
            font-size: 0.85rem;
            word-break: break-all;
            user-select: all;
            margin: 1.5rem 0;
            text-align: left;
          }
          .btn {
            display: inline-block;
            background-color: #d97706;
            color: white;
            border: none;
            padding: 12px 24px;
            border-radius: 6px;
            font-weight: 600;
            cursor: pointer;
            text-decoration: none;
            margin-top: 1rem;
            font-size: 0.95rem;
            transition: background-color 0.2s;
          }
          .btn:hover {
            background-color: #b45309;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <h1>Servizio locale non pronto</h1>
          <p>
            L'applicazione di backend non è riuscita ad avviarsi o a rispondere sulla porta ${appPort} entro i limiti di tempo attesi (25 secondi). 
            Ciò potrebbe essere causato da un caricamento lento del computer, da conflitti di porte esterne o da blocchi di sicurezza.
          </p>
          <p>Puoi consultare il file di log qui sotto per identificare l'errore:</p>
          <div class="path-box">${logFilePath}</div>
          <button class="btn" onclick="window.location.reload()">Riprova a caricare</button>
        </div>
      </body>
      </html>
    `;
    mainWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(errorHtml));
  }

  // Monitor loading and show viewport gracefully once complete
  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    if (isDev && process.env.OPEN_DEVTOOLS === "true") {
      mainWindow.webContents.openDevTools();
    }
  });

  // Save coordinates & size variables on resize or move
  const updateState = () => {
    if (!mainWindow) return;
    try {
      const bounds = mainWindow.getBounds();
      saveWindowState({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
      });
    } catch (e) {
      // safe skip if window disposed
    }
  };

  mainWindow.on("resize", updateState);
  mainWindow.on("move", updateState);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function setupNativeMenu() {
  const isMac = process.platform === "darwin";
  
  const template = [
    ...(isMac ? [{
      label: app.name || "LB.com Tracker",
      submenu: [
        { role: "about", label: "Informazioni su YouTube Tracker" },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide", label: "Nascondi" },
        { role: "hideOthers", label: "Nascondi altri" },
        { role: "unhide", label: "Mostra tutti" },
        { type: "separator" },
        { role: "quit", label: "Esci" }
      ]
    }] : []),
    {
      label: "Modifica",
      submenu: [
        { role: "undo", label: "Annulla" },
        { role: "redo", label: "Ripristina" },
        { type: "separator" },
        { role: "cut", label: "Taglia" },
        { role: "copy", label: "Copia" },
        { role: "paste", label: "Incolla" },
        { role: "selectAll", label: "Seleziona tutto" }
      ]
    },
    {
      label: "Visualizza",
      submenu: [
        { role: "reload", label: "Ricarica" },
        { role: "forceReload", label: "Forza ricarica" },
        { role: "toggleDevTools", label: "Strumenti per sviluppatori" },
        { type: "separator" },
        { role: "resetZoom", label: "Reimposta zoom", accelerator: "CmdOrCtrl+0" },
        { role: "resetZoom", label: "Reimposta zoom (tastierino)", accelerator: "CmdOrCtrl+num0", visible: false },
        { role: "zoomIn", label: "Ingrandisci", accelerator: "CmdOrCtrl+Plus" },
        { role: "zoomIn", label: "Ingrandisci (alternativo 1)", accelerator: "CmdOrCtrl+=", visible: false },
        { role: "zoomIn", label: "Ingrandisci (alternativo 2)", accelerator: "CmdOrCtrl++", visible: false },
        { role: "zoomIn", label: "Ingrandisci (tastierino)", accelerator: "CmdOrCtrl+numadd", visible: false },
        { role: "zoomOut", label: "Rimpicciolisci", accelerator: "CmdOrCtrl+-" },
        { role: "zoomOut", label: "Rimpicciolisci (tastierino)", accelerator: "CmdOrCtrl+numsub", visible: false },
        { type: "separator" },
        { role: "togglefullscreen", label: "Schermo intero" }
      ]
    },
    {
      role: "window",
      label: "Finestra",
      submenu: [
        { role: "minimize", label: "Rimpicciolisci nel Dock" },
        { role: "zoom", label: "Ingrandisci finestra" },
        ...(isMac ? [
          { type: "separator" },
          { role: "front", label: "Porta in primo piano" },
          { type: "separator" },
          { role: "window", label: "Tiling e Finestre" }
        ] : [
          { role: "close", label: "Chiudi" }
        ])
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// App Lifecycles
app.whenReady().then(() => {
  setupNativeMenu();
  
  // Svuota attivamente la cache di sessione di default di Electron ad ogni singolo avvio nativo
  try {
    const { session } = require("electron");
    if (session && session.defaultSession) {
      session.defaultSession.clearCache().catch((err) => {
        console.error("Errore durante la pulizia dinamica della cache di sessione:", err);
      });
    }
  } catch (err) {
    console.error("Non è stato possibile caricare il gestore di sessione Electron:", err);
  }

  // Trova una porta libera a partire dalla 3000 per evitare conflitti sulla macchina locale
  findAvailablePort(3000, (freePort) => {
    appPort = freePort;
    console.log(`Porta locale risolta con successo: ${appPort}`);
    
    startBackendServer();
    
    // Attendi fino a 25 secondi che il server backend risponda sulla porta trovata, impostando controlli ogni 250ms
    waitForServer(appPort, 25000, 250, (ready) => {
      if (ready) {
        createMainWindow(true);
      } else {
        console.error(`Timeout nell'attesa del server interno sulla porta ${appPort}.`);
        // Crea la finestra mostrando la schermata di errore localizzata
        createMainWindow(false);
      }
    });
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow(true);
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
