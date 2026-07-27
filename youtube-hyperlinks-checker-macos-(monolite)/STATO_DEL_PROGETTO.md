# Stato del Progetto: Luis Bacalov YouTube Trackers & Hyperlinks

## ⚠️ PROFILO UTENTE E REGOLE DI COMUNICAZIONE (MANDATORIO)
- **REGOLA FONDAMENTALE (CAVALLI A BRIGLIA STRETTA)**: NON PRENDERE MAI INIZIATIVE AUTONOME O MODIFICHE DI INTERFACCIA/STRUTTURA SE NON SONO STATE COMUNICATE E APPROVATE DALL'UTENTE IN PRECEDENZA. Ogni variazione del comportamento concordato va sottoposta preventivamente all'approvazione diretta scritta. L'assistente deve moderare l'impulso a programmare subito ("Action Over Talk") e dare priorità assoluta alla discussione preventiva con proposte scritte, logiche o grafiche.
- **REGOLA DI MEMORIA SUI PATTI PREGRESSI**: L'assistente deve studiare attentamente quanto già deciso in precedenza prima di elaborare proposte o redigere riassunti. È vietato fare riproposte scollegate che costringano l'utente a inseguire o correggere l'assistente su decisioni storiche già concordate.
- **L'utente non è un programmatore ed è estraneo agli aspetti del codice** (database, linguaggi, backend, ecc.). Ha una vastissima esperienza con computer macOS e Windows e desidera semplicità assoluto riscontro visivo.
- **STILE DI COMUNICAZIONE**: È SEVERAMENTE VIETATO usare gergo tecnico complesso o sigle informatiche nelle risposte destinate all'utente. Spiega solo gli aspetti visivi, l'utilità pratica e l'esperienza dell'interfaccia.
- **INIZIO NUOVA CHAT**: All'inizio di ogni nuova sessione, l'assistente deve leggere questo file per comprendere le caratteristiche e i requisiti decisi prima di proporre o fare modifiche.

---

## Architettura Corrente e Funzionalità Realizzate

1. **Scansione Video YouTube ("Analisi Video")**:
   - Traccia i video di YouTube incorporati sul sito, verificando la loro disponibilità e lo stato di sincronizzazione.
   - Animazione del pancake velocizzata e automatica alla fine del lavoro.
   - Confronto delle differenze storico (confronto con i report antecedenti o messaggi informativi se si confronta lo snapshot più vecchio dell'archivio).

2. **Scansione Collegamenti Esterni ("Controllo Hyperlinks")**:
   - Esamina tutti i collegamenti (`<a>`) presenti esclusivamente nella sezione *"Produzione artistica"* del sito `luisbacalov.com` in tutte e tre le lingue.
   - Esclude i link interni che rimandano all'interno del sito originario e ignora le piattaforme video (già gestite dall'altra sezione).
   - **Esportazione in formato CSV**: Sostituito il vecchio report txt statico con un sistema avanzato di esportazione CSV (in stile Excel). Le righe contengono una formula fissa `=HYPERLINK` per consentire all'utente di cliccare e testare i collegamenti direttamente dentro il foglio Excel, oltre a dettagli sulle pagine in cui il link è posizionato.
   - **Gestione "Forza Ricarica"**: Se una o più sottopagine del sito originale falliscono temporaneamente a causa di timeout di rete durante la scansione, il sistema le traccia visibilmente in una card colorata e fornisce un pulsante per rieseguire la ricarica manuale mirata solo per quel segmento, recuperando ed estraendo i relativi link.
   - **Solo Ultimo Scan per Hyperlink**: A differenza dei video che conservano uno storico di tutti gli scan precedenti, la sezione collegamenti non ha bisogno di storico e sovrascrive semplicemente l'ultimo scan nel file `hyperlinks-last-scan.json` sul Mac/PC dell'utente.
   - **Funzionalità "Verificato online" per Stati Incerti**:
     - Per evitare di dover controllare manualmente a ogni scansione i collegamenti "incerti" (quelli protetti da firewall o CDN, come i codici 403 o 429), l'utente può cliccare sul bottone **"Verificato online"**.
     - I link contrassegnati vengono spostati visivamente nel conteggio dei sani e **verranno ignorati (bypassati) nei report di scansione futuri**, lasciando la lista degli incerti pulita per i soli elementi nuovi o non ancora verificati.
     - **Salvaguardia di sicurezza**: Se uno di questi link memorizzati come validi dovesse andare realmente offline in futuro (es. errore 404, file rimosso o errore di rete), il sistema ignorerà il salva-condotto e lo segnalerà subito nella lista "Rossa" dei collegamenti rotti, garantendo di non perdere nessuna segnalazione critica.
     - **Memoria locale**: L'elenco dei link verificati viene salvato localmente nel `localStorage` del browser o dell'applicazione desktop (salvato quindi sul singolo dispositivo Mac o PC dell'utente).
     - **Sostituzione o Eliminazione su WordPress**: Se l'utente corregge un link su WordPress sostituendolo o rimuovendolo del tutto, il vecchio link scompare dal sito e non comparirà più nei successivi scan. L'applicazione si limita ad ignorare il vecchio link (non essendoci più pagine che lo referenziano) e aggiorna i conteggi generali senza compiere ulteriori azioni o errori.

---

## Ultimi Problemi Risolti con Successo (Inclusi in questa Sessione)

1. **PULSANTE PER "DOPPIA SCANSIONE" (DS)**:
   - **Icona minimalista con Lettere "DS"**: Sostituita la precedente icona grafica complessa con un design pulito ed elegante che mostra le lettere "**DS**" (Doppia Scansione) perfettamente armonizzate con lo stile delle icone circostanti.
   - **Presenza Esclusiva nella Sezione Video**: Su esplicito desiderio dell'utente, il pulsante per attivare la Doppia Scansione è presente **esclusivamente nella sezione Video**. È stato completamente rimosso dalla sezione Hyperlinks.
   - **Sintonia e Spaziatura Simmetrica**: Nella sezione Hyperlinks, al posto del pulsante DS rimosso, è stato inserito un **separatore vuoto trasparente di esattamente 28px**. Questo mantiene le proporzioni e garantisce che i pulsanti "Avvia/Arresta" di entrambe le sezioni mantengano esattamente la stessa identica larghezza e allineamento orizzontale.
   - **Uniformità dell'Altezza dei Pulsanti (28px)**: Raddrizzate le differenze di spessore verticale. Tutti i pulsanti di avvio/arresto (sia in Video che in Hyperlinks) sono stati impostati con un'altezza fissa e rigorosa di **28px** (`h-[28px]`), rendendoli perfettamente gemelli ed esteticamente coordinati.

2. **Blindatura e logica restrittiva del pulsante "Copia Rapporto"**:
   - **Logica concordata**: Il pulsante per copiare il report è ora cliccabile **SOLO quando una scansione è terminata con successo (completata o caricata da cache) ed i dati sono stati completamente caricati e visualizzati nei pannelli sottostanti**. È disabilitato durante l'inattività iniziale, durante lo stato di scansione attiva o se l'ultimo report è andato in errore.
   - **Interfaccia e Feedback visivo**: Quando è disabilitato, assume uno stile opaco, grigio chiarissimo e mostra l'icona bloccata con un messaggio d'aiuto specifico al passaggio del mouse (*"Il rapporto sarà disponibile al completamento della scansione"*). Non appena la scansione termina al 100% o viene ripristinato un report valido, si attiva istantaneamente con hover dinamico.
   - **Squinternamento e Rimpiccolimento del Font**: Su richiesta dell'utente, abbiamo mantenuto intatta la dicitura **"Copia Rapporto" / "Copy Report"**, ma abbiamo opportunamente rimpiccolito i font (portati a `text-[9.2px]`) per garantire una spaziatura impeccabile, elegante e del tutto priva di sovrapposizioni o sfasamenti estetici, sia nella sezione Video che in quella Hyperlinks.

3. **Integrità della Navigazione Libera tra le Sezioni**:
   - Abbiamo rimosso ogni barriera protettiva o restrizione nel piè di pagina: il pulsante di cambio sezione/modalità (*"Controllo video"* o *"Controllo hyperlinks"*) rimane **sempre visibile e pienamente operativo** in ogni istante, anche durante una scansione attiva in background. Questo consente all'utente di passare con disinvoltura da una sezione all'altra in tempo reale senza costrizioni o interruzioni nel flusso di lavoro.

4. **Ingrandimento moderato dei font nel riquadro azzurro (Hyperlinks)**:
   - I testi delle scritte informative nello sfondo celeste (*Pagine analizzate*, *Hyperlinks trovati*, *Hyperlinks sani*) sono stati ingranditi in modo moderato e bilanciato (portati a `text-[13.2px]`), rendendoli ora visivamente coerenti con la scala e l'importanza dei font dei pannelli sottostanti.
   - Di conseguenza, abbiamo aumentato proporzionalmente la spaziatura interna e l'altezza complessiva del riquadro azzurro per accogliere elegantemente le scritte più grandi.

5. **Miglioramento dell'animazione e ombra del pancake**:
   - Abbiamo inserito un'ombra sul pavimento ("floor shadow") molto morbida, sfumata ed estremamente naturale con effetto di sfocatura (`blur`) che rimane ancorata mentre il pancake si muove, garantendo un'armonia visiva realistica e senza righe dritte o sgradevoli.

6. **Interruzione e Gestione Logica della Scansione Video (Utente o Connessione persa)**:
   - In caso di interruzione o caduta di rete, i 3 box dei contatori tornano immediatamente a mostrare `0` in modo nitido. Inoltre, la dicitura dello stato in cima alla sezione mostra un testo chiaro, discreto ed elegante:
     - Se interrotta manualmente: *"Scansione interrotta dall'utente"* accolto da un cerchietto ambrato.
     - Se interrotta per mancanza di linea internet: *"Scansione interrotta — Connessione persa"* accolto da un indicatore rosso pulsante.
     - Abbiamo implementato dei listener di rete globali (evento `offline` del browser) che forzano in tempo reale lo stato in caso di scollegamento fisico dei cavi o spegnimento del Wi-Fi sul Mac.

7. **Risoluzione della dicitura "Stato 429 Too many requests" (specialmente su Wikipedia)**:
   - Abbiamo riscritto le richieste HTTP per Wikipedia introducendo ritardi casuali ("staggering") e identificandosi tramite un User-Agent cortese.

8. **Rimozione della rotellina "Ingranaggio" / Campo Dominio**:
   - Rimosso il menu a comparsa delle impostazioni e il relativo campo di testo "Dominio o URL di partenza", poiché la scansione è giustamente vincolata al sito ufficiale. Scansione immediata con un unico clic.

9. **Pulsante e Logica "Verificato online"**:
   - Creata un'interfaccia interattiva elegante, ad alta visibilità e sincronizzazione locale dinamica per nascondere, memorizzare e archiviare i collegamenti incerti controllati positivamente dall'utente. Pieno supporto bilingue (italiano/inglese).

10. **Interruzione dello Scan in caso di Perdita di Connessione (Watchdog e Timeout Assoluti)**:
    - Abbiamo implementato una funzione `fetchWithAbsoluteTimeout` in `/server.ts` che forza l'aborting immediato di qualsiasi richiesta di rete lenta o bloccata dopo un timeout prefissato (da 15s a 35s reali). Inoltre, abbiamo inserito un meccanismo di **Watchdog di inattività** (con monitoraggio ogni 10 secondi). Se l'app non registra alcun avanzamento reale per oltre 45 secondi consecutivi a causa della totale mancanza di rete (o se rileva una sequenza ininterrotta di errori di connessione), abortisce istantaneamente lo scan, impedisce il blocco infinito delle risorse e mostra immediatamente l'avviso all'utente.

11. **Auto-Espansione Intelligente dei Risultati Hyperlinks**:
    - Abbiamo modificato l'auto-espansione in `HyperlinkChecker.tsx` affinché le due sezioni (collegamenti interrotti e collegamenti con stati incerti) si aprano, in modo indipendente l'una dall'altra, soltanto se sono presenti effettivamente errori di quel preciso tipo. Se non ci sono errori, la sezione rimarrà chiusa di default.

12. **Blindatura dell'Anteprima Sandbox AI Studio vs App Standalone (macOS / Windows)**:
    - Abbiamo modificato sia il file di avvio principale (`src/main.tsx`) che la logica dell'applicazione (`src/App.tsx`) introducendo una separazione netta: il sistema rileva se è in esecuzione all'interno di un iframe di anteprima (`window.self !== window.top`). Se si trova all'interno dell'anteprima, tutte le pulizie cache e le disiscrizioni dei Service Worker sono **disabilitate di default** (garantendo stabilità totale del monitor). Il pulsante fisico **"Aggiorna PWA"** è stato **nascosto visivamente** nell'anteprima e compare solo se l'applicazione viene aperta normalmente all'esterno della piattaforma.

13. **Semplificazione Interfaccia Hyperlinks (Rimozione Filtri e Ricerca Esterni)**:
    - Abbiamo completamente rimosso la barra di ricerca e i selettori di filtro di stato esterni posizionati in precedenza sopra i pannelli dei risultati nella sezione Hyperlinks.
    - Questo risponde all'esigenza di alleggerire l'esperienza utente: a differenza della sezione Video, che possiede storici e richiede ricerche avanzate, i link della sezione Hyperlinks vanno considerati visivamente come una lista lineare di elementi da verificare manualmente uno ad uno. L'interfaccia resulta ora decisamente più pulita, leggera e focalizzata.

14. **Rimozione Filtri Interni del Pannello "Pagine Analizzate" (Hyperlinks)**:
    - Abbiamo eliminato il campo di ricerca e i filtri di stato interni dal pannello estensibile *"Pagine analizzate"* (Registro pagine scansionate), mostrando direttamente e in modo lineare le pagine scansionate senza comandi ridondanti.
    - La sezione Video conserva intatta la sua ricca interfaccia di ricerca interna ed esterna sui pannelli per poter ricercare i titoli o stati dei video storici, stabilendo così una chiara e logica coerenza d'uso tra le due metà dell'applicazione.

15. **Funzione "Verificato online" Sessionale anche per i Link Rotti (Lista Rossa)**:
    - Abbiamo esteso la logica dell'attivazione dello stato "Verificato online" consentendo all'utente di marcare come temporaneamente verificati anche i singoli link catalogati come totalmente "Interrotti" (rossi) per la sessione corrente.
    - Cliccando sul pulsante dedicato, il link viene rimosso dal conteggio dei rotti e raggruppato nei sani, permettendo all'utente di esaminare la lista attiva in tempo reale sfoltendola durante il controllo.

16. **AVVISO CENTRALE DOPPIA SCANSIONE COMPLETATA (MODALE MODERNO)**:
    - **Popup Centrato della Doppia Scansione**: Implementato come un pannello modale perfettamente centrato a schermo, con sfondo semi-trasparente sfocato per dare senso di tridimensionalità. È sempre visibile indipendentemente dallo scorrimento verticale e dalla sezione attiva in quel momento.
    - **Grafica Elegante e Discreta**:
      - Un'icona ambrata circolare stilizzata con le lettere "**DS**" al centro (in piena armonia con il relativo pulsante).
      - Il testo pulitissimo bilingue: *"Scansione Video e Hyperlinks completata"*.
      - Un piccolo pulsante discreto "✕" in alto a destra per la chiusura rapida.
      - Un pulsante d'azione integrato ambrato armonioso per confermare ("*Ok, va bene*"), rifinito in tonalità scura (`text-amber-950`) su sfondo ambra soft (`bg-amber-100`) per la massima coerenza visiva.
    - **Continuità di visualizzazione (No Switch Tab Automatico)**: Quando la prima scansione (Video) termina con successo, il sistema avvia automaticamente la seconda scansione (Hyperlinks) in background rimandando l'avviso popup alla conclusione reale complessiva, **senza cambiare mai forzatamente la sezione visualizzata**. L'utente può così continuare ad analizzare i video mentre la scansione hyperlinks procede in background, e alla fine riceverà il popup d'avviso direttamente sulla schermata in cui si trova. Inoltre, il pulsante **DS** (scansione doppia) rimane evidenziato in colore ambra (indicando visivamente che il ciclo è ancora attivo nella seconda fase) sebbene rimanga protetto e disabilitato da ulteriori clic fino al termine complessivo dell'operazione.

17. **Rimozione Setup Sperimentale Android (Capacitor) in favore di Web/Mac/Windows**:
    - **Focalizzazione e Pulizia Workspace**: Abbiamo rimosso interamente la cartella sperimentale `/android` e il file `capacitor.config.ts`, consolidando la concentrazione sulla PWA Web e sulle app per PC Desktop (macOS e Windows 10/11) con Electron, garantendo zero "scorie d'archivio".

18. **Ristrutturazione e Semplificazione Estrema dei Video Offline**:
    - **Sintesi in un'Unica Riga**: Abbiamo eliminato del tutto il blocco descrittivo inferiore *"Video non riproducibile..."* per rimuovere ogni ridondanza visiva e salvare prezioso spazio verticale.
    - **Indicazione Errore Integrata**: La riga del titolo del video offline è stata modificata in `Video Offline Errore [Codice Errore] - Dettagli non disponibili` (es. *Video Offline Errore HTTP 403 - Dettagli non disponibili*), evidenziata interamente in tonalità rossa (`text-red-700`) per identificare l'anomalia all'istante ed eliminare ogni elemento duplicato o superfluo.
    - **Miniatura Pulita**: Resta inalterata la miniatura pulita con l'icona del link spezzato rosso.

19. **Blindatura e stabilità della schermata di autenticazione su browser multipli (Brave, Firefox, ecc.)**:
    - Abbiamo riscontrato un potenziale sfasamento su browser con restrizioni di privacy attive o scudi (Brave, Firefox) al primo avvio assoluto: a causa del caricamento asincrono iniziale dello stato di autenticazione, se la verifica non si era ancora conclusa, il sistema poteva erroneamente procedere a visualizzare lo scheletro dell'interfaccia principale sebbene non vi fosse una sessione valida.
    - Abbiamo blindato la logica del rendering: ora l'applicazione applica una politica restrittiva ed esplicita. Se lo stato di autenticazione non è espressamente impostato su `true` (`isAuthenticated !== true`), l'interfaccia principale viene completamente inibita e viene mostrata fin da subito e tassativamente la sola pagina di accesso (login). Questo garantisce un caricamento impeccabile, coerente e sicuro su ogni browser e dispositivo.

20. **Restyling dei singoli record storici nel pannello delle Scansioni**:
    - Per rendere le righe degli snapshot salvati visivamente distinte riducendo al contempo il carico grafico e preservando la massima pulizia, abbiamo implementato un raffinato layout a striping alternato ("a zebra").
    - I record non attivi si susseguono in modo continuo e compatto, alternandosi elegantemente tra sfondo bianco puro e un caldissimo grigio-miele chiarissimo (`bg-[#fcfbfa]`), separati da una linea di divisione sottile e morbida sul fondo (`border-b border-gray-100`).
    - Lo snapshot correntemente caricato mantiene inalterata la sua struttura esclusiva ed evidenziata a box ('card' indipendente arrotondata) con sfondo indaco traslucido, delicato contorno viola/bluativo (`border-indigo-200/70`) e micro-margini di respiro (`my-1.5`) che lo isolano e lo pongono visivamente in rilievo ed evidenza immediata.

21. **PANNELLO DI SIMULAZIONE DATI (DEMO LIVE) IN ENTRAMBE LE SEZIONI**:
    - **Pulsante ACCENDI/SPEGNI per Sezione Video e Hyperlinks**: Abbiamo posizionato un pulsante dedicato, raffinato ed elegante per avviare o arrestare una simulazione di dati fittizi in entrambe le aree dell'applicazione.
    - **Visualizzazione Badge "Demo Live"**: All'attivazione, un indicatore luminoso ad alta visibilità "Demo Live" compare in tempo reale per evidenziare lo stato della simulazione.
    - **Pronta Espansione e Navigazione dei Layout**: All'attivazione del toggle, il sistema riempie istantaneamente i pannelli espandibili di dati simulati (sia per la sezione Video che per Hyperlinks) permettendo all'utente di testare, espandere e convalidare l'aspetto grafico ed il perfetto comportamento responsive sui dispositivi mobili in qualunque momento.
    - **Auto-Disattivazione su Scansione Reale**: Se l'utente decide di avviare una scansione reale o doppia reale, il sistema disattiva automaticamente la simulazione per evitare sovrapposizioni e garantire risultati sani e reali.

---

## Stato dei File e di Backup di Sicurezza (Milestone 14 Giugno 2026)

In caso di incidenti o se si desidera tornare esattamente a questa situazione clinica e verificata al 100%:
- **`src/App.tsx` & `server.ts`**: Versioni attualmente attive, verificate e stabili al 100%.
- **`src/components/VideoList.tsx`**: Contiene la lista video aggiornata con l'ottimizzazione del layout offline, la miniatura minimalista e il pulsante *"Controlla su YouTube"*.
- **`src/components/VideoList_backup_june14.tsx`**: Copia congelata di sicurezza dell'implementazione VideoList stabile.
- **Integrazione "Il Postino" (`src/components/FatherScoreIcon.tsx`)**: Risolto l'errore di compilazione. L'immagine originale dello spartito (`il_postino.png`) è codificata in formato Base64 direttamente all'interno del componente React como esportazione nominale (`export function FatherScoreIcon...`).
- **`src/components/CrawlConfig.tsx`**: Contiene il pannello di controllo della sezione "Video" con il pulsante Doppia Scansione posizionato correttamente al centro.
- **`src/components/HyperlinkChecker.tsx`**: Contiene il pannello di controllo della sezione "Hyperlinks" con il pulsante di attivazione della scansione doppia e l'elenco dei link.
- **`src/App_backup_june7.tsx`** e **`server_backup_june7.ts`**: Copie di sicurezza congelate.

---

## 🔍 Monitoraggio e Diagnostica del Server (Novità Giugno 2026)
Abbiamo introdotto un file di tracciamento isolato denominato `/DIAGNOSTICA_SITO.md`.
*   **Workflow Diagnostico**: Quando l'utente richiede di **"Fai un test diagnostico del sito"**, l'assistente esegue un test della raggiungibilità di rete della Home e delle sottopagine interne, annotando i codici di risposta di rete (HTTP 200 o HTTP 500) e registrando i risultati storici e lo stato corrente nel file `/DIAGNOSTICA_SITO.md`.
*   **Stato risolto**: Il 15 Giugno 2026, l'errore **HTTP 500** introdotto dai tecnici degli amministratori del sito (durante l'aggiornamento a WP 7.0 e PHP 8.3) sulle sottopagine è stato completamente **risolto**. Entrambi i canali (Home e sottopagine come `/produzione-artistica/...`) rispondono ora correttamente con codice **HTTP 200 OK**, permettendo all'applicazione di monitoraggio e scansione di funzionare normalmente a pieno regime.

---

## 🚀 Situazione Aggiornamento Locale & Workflow

1. **Esito delle Verifiche Diagnostiche**:
   - Scaricando direttamente il pacchetto ZIP dall'ambiente di sviluppo, decomprimendolo sul Mac e compilando manualmente tramite terminale, l'applicazione locale si avvia istantaneamente mostrando la nuova grafica aggiornata al 100%.
   - Questo dimostra che non ci sono problemi legati a cache del browser, cache del sistema operativo, service worker o restrizioni di quarantena/translocation di macOS.

2. **Workflow di Sviluppo Concordato**:
   - Per scaricare l'app, l'utente procede con il metodo tradizionale manuale (old-school): scaricare l'archivio ZIP direttamente dall'ambiente di sviluppo e avviarlo manualmente tramite terminale.
   - Questo garantisce l'assoluta affidabilità del codice compilato, rispecchiando all'istante l'ultima versione visibile nel server di anteprima.

---

## 🚀 Prossimi Passi Concordati (Prossima Sessione di Chat)

Il prossimo obiettivo concordato per proteggere il server di produzione da sovraccarichi causati da terzi o crawler malevoli è:
- **Implementazione di una Schermata di Autenticazione (Schermata di Login) SELETTIVA**:
  - Configurare una pagina di accesso (finestra di login) sicura integrata nell'applicazione.
  - **Funzionamento Generico e Flessibile**: Invece di limitare il controllo al solo dominio di Render, l'app applicherà una logica inversa ed estremamente flessibile. Mostrarà la schermata di login su **qualsiasi server web pubblico di produzione** (nel caso in cui in futuro decidessi di spostare la PWA su un altro hosting cloud).
  - **Bypass Intelligente**: Il login verrà **automaticamente bypassato** (senza chiedere credenziali) in tutti i seguenti casi:
    - Quando l'applicazione gira in locale sul computer (`localhost`, `127.0.0.1`).
    - Nelle varianti desktop compilate direttamente per **Mac e PC Windows**.
    - All'interno della **Preview di Sviluppo interna di Google AI Studio** (rilevando i domini interni della piattaforma di test).
  - Solo chi inserisce le credenziali corrette sbloccherà l'interfaccia di scansione e i pulsanti della PWA caricata pubblicamente online, proteggendo il server da abusi di bot, crawler o estranei e salvaguardando il piano di hosting.
