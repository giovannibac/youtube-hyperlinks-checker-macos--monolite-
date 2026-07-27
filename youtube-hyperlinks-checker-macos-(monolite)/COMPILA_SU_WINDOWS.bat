@echo off
:: Forza la cartella di lavoro a quella del file .bat stesso (risolve il problema della directory C:\Windows\System32 quando avviato come Amministratore)
cd /d "%~dp0"

title Compilatore Luis Bacalov Tracker per Windows
echo =======================================================
echo     Luis Bacalov Tracker - Compilazione App Windows
echo =======================================================
echo.

:: 1. VERIFICA PRESENZA NODE.JS
node -v >nul 2>&1
if errorlevel 1 goto NO_NODE

echo [1/3] Installazione dei moduli e pacchetti npm in corso...
echo (Scarico tutti i pacchetti necessari per la build, attendi un istante)
echo.

call npm install
if errorlevel 1 goto ERROR_INSTALL

echo.
echo [2/3] Avvio del processo di packaging nativo per Windows...
echo (Questo compilera' l'interfaccia, il server e generera' lo ZIP pronto)
echo.

call npm run electron:pack-win
if errorlevel 1 goto ERROR_PACK

echo.
echo =======================================================
echo 🎉 [COMPILAZIONE COMPLETATA CON SUCCESSO!]
echo =======================================================
echo Il file ZIP portabile compilato e' pronto per l'uso!
echo Lo trovi qui nella cartella del progetto sotto il nome:
echo.
echo  =>  "LB_com_Tracker_Windows_Portable.zip"
echo.
echo Puoi distribuire o spostare questo file ZIP dove vuoi sul tuo PC.
echo Una volta estratto, ti bastera' avviare l'eseguibile:
echo      "LB.com Tracker.exe"
echo =======================================================
echo.
pause
exit

:NO_NODE
echo =======================================================
echo [ERRORE CRITICO] Node.js non e' installato o riconosciuto!
echo =======================================================
echo Node.js e' richiesto per compilare l'applicazione.
echo Scarica e installa la versione "LTS" da: https://nodejs.org
echo Una volta installato, chiudi questa finestra e riavviala.
echo.
pause
exit

:ERROR_INSTALL
echo =======================================================
echo [ERRORE] Installazione delle dipendenze fallita.
echo =======================================================
echo Verifica che la connessione a internet sia attiva e che non
echo ci siano cartelle o editor di testo che bloccano file temporanei.
echo.
pause
exit

:ERROR_PACK
echo =======================================================
echo [ERRORE] Il processo di packaging ha riscontrato anomalie.
echo =======================================================
echo Esamina l'errore stampato sopra per risalire alla causa.
echo.
pause
exit
