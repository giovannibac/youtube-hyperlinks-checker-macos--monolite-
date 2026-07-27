#!/bin/bash
# Forza l'esecuzione nella cartella dove risiede questo script
cd "$(dirname "$0")"

echo "=== LUIS BACALOV TRACKER - AGGIORNAMENTO E COMPILAZIONE ==="
echo ""

# 1. Pull delle ultime modifiche da GitHub (le modifiche fatte in AI Studio)
echo "📥 [1/3] Recupero degli ultimi aggiornamenti da GitHub..."
git pull origin main
echo ""

# 2. Controllo e installazione delle dipendenze node_modules
echo "📦 [2/3] Verifica e installazione delle dipendenze..."
npm install
echo ""

# 3. Compilazione ed esportazione dell'app nativa per macOS
echo "⚙️ [3/3] Compilazione ed esportazione dell'applicazione macOS..."
npm run electron:pack -- --force
echo ""

echo "✨ === PROCEDURA COMPLETATA CON SUCCESSO! ==="
echo "L'applicazione nativa aggiornata si trova nella cartella 'packaged-app'."
echo "========================================================="
echo ""
read -p "Premi [Invio] per chiudere questa finestra..."
