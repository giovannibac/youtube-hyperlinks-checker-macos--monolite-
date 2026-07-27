@echo off
:: Forza la cartella di lavoro a quella del file .bat stesso (risolve il problema della directory C:\Windows\System32 quando avviato come Amministratore)
cd /d "%~dp0"

title Avvio Luis Bacalov Tracker
echo =======================================================
echo         Luis Bacalov - YouTube Embed Tracker
echo =======================================================
echo.

:: 1. CONTROLLO SE ESTRATTO DALLO ZIP (Evita l'avvio diretto da dentro lo zip)
if exist "package.json" goto HAS_PACKAGE
echo =======================================================
echo [ATTENZIONE! ERRORE CRITICO]
echo Sembra che tu stia provando ad avviare il file direttamente da dentro
echo la cartella compressa ZIP, senza prima aver estratto i file!
echo =======================================================
echo.
echo Per farlo funzionare correttamente, segui questi semplici passaggi:
echo.
echo 1. Chiudi questa finestra nera.
echo 2. Fai clic destro sul file ZIP che hai scaricato.
echo 3. Scegli "Estrai tutto..." (o "Extract All...") e premi "Estrai".
echo 4. Apri la cartella che si e' appena creata (quella con l'icona della cartella normale).
echo 5. Fai di nuovo doppio clic su "AVVIA_SU_WINDOWS.bat" da li'.
echo.
pause
exit

:HAS_PACKAGE
:: 2. VERIFICA PRESENZA NODE.JS
node -v >nul 2>&1
if errorlevel 1 goto NO_NODE

echo [1/2] Sto preparando i componenti interni... (Attendi qualche istante)
echo (Questo passaggio viene eseguito in automatico solo la prima volta)
echo.

:: Eseguiamo l'installazione standard dei pacchetti npm
call npm install
if errorlevel 1 goto ERROR_INSTALL

:: 3. VERIFICA E RISOLUZIONE DI ELECTRON (Senza usare blocchi nidificati per evitare bug di interpretazione Windows)
if exist "node_modules\electron\path.txt" goto START_APP

echo.
echo =======================================================
echo [INFO] Rilevato problema nei file eseguibili di Electron.
echo Tento il download manuale forzato del binario per Windows...
echo (Richiede connessione ad internet)
echo =======================================================
echo.

:: Primo tentativo: eseguiamo direttamente lo script di installazione del modulo electron
node node_modules\electron\install.js

if exist "node_modules\electron\path.txt" goto START_APP

echo.
echo [INFO] Primo tentativo fallito. Tento la ricostruzione tramite npm...
call npm rebuild electron

if exist "node_modules\electron\path.txt" goto START_APP

echo.
echo [INFO] Secondo tentativo fallito. Tento l'installazione forzata con script...
call npm install electron --foreground-scripts --no-audit

if not exist "node_modules\electron\path.txt" goto ERROR_ELECTRON

:START_APP
echo.
echo [OK] Eseguibili di Electron configurati con successo!
echo.

echo.
echo [2/2] Sto avviando l'applicazione sul tuo schermo...
echo.
echo =======================================================
echo L'applicazione si aprira' ora in una finestra dedicata!
echo Nota: Non chiudere questa finestra nera mentre usi il programma.
echo =======================================================
echo.

call npm run electron:start
if errorlevel 1 goto ERROR_RUN
goto END

:NO_NODE
echo =======================================================
echo [ATTENZIONE] Node.js non e' ancora riconosciuto dal sistema!
echo =======================================================
echo.
echo Se hai appena installato Node.js, devi fare una di queste cose:
echo.
echo OPZIONE A: Chiudi tutte le cartelle aperte e riapri la cartella
echo            del programma, poi riavvia questo file.
echo.
echo OPZIONE B: Riavvia semplicemente il computer, cosi' Windows
echo            attivera' Node.js in automatico.
echo.
echo Se invece non hai ancora completato l'installazione:
echo.
echo 1. Apri questo link su internet: https://nodejs.org
echo 2. Clicca sul pulsante verde con scritto "LTS" per scaricarlo.
echo 3. Apri il file scaricato e premi sempre "Avanti" (Next) fino alla fine.
echo.
pause
exit

:ERROR_INSTALL
echo.
echo =======================================================
echo [ERRORE] Impossibile configurare i file necessari.
echo =======================================================
echo Assicurati che il tuo computer sia connesso a internet la prima volta
echo che avvii questo file, per permettere l'autoinstallazione.
echo.
pause
exit

:ERROR_ELECTRON
echo.
echo ====================================================================
echo [NOTA DI SUPPORTO] Installazione di Electron parziale o bloccata.
echo ====================================================================
echo Non preoccuparti! Windows o il tuo antivirus hanno bloccato Electron,
echo ma puoi usare l'applicazione in modalita' sicura direttamente nel
echo tuo browser internet preferito (Google Chrome, Microsoft Edge, ecc.)
echo.
echo Funzionera' nello stesso identico modo, salvando tutto sul computer!
echo.
echo Premi un tasto per avviare il tracker nel tuo browser...
pause
goto START_BROWSER

:START_BROWSER
echo.
echo =======================================================
echo Sto avviando il server locale per te...
echo.
echo L'applicazione verra' aperta tra pochissimo nel tuo browser
echo all'indirizzo: http://localhost:3000/?win=true
echo.
echo NOTA: Non chiudere questa finestra nera mentre usi l'app!
echo =======================================================
echo.
start "" "http://localhost:3000/?win=true"
call npm run dev
if errorlevel 1 goto ERROR_RUN
goto END

:ERROR_RUN
echo.
echo =======================================================
echo [ERRORE] Impossibile avviare il programma.
echo =======================================================
echo C'e' stato un problema durante l'avvio dell'applicazione.
echo Prova a riavviare il computer o esegui il file come amministratore.
echo.
pause
exit

:END
echo.
echo Applicazione terminata. Non esitare a riaprirla quando vuoi!
pause
