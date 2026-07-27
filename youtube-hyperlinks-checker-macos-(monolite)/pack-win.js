import { execSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import AdmZip from "adm-zip";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const archiver = require("archiver");

// Attiva la telemetria di debug dettagliata per diagnosticare problemi di download ed estrazione di Electron
process.env.DEBUG = "electron-packager,electron-packager:*";

// Gestori per catturare qualsiasi crash/errore non intercettato
process.on("uncaughtException", (err) => {
  console.error("\n🔥 ERRORE NON INTERCETTATO (pack-win):", err);
  process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("\n🔥 PROMESSA RESPINTA (pack-win):", reason);
  process.exit(1);
});

function zipDirectory(sourceDir, outPath) {
  return new Promise((resolve, reject) => {
    console.log(`\n🤐 Compressione in formato ZIP in corso di: "${sourceDir}"`);
    console.log(`👉 File di destinazione stimato: "${outPath}"`);

    // Prova prima con PowerShell su Windows per massima affidabilità e rapidità
    if (process.platform === "win32") {
      try {
        console.log("Rilevato ambiente Windows: utilizzo PowerShell Compress-Archive...");
        if (fs.existsSync(outPath)) {
          fs.unlinkSync(outPath);
        }
        // Utilizziamo un semplice comando di compressione integrato
        const cmd = `powershell -NoProfile -Command "Compress-Archive -Path '${sourceDir}' -DestinationPath '${outPath}' -Force"`;
        execSync(cmd, { stdio: "inherit" });
        console.log("✓ Archivio ZIP nativo Windows creato con successo con PowerShell!");
        resolve();
        return;
      } catch (psErr) {
        console.warn("Avviso: PowerShell Compress-Archive ha riportato un errore. Uso del fallback 'archiver'...", psErr.message);
      }
    }

    // Fallback/Default: Utilizzo di 'archiver' (risoluzione problemi di limiti su file grandi in adm-zip)
    try {
      if (fs.existsSync(outPath)) {
        fs.unlinkSync(outPath);
      }
      
      const output = fs.createWriteStream(outPath);
      const archive = archiver("zip", {
        zlib: { level: 9 } // Massima compressione
      });

      output.on("close", () => {
        const stats = fs.statSync(outPath);
        const sizeInMB = (stats.size / 1024 / 1024).toFixed(2);
        console.log(`✓ [ZIP SUCCESS] Archivio creato correttamente con il modulo archiver!`);
        console.log(`👉 Dimensione finale: ${sizeInMB} MB\n`);
        resolve();
      });

      archive.on("error", (err) => {
        console.error("❌ Errore durante la compressione con archiver:", err);
        reject(err);
      });

      archive.pipe(output);
      // Inseriamo l'intera cartella preservandone la struttura sotto una directory nominale nello zip
      archive.directory(sourceDir, "LB.com Tracker-win32-x64");
      archive.finalize();
    } catch (err) {
      console.error("❌ Errore irreversibile nella creazione dello ZIP:", err);
      reject(err);
    }
  });
}

async function runPackaging() {
  console.log("=========================================");
  console.log("     LB.com Tracker: WINDOWS PACKAGER    ");
  console.log("=========================================");

  // Caricamento dinamico di electron-packager
  let packager;
  try {
    const packagerModule = await import("@electron/packager");
    packager = packagerModule.packager;
  } catch (importErr) {
    console.error("❌ Impossibile caricare @electron/packager:", importErr);
    process.exit(1);
  }

  const outDir = path.join(process.cwd(), "packaged-app");
  const winOutDirName = "LB.com Tracker-win32-x64";
  const expectedOutDir = path.join(outDir, winOutDirName);
  const zipOutPath = path.join(process.cwd(), "LB_com_Tracker_Windows_Portable.zip");

  // 3. Programmatic package invocation for Windows (win32, x64)
  const isCompiled = fs.existsSync(path.join(process.cwd(), "dist/server.cjs"));
  const forceBuild = process.argv.includes("--force-build");
  if (!isCompiled || forceBuild) {
    console.log("\n[1/4] Compilazione degli elementi web (Vite + esbuild)...");
    try {
      execSync("npm run build", { stdio: "inherit" });
      console.log("✓ Compilazione completata con successo!");
    } catch (buildError) {
      console.error("❌ Errore durante la compilazione 'npm run build':", buildError);
      process.exit(1);
    }
  } else {
    console.log("\n[1/4] Skip compilazione: Build di produzione già presente in dist/.");
  }

  // 2. Prepare output directory specifically for Windows compilation
  console.log(`\n[2/4] Preparazione cartella temporanea: ${expectedOutDir}`);
  const forceRepack = process.argv.includes("--force-repack");
  const hasExistingBuild = fs.existsSync(expectedOutDir);

  if (hasExistingBuild && !forceRepack) {
    console.log(`\n🎉 [INFO] Cartella Windows nativa già esistente sul server: ${expectedOutDir}`);
    console.log("Salto la rigenerazione della cartella per massimizzare la velocità. Passo direttamente alla compressione ZIP!");
  } else {
    if (fs.existsSync(expectedOutDir)) {
      console.log("Rimozione vecchia build Windows precedente...");
      try {
        fs.rmSync(expectedOutDir, { recursive: true, force: true });
      } catch (rmError) {
        console.warn("Avviso: Impossibile pulire la cartella di output temporanea, continuo:", rmError);
      }
    }
  }

  // Se c'era già un vecchio ZIP lo eliminiamo
  if (fs.existsSync(zipOutPath)) {
    console.log("Rimozione vecchio ZIP precedente...");
    try {
      fs.unlinkSync(zipOutPath);
    } catch(unLinkErr) {
      console.warn("Impossibile rimuovere il vecchio ZIP precedente:", unLinkErr.message);
    }
  }

  // Creazione di una cartella temporanea locale al progetto per l'estrazione.
  // Questo previene restrizioni di sicurezza sui permessi di Windows Temp,
  // problemi legati ai percorsi brevi 8.3 (es. GIOVAN~1) e blocchi dell'antivirus.
  const localTemp = path.join(process.cwd(), "packaged-app", "temp-packager");
  if (!fs.existsSync(localTemp)) {
    fs.mkdirSync(localTemp, { recursive: true });
  }

  // Forza le variabili d'ambiente a utilizzare la nostra cartella locale
  process.env.TEMP = localTemp;
  process.env.TMP = localTemp;

  if (!hasExistingBuild || forceRepack) {
    // 3. Programmatic package invocation for Windows (win32, x64)
    console.log("\n[3/4] Creazione della struttura dell'app Portable Windows (win32 - x64)...");
    
    // Funzione interna per trovare il file ZIP dell'eseguibile di Electron nella cache utente di Windows
    function findElectronZipInCache() {
      const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
      const cacheDir = path.join(localAppData, "electron", "Cache");
      if (!fs.existsSync(cacheDir)) return null;
      
      const walk = (dir) => {
        let results = [];
        const list = fs.readdirSync(dir);
        for (const file of list) {
          const fullPath = path.join(dir, file);
          const stat = fs.statSync(fullPath);
          if (stat && stat.isDirectory()) {
            results = results.concat(walk(fullPath));
          } else if (file.toLowerCase().includes("electron-v") && file.toLowerCase().endsWith("-win32-x64.zip")) {
            results.push(fullPath);
          }
        }
        return results;
      };
      
      try {
        const found = walk(cacheDir);
        return found.length > 0 ? found[0] : null;
      } catch (e) {
        return null;
      }
    }

    async function runProgrammaticPackager(localTempDir) {
      console.log("Avvio di @electron/packager asincrono...");
      const buildOptions = {
        dir: ".",
        name: "LB.com Tracker",
        platform: "win32",
        arch: "x64",
        out: "packaged-app",
        overwrite: true,
        asar: false,
        prune: true,
        tmpdir: localTempDir,
        ignore: [
          "^/src",
          "^/packaged-app",
          "^/tsconfig\\.json",
          "^/vite\\.config\\.ts",
          "^/pack\\.js",
          "^/pack-win\\.js",
          "^/AGENTS\\.md",
          "^/STATO_DEL_PROGETTO\\.md",
          "^/\\.env\\.example",
          "^/\\.gitignore",
          "^/\\.git",
          "/node_modules/\\.bin($|/)"
        ],
      };

      try {
        const appPaths = await packager(buildOptions);
        console.log("\n✓ Packaging di Electron per Windows terminato!");
        console.log("Cartella creata:", appPaths);
      } catch (packError) {
        console.error("\n❌ ERRORE DURANTE L'IMPACCHETTAMENTO WINDOWS:", packError);
        console.error("\n💡 SUGGERIMENTO DIAGNOSTICO:");
        console.error("Se l'errore o il blocco persiste, la causa più comune su Windows è un download corrotto");
        console.error("nella cache di Electron o l'intervento di Windows Defender/AntiVirus.");
        console.error("Risolvi rimuovendo la cartella cache digitando questo comando in CMD:");
        console.error("rmdir /s /q \"%LOCALAPPDATA%\\electron\\Cache\"");
        console.error("Quindi riprova ad eseguire: npm run electron:pack-win\n");
        process.exit(1);
      }
    }

    const zipPath = findElectronZipInCache();
    if (zipPath) {
      console.log(`✓ Rilevato ZIP pre-scaricato di Electron nella cache locale: ${zipPath}`);
      console.log("Estrazione nativa tramite Windows PowerShell (veloce, sicura ed esente da blocchi d'antivirus)...");
      try {
        // Rimuovi ed assicura che edoutDir sia vuota/pulita prima dell'estrazione
        if (fs.existsSync(expectedOutDir)) {
          fs.rmSync(expectedOutDir, { recursive: true, force: true });
        }
        fs.mkdirSync(expectedOutDir, { recursive: true });

        // Comando PowerShell nativo per decomprimere l'archivio velocemente con sovrascrittura forzata
        const psCommand = `powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${expectedOutDir}' -Force"`;
        execSync(psCommand, { stdio: "inherit" });
        console.log("✓ Estrazione nativa completata!");

        // 1. Rinomina electron.exe in LB.com Tracker.exe
        const oldExe = path.join(expectedOutDir, "electron.exe");
        const newExe = path.join(expectedOutDir, "LB.com Tracker.exe");
        if (fs.existsSync(oldExe)) {
          fs.renameSync(oldExe, newExe);
          console.log("✓ Rilocalizzato eseguibile principale in 'LB.com Tracker.exe'");
        }

        // 2. Rimuovi default_app.asar per evitare lo splash screen predefinito di Electron
        const defaultApp = path.join(expectedOutDir, "resources", "default_app.asar");
        if (fs.existsSync(defaultApp)) {
          fs.unlinkSync(defaultApp);
          console.log("✓ Rimossa default_app.asar");
        }

        // 3. Crea la cartella resources/app
        const targetAppDir = path.join(expectedOutDir, "resources", "app");
        if (!fs.existsSync(targetAppDir)) {
          fs.mkdirSync(targetAppDir, { recursive: true });
        }

        // 4. Copia i file determinanti del progetto
        console.log("Copia dei file applicativi nella struttura di risorse portable...");
        
        // Copia package.json
        fs.copyFileSync(
          path.join(process.cwd(), "package.json"),
          path.join(targetAppDir, "package.json")
        );
        // Copia electron-main.cjs
        fs.copyFileSync(
          path.join(process.cwd(), "electron-main.cjs"),
          path.join(targetAppDir, "electron-main.cjs")
        );
        // Copia la cartella dist (compilati Web client/server)
        fs.cpSync(
          path.join(process.cwd(), "dist"),
          path.join(targetAppDir, "dist"),
          { recursive: true }
        );
        // Copia opzionale della cartella public (per loghi, immagini o favicon)
        const publicSource = path.join(process.cwd(), "public");
        if (fs.existsSync(publicSource)) {
          fs.cpSync(publicSource, path.join(targetAppDir, "public"), { recursive: true });
        }

        console.log("✓ File applicativi copiati con successo!");

        // 5. Installazione dipendenze di produzione nell'applicazione portatile
        console.log("Installazione delle dipendenze di produzione nel pacchetto portatile...");
        execSync("npm install --omit=dev --no-audit --no-fund --legacy-peer-deps", {
          cwd: targetAppDir,
          stdio: "inherit"
        });
        console.log("✓ Dipendenze installate correttamente!");
        console.log("✓ Impacchettamento manuale completato con successo!");

      } catch (manualErr) {
        console.error("❌ Errore durante l'impacchettamento manuale tramite PowerShell:", manualErr);
        console.log("Tento il fallback programmatico...");
        await runProgrammaticPackager(localTemp);
      }
    } else {
      console.log("⚠️ File ZIP di Electron non trovato nella cache locale. Provo l'installatore programmatico...");
      await runProgrammaticPackager(localTemp);
    }
  }

  // 4. Verification and ZIP creation
  console.log("\n[4/4] Creazione del pacchetto ZIP finale...");
  
  if (!fs.existsSync(expectedOutDir)) {
    // Tentativo di recupero se la cartella ha un altro nome
    if (fs.existsSync(outDir)) {
      const files = fs.readdirSync(outDir);
      const candidate = files.find(f => f.toLowerCase().includes("win32") || f.toLowerCase().includes("win-"));
      if (candidate) {
        const candidatePath = path.join(outDir, candidate);
        console.log(`💡 Rilevata cartella di output alternativa: "${candidatePath}". Rinomino...`);
        try {
          fs.renameSync(candidatePath, expectedOutDir);
        } catch(rErr) {
          console.error("Errore ridenominazione:", rErr.message);
        }
      }
    }
  }

  if (!fs.existsSync(expectedOutDir)) {
    console.error(`\n❌ ERRORE: La cartella per Windows non è stata creata in: ${expectedOutDir}`);
    if (fs.existsSync(localTemp)) {
      try { fs.rmSync(localTemp, { recursive: true, force: true }); } catch (e) {}
    }
    process.exit(1);
  }

  // Esegui compressione della cartella in ZIP
  try {
    await zipDirectory(expectedOutDir, zipOutPath);
    console.log("=========================================");
    console.log("🎉 SUCCESS: APP WINDOWS PORTABLE PRONTA!");
    console.log("=========================================");
    console.log(`L'archivio ZIP distribuibile è situato in:`);
    console.log(`👉 ${zipOutPath}`);
    console.log("=========================================\n");
    if (fs.existsSync(localTemp)) {
      try { fs.rmSync(localTemp, { recursive: true, force: true }); } catch (e) {}
    }
    process.exit(0);
  } catch (zipErr) {
    console.error("❌ ERRORE durante la compressione in ZIP:", zipErr);
    if (fs.existsSync(localTemp)) {
      try { fs.rmSync(localTemp, { recursive: true, force: true }); } catch (e) {}
    }
    process.exit(1);
  }
}

runPackaging();
