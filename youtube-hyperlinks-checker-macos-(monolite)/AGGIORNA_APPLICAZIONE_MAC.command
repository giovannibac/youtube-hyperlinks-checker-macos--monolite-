#!/bin/bash
# Forza l'esecuzione nella cartella in cui si trova questo file
cd "$(dirname "$0")"

clear
echo "========================================================="
echo "   LUIS BACALOV TRACKERS - COMODO AGGIORNAMENTO MAC      "
echo "========================================================="
echo ""

# File locale in cui salvare l'URL per non doverlo reinserire ogni volta
CONFIG_FILE="ai_studio_url.txt"
URL=""

if [ -f "$CONFIG_FILE" ]; then
  URL=$(cat "$CONFIG_FILE" | xargs)
fi

# Se l'URL non è configurato o è vuoto, lo chiediamo all'utente
if [ -z "$URL" ]; then
  echo "Non ho trovato un indirizzo pre-salvato."
  echo "Incolla l'URL del tuo progetto AI Studio (l'indirizzo internet"
  echo "della pagina della tua app, ad esempio: https://ais-pre-...) "
  echo "e poi premi [Invio]:"
  echo ""
  read -p "➔ INDIRIZZO: " URL
  
  # Rimuovi eventuali spazi bianchi o barre finali
  URL=$(echo "$URL" | xargs | sed 's/\/*$//')
  
  if [ -z "$URL" ]; then
    echo "❌ Errore: indirizzo non fornito. Aggiornamento annullato."
    read -p "Premi [Invio] per chiudere..."
    exit 1
  fi
  
  # Salva l'URL per le prossime volte
  echo "$URL" > "$CONFIG_FILE"
fi

echo ""
echo "🔗 Indirizzo AI Studio configurato: $URL"
echo ""

echo "📥 [1/4] Download dell'applicazione aggiornata..."
# Eseguiamo il download dei file sorgenti tramite la nostra API
curl -L -k -s --fail -o temp_sorgenti.zip "$URL/api/download-project-source"

if [ $? -ne 0 ] || [ ! -f "temp_sorgenti.zip" ]; then
  echo "❌ Errore durante il download!"
  echo "Verifica che il tuo progetto in AI Studio sia avviato e che l'indirizzo sia corretto."
  echo "Se l'indirizzo è cambiato, puoi modificarlo aprendo il file '$CONFIG_FILE' sul tuo Mac."
  echo ""
  read -p "Premi [Invio] per chiudere..."
  exit 1
fi

echo "✓ Download completato con successo!"
echo ""

echo "📂 [2/4] Estrazione dei nuovi file..."
# Estraiamo l'archivio sovrascrivendo i file precedenti ma mantenendo la cartella
unzip -o -q temp_sorgenti.zip
rm temp_sorgenti.zip
echo "✓ File estratti!"
echo ""

echo "📦 [3/4] Installazione automatica delle dipendenze..."
# Eseguiamo l'installazione locale delle librerie
npm install

if [ $? -ne 0 ]; then
  echo "⚠️  Attenzione: si è verificato un avviso durante l'installazione."
  echo "Continuo comunque con la compilazione..."
fi
echo ""

echo "⚙️ [4/4] Compilazione guidata ed esportazione app Mac..."
# Avviamo il pacchettizzatore nativo Electron per Apple Silicon Mac
npm run electron:pack -- --force

if [ $? -ne 0 ]; then
  echo "❌ Errore durante la compilazione o creazione dell'applicazione Mac."
  echo ""
  read -p "Premi [Invio] per chiudere..."
  exit 1
fi

echo ""
echo "========================================================="
echo "🎉 AGGIORNAMENTO COMPLETATO CON SUCCESSO! 🎉"
echo "========================================================="
echo "La nuova applicazione nativa aggiornata si trova nella"
echo "cartella 'packaged-app' presente proprio qui accanto."
echo "========================================================="
echo ""
read -p "Premi [Invio] per chiudere questa finestra..."
