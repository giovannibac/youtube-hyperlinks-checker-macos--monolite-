import { execSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import url from "url";

// Attiva la telemetria di debug dettagliata per diagnosticare problemi di download ed estrazione di Electron
process.env.DEBUG = "electron-packager,electron-packager:*";

// Gestori per catturare qualsiasi crash/errore non intercettato e stamparlo con i dettagli completi
process.on("uncaughtException", (err) => {
  console.error("\n🔥 ERRORE NON INTERCETTATO (uncaughtException):", err);
  process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("\n🔥 PROMESSA RESPINTA (unhandledRejection):", reason);
  process.exit(1);
});

async function runPackaging() {
  console.log("=========================================");
  console.log("    LB.com Tracker: PACKAGING SYSTEM    ");
  console.log("=========================================");

  const nodeModulesPath = path.join(process.cwd(), "node_modules");
  const packagerPkgPath = path.join(nodeModulesPath, "@electron", "packager");

  if (!fs.existsSync(nodeModulesPath) || !fs.existsSync(packagerPkgPath)) {
    console.error("\n❌ [ERRORE DI SISTEMA] Dipendenze locali non trovate!");
    console.error("Sembra che la cartella 'node_modules' o il pacchetto '@electron/packager' non siano installati.");
    console.error("Essendo questa una nuova cartella scompattata sul tuo Desktop, devi reinstallare le dipendenze locali.");
    console.error("\n👉 Per procedere, esegui questo comando nel tuo terminale:");
    console.log("\n   npm install\n");
    console.error("Una volta terminato, esegui nuovamente:");
    console.log("\n   npm run electron:pack -- --clean-cache\n");
    process.exit(1);
  }

  // Monkeypatch preventivo: Rimpiazziamo il motore di estrazione interna (extract-zip) con un scompattatore nativo su macOS.
  // Questo evita il crash silenzioso (dovuto a librerie scompattatrici JS incompatibili con macOS ARM64 su Node 22/24)
  // e imposta correttamente i permessi UNIX dell'eseguibile (+x) per evitare l'errore "App danneggiata o incompleta".
  try {
    const packagerClassPath = path.join(packagerPkgPath, "dist", "packager.js");
    if (fs.existsSync(packagerClassPath)) {
      const classUrl = url.pathToFileURL(packagerClassPath).toString();
      const { Packager } = await import(classUrl);

      if (Packager && Packager.prototype) {
        Packager.prototype.extractElectronZip = async function (comboOpts, zipPath, buildDir) {
          console.log(`\n📦 [MONKEYPATCH ACTIVE] Intercettato scompattamento di Electron per ${comboOpts.platform}-${comboOpts.arch}...`);
          const isDarwin = process.platform === "darwin" || os.platform() === "darwin";
          if (isDarwin) {
            console.log(`🖥️  Rilevato sistema operativo macOS (Apple Silicon Mac Studio).`);
            console.log(`👉 Utilizzo /usr/bin/unzip nativo per preservare i permessi del bundle ed evitare crash o segni di diieto...`);
            try {
              fs.mkdirSync(buildDir, { recursive: true });
              execSync(`/usr/bin/unzip -q "${zipPath}" -d "${buildDir}"`, { stdio: "inherit" });
              console.log(`✓ [MONKEYPATCH] Scompattamento macOS completato con SUCCESSO nativo!`);
              return;
            } catch (unzipErr) {
              console.warn(`⚠️  [MONKEYPATCH] Avviso scompattamento con unzip fallito (${unzipErr.message}). Tento con ditto...`);
              try {
                execSync(`/usr/bin/ditto -x -k "${zipPath}" "${buildDir}"`, { stdio: "inherit" });
                console.log(`✓ [MONKEYPATCH] Scompattamento macOS tramite ditto completato con SUCCESSO!`);
                return;
              } catch (dittoErr) {
                console.error(`❌ [MONKEYPATCH] Fallito scompattamento ditto: ${dittoErr.message}. Fallback su metodo originale...`);
              }
            }
          } else {
            console.log(`🐧 Rilevato sistema non macOS. Utilizzo scompattamento standard JS...`);
          }

          // Fallback scompattamento originale usando unzip.js di @electron/packager
          const unzipPath = path.join(packagerPkgPath, "dist", "unzip.js");
          const unzipUrl = url.pathToFileURL(unzipPath).toString();
          const unzipModule = await import(unzipUrl);
          if (unzipModule && unzipModule.extractElectronZip) {
            await unzipModule.extractElectronZip(zipPath, buildDir);
          } else {
            throw new Error("Impossibile trovare il modulo originale per l'unzip di fallback.");
          }
        };
        console.log("🔧 [MONKEYPATCH PREPARED] Sottomotore di estrazione macOS registrato con successo!");
      }
    }
  } catch (patchErr) {
    console.warn("⚠️  Impossibile applicare scompattamento nativo per macOS preventivamente:", patchErr.message);
  }

  // Caricamento dinamico del pacchetto
  let packager;
  try {
    const packagerModule = await import("@electron/packager");
    packager = packagerModule.packager;
  } catch (importErr) {
    console.error("❌ Impossibile caricare @electron/packager dopo i controlli preliminari:", importErr);
    process.exit(1);
  }

  const outDir = path.join(process.cwd(), "packaged-app");
  const expectedOutDir = path.join(outDir, "LB.com Tracker-darwin-arm64");
  const executablePath = path.join(expectedOutDir, "LB.com Tracker.app", "Contents", "MacOS", "LB.com Tracker");

  // Controllo preventivo: se l'app esiste GIÀ ed è COMPLETA (con eseguibile sano), non serve compilare
  if (fs.existsSync(expectedOutDir) && fs.existsSync(executablePath) && !process.argv.includes("--force")) {
    console.log("\n⚠️  [DIAGNOSTICA E SICUREZZA] Rilevata applicazione macOS sana e completa in:");
    console.log(`👉 ${expectedOutDir}\n`);
    console.log("💡 NON C'È BISOGNO DI RICOMPILARE DA TERMINALE!");
    console.log("La tua versione macOS è già scompattata ed è pronta all'uso.");
    console.log("Se vuoi forzare la ricompilazione locale eseguendo lo scompattamento nativo macOS, aggiungi il flag '--force':");
    console.log("   npm run electron:pack -- --force\n");
    console.log("🚀 Uscita di sicurezza completata. La cartella pre-compilata è pronta! 🎉\n");
    process.exit(0);
  }

  // 0. Cache cleaning check
  if (process.argv.includes("--clean-cache")) {
    const homeDir = os.homedir();
    const cacheDir = path.join(homeDir, "Library", "Caches", "electron");
    console.log(`\n🧹 Richiesta pulizia della cache di Electron...`);
    if (fs.existsSync(cacheDir)) {
      console.log(`Pulizia cartella: ${cacheDir}`);
      try {
        fs.rmSync(cacheDir, { recursive: true, force: true });
        console.log("✓ Cache di Electron pulita con successo!");
      } catch (err) {
        console.error("❌ Impossibile pulire la cache automaticamente:", err.message);
      }
    } else {
      console.log("Nessuna cache di Electron trovata nel percorso standard macOS.");
    }
  }

  // 1. Run production build
  console.log("\n[1/4] Compilazione in corso (Vite + esbuild)...");
  try {
    execSync("npm run build", { stdio: "inherit" });
    console.log("✓ Compilazione completata con successo!");
  } catch (buildError) {
    console.error("❌ Errore durante la compilazione 'npm run build':", buildError);
    process.exit(1);
  }

  // 2. Prepare output directory
  console.log(`\n[2/4] Preparazione cartella di output: ${outDir}`);
  if (fs.existsSync(outDir)) {
    console.log("Rimozione vecchia build precedente...");
    try {
      fs.rmSync(outDir, { recursive: true, force: true });
    } catch (rmError) {
      console.warn("Avviso: Impossibile pulire la cartella di output, continuo comunque:", rmError);
    }
  }

  // 3. Programmatic package invocation
  console.log("\n[3/4] Avvio impacchettamento con Electron-Packager (Programmatic API)...");
  console.log("Nota: Se è la prima volta, verrà scaricato l'eseguibile nativo di Electron per Mac Studio (arm64, circa 120MB).");
  console.log("La diagnostica è ATTIVA per mostrare l'avanzamento in tempo reale.\n");

  const buildOptions = {
    dir: ".",
    name: "LB.com Tracker",
    platform: "darwin",
    arch: "arm64",
    out: "packaged-app",
    overwrite: true,
    asar: false,
    prune: true,
    // Escludiamo dettagli non utili all'applicazione distribuita per renderla più leggera
    ignore: [
      "^/src",
      "^/packaged-app",
      "^/tsconfig\\.json",
      "^/vite\\.config\\.ts",
      "^/pack\\.js",
      "^/AGENTS\\.md",
      "^/STATO_DEL_PROGETTO\\.md",
      "^/\\.env\\.example",
      "^/\\.gitignore",
      "^/\\.git",
      "/node_modules/\\.bin($|/)"
    ],
    // Rimuoviamo l'opzione icona PNG per macOS per evitare problemi di compilazione/conversione a runtime
    // se mancano le utility native del sistema operativo macOS (come iconutil)
  };

  try {
    const appPaths = await packager(buildOptions);
    console.log("\n🎉 API PROGRAMMATICA completata con successo!");
    console.log("I percorsi restituiti sono:", appPaths);
  } catch (packError) {
    console.error("\n❌ ERRORE PROGRAMMATICO DURANTE L'IMPACCHETTAMENTO:", packError);
    process.exit(1);
  }

  // 4. Verification
  console.log("\n[4/4] Analisi dell'esito del packaging...");
  let finalOutDir = expectedOutDir;

  if (!fs.existsSync(finalOutDir)) {
    console.log("🔍 Cartella attesa non trovata nel percorso standard. Provo il recupero intelligente...");
    if (fs.existsSync(outDir)) {
      const files = fs.readdirSync(outDir);
      console.log("Contenuto attuale di packaged-app:", files);
      
      const candidate = files.find(f => f.toLowerCase().includes("darwin") || f.includes("-arm64"));
      if (candidate) {
        const candidatePath = path.join(outDir, candidate);
        console.log(`💡 Rilevata cartella prodotta: "${candidatePath}"`);
        try {
          console.log(`Rinomino da "${candidatePath}" a "${expectedOutDir}" per allineamento...`);
          fs.renameSync(candidatePath, expectedOutDir);
          console.log("✓ Ridenominazione completata con successo!");
          finalOutDir = expectedOutDir;
        } catch (renameErr) {
          console.warn(`Avviso: Impossibile rinominare automaticamente: ${renameErr.message}`);
          finalOutDir = candidatePath;
        }
      }
    }
  }

  if (!fs.existsSync(finalOutDir)) {
    console.error(`\n❌ ATTENZIONE: Il packaging è terminato ma la cartella non è presente in: ${expectedOutDir}`);
    process.exit(1);
  }

  console.log("\n=========================================");
  console.log("🎉 SUCCESS: PACKAGING COMPLETATO CON SUCCESSO!");
  console.log("=========================================");
  console.log(`L'applicazione nativa per macOS è pronta a:`);
  console.log(`👉 ${finalOutDir}`);
  console.log(`Contiene il pacchetto: LB.com Tracker.app`);
  console.log("=========================================\n");
  process.exit(0);
}

runPackaging();
