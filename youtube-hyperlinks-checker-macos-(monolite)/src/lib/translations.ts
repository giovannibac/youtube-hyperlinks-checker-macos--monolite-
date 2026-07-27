export interface Dictionary {
  // Common / Navigation
  appName: string;
  subHeader: string;
  crawlTab: string;
  directAuditTab: string;
  footerLine: string;
  poweredBy: string;

  // CrawlConfig
  auditControl: string;
  auditConfig: string;
  auditConfigSub: string;
  crawling: string;
  standby: string;
  targetDomain: string;
  relativeResolve: string;
  siteSections: string;
  homepagePreset: string;
  artisticPreset: string;
  newsPreset: string;
  galleryPreset: string;
  scanBufferLimit: string;
  beginCrawl: string;
  stop: string;
  clearHistory: string;
  advanced: string;

  // StatsOverview
  statsTitle: string;
  pagesScanned: string;
  totalVideos: string;
  onlineVideos: string;
  offlineVideos: string;
  completionRate: string;
  ofPages: string;
  ofVideos: string;
  rateSub: string;

  // VideoList
  uniqueVideosTitle: string;
  videoListSub: string;
  searchVideosPlaceholder: string;
  allStatus: string;
  online: string;
  removed: string;
  noVideosFound: string;
  unrecognizedWarning: string;
  positionsText: string;
  foundOnPage: string;

  // PageList
  scannedPagesTitle: string;
  scannedPagesSub: string;
  activeAutomatedRetry: string;
  forceRetryBtn: string;
  colUrl: string;
  colVideosCount: string;
  colStatus: string;
  statusScanned: string;
  statusFailed: string;
  statusPending: string;
  noPagesLogged: string;

  // SnapshotManager
  snapshotTitle: string;
  snapshotSub: string;
  saveNewBtn: string;
  savePlaceholder: string;
  cancel: string;
  save: string;
  googleDriveCloudBackup: string;
  driveConnectedAs: string;
  disconnectBtn: string;
  folderReady: string;
  unsecuredLocalWarning: string;
  connectDriveBtn: string;
  continueLocalBtn: string;
  localSnapshots: string;
  driveSnapshots: string;
  emptySnapshots: string;
  saveAction: string;
  loadAction: string;
  deleteAction: string;

  // SnapshotComparer
  snapshotComparer: string;
  comparerTitle: string;
  comparerSub: string;
  baselineSnap: string;
  comparisonSnap: string;
  compPlaceholder: string;
  compareBtn: string;
  hideDetails: string;
  noDiffs: string;
  diffsSummary: string;
  diffOffline: string;
  diffOnline: string;
  diffFoundOnPage: string;

  // AiAuditResult
  aiTitle: string;
  aiSub: string;
  aiPromptBtn: string;
  aiGenerating: string;
  aiReportResult: string;

  // ActiveChangesHighlight
  activeChangesTitle: string;
  activeChangesSub: string;
  changesGoOffline: string;
  changesGoOnline: string;
  restoredOnline: string;

  // Quick Audit
  quickAuditTitle: string;
  quickAuditSub: string;
  quickAuditPlaceholder: string;
  quickAuditBtn: string;
  quickAuditLoading: string;
  directScanOutcome: string;
  analysisFailed: string;
  noVideosDetected: string;

  // Drive Modal
  modalTitle: string;
  modalSub: string;
  modalLabel: string;
  modalWarning: string;

  // Drive Sync Status
  driveConnected: string;
  driveDisconnected: string;
  driveReconnect: string;

  // Hyperlinks section 4 boxes & panels
  hpPagesScanned: string;
  hpHyperlinksDetected: string;
  hpBrokenHyperlinks: string;
  hpUncertainHyperlinks: string;
  hpScannedPagesLog: string;
}

export const translations: Record<"en" | "it", Dictionary> = {
  en: {
    appName: "Monitor integrity hyperlinks luisbacalov.com",
    subHeader: "Maestro Luis Bacalov Heritage",
    crawlTab: "Crawl Site",
    directAuditTab: "Link Audit",
    footerLine: "Dedicated helper tool for the legacy estate of composition maestro Luis Bacalov",
    poweredBy: "Powered by Gemini 3.5 & Node.js",

    auditControl: "Analysis Control",
    auditConfig: "Configuration",
    auditConfigSub: "Configure the target path or sitemap URL to start crawling",
    crawling: "IN PROGRESS",
    standby: "STANDBY",
    targetDomain: "Target Scraped Domain or URL",
    relativeResolve: "same-host relative links will resolve",
    siteSections: "Bacalov Site Sections",
    homepagePreset: "Homepage (Start)",
    artisticPreset: "Artistic Production",
    newsPreset: "News & Events",
    galleryPreset: "Gallery Info",
    scanBufferLimit: "Scan Buffer Limit",
    beginCrawl: "Start",
    stop: "Stop",
    clearHistory: "Reset Crawl History",
    advanced: "Advanced",

    statsTitle: "Audit Metrics Dashboard",
    pagesScanned: "Pages Scanned",
    totalVideos: "Total YouTube Embeds",
    onlineVideos: "Online Tracks",
    offlineVideos: "Dead Embeds / Broken",
    completionRate: "System Health Rate",
    ofPages: "of target pages",
    ofVideos: "of detected frame links",
    rateSub: "Percentage of functional live embeds",

    uniqueVideosTitle: "Unique Video Embeddings Found",
    videoListSub: "Interactive lookup table listing identified video keys and their playback validation state",
    searchVideosPlaceholder: "Filter table by Video title, ID, or Page url...",
    allStatus: "All Status",
    online: "Online",
    removed: "Removed / Dead",
    noVideosFound: "No unique YouTube representations detected in current session dataset.",
    unrecognizedWarning: "Note: The video above is not listed in the standard ordered sequence of the page. It appears after the known works.",
    positionsText: "Position indexed on page",
    foundOnPage: "Found on page:",

    scannedPagesTitle: "Scanned Pages Log",
    scannedPagesSub: "Execution records of crawls and automatic checks",
    activeAutomatedRetry: "Unresolved Failed Pages Detected",
    forceRetryBtn: "Force Retry Pages",
    colUrl: "Url",
    colVideosCount: "YouTube Videos Found",
    colStatus: "Crawl Status",
    statusScanned: "Scanned",
    statusFailed: "Failed",
    statusPending: "Pending",
    noPagesLogged: "No pages have been logged in this session yet.",

    snapshotTitle: "Local & Cloud Snapshots History",
    snapshotSub: "Manage site-wide monitoring baseline history points",
    saveNewBtn: "Save Current State to New Snapshot",
    savePlaceholder: "E.g., Pre-deployment check",
    cancel: "Cancel",
    save: "Save",
    googleDriveCloudBackup: "Google Drive Cloud Storage",
    driveConnectedAs: "Drive Sync Connected as:",
    disconnectBtn: "Disconnect Sync",
    folderReady: "Workspace folder 'YouTube Snapshot History' is synced.",
    unsecuredLocalWarning: "Snapshots are loaded temporarily in server cache memory and might disappear when Cloud Run spins down.",
    connectDriveBtn: "Connect Google Drive",
    continueLocalBtn: "Continue with temporary local storage",
    localSnapshots: "Temporary Local Snapshots",
    driveSnapshots: "Google Drive Snapshots",
    emptySnapshots: "No saved snapshots found.",
    saveAction: "Save Snapshot",
    loadAction: "Load",
    deleteAction: "Delete",

    snapshotComparer: "Snapshot Comparison Tool",
    comparerTitle: "Compare Audit Snapshots",
    comparerSub: "Highlight deleted or restored videos between two saved states",
    baselineSnap: "Baseline (Older Snapshot)",
    comparisonSnap: "Target (Newer Snapshot)",
    compPlaceholder: "Select comparison snapshot...",
    compareBtn: "Compare Snapshots",
    hideDetails: "Hide details",
    noDiffs: "Comparison complete: Both snapshots contain identical video embed sets. No drift noticed.",
    diffsSummary: "Changes detected between baseline and target:",
    diffOffline: "Went Offline / Removed",
    diffOnline: "Now Online / Re-added",
    diffFoundOnPage: "Originally embedded in page",

    aiTitle: "Gemini AI Interactive Audit Assistant",
    aiSub: "Analyze the current scan results with GenAI to identify structural issues, broken patterns, and get recommendations",
    aiPromptBtn: "Generate Audit Analysis",
    aiGenerating: "Synthesizing site structure with Gemini model...",
    aiReportResult: "AI Performance Analysis & Recommendations",

    activeChangesTitle: "Active Live Changes Detected",
    activeChangesSub: "We noticed differences compared to your older historical baselines!",
    changesGoOffline: "video embeds became unavailable (removed or blocked)",
    changesGoOnline: "new video embeds were detected",
    restoredOnline: "restored back online",

    quickAuditTitle: "Instant Link Integrity Check",
    quickAuditSub: "Type or paste any specific page URL to instantly extract embedded YouTube frames and check their playback status without doing a site-wide crawl.",
    quickAuditPlaceholder: "e.g., https://luisbacalov.com/produzione-artistica/django/",
    quickAuditBtn: "Analyze",
    quickAuditLoading: "Scanning...",
    directScanOutcome: "DIRECT_SCAN_OUTCOME",
    analysisFailed: "Immediate analysis failed",
    noVideosDetected: "No YouTube videos or link representations were detected on this webpage template.",

    modalTitle: "Secure Snapshot Storage",
    modalSub: "Connect your Google Drive to permanently save your crawl snapshots in your cloud-based storage:",
    modalLabel: "YouTube Snapshot History luisbacalov.com",
    modalWarning: "This protects your historical audit comparisons from accidental local browser purges or container environment recycles.",
    
    driveConnected: "Drive Online",
    driveDisconnected: "Drive Offline",
    driveReconnect: "Drive Offline",

    // Hyperlinks section 4 boxes & panels
    hpPagesScanned: "Pages Scanned",
    hpHyperlinksDetected: "Hyperlinks Detected",
    hpBrokenHyperlinks: "Broken Hyperlinks",
    hpUncertainHyperlinks: "Uncertain Hyperlinks",
    hpScannedPagesLog: "Scanned Pages Log"
  },
  it: {
    appName: "Monitor integrità hyperlinks luisbacalov.com",
    subHeader: "Eredità del Maestro Luis Bacalov",
    crawlTab: "Scansiona Sito",
    directAuditTab: "Controllo Link",
    footerLine: "Strumento di supporto dedicato per il patrimonio storico del maestro di composizione Luis Bacalov",
    poweredBy: "Sviluppato con Gemini 3.5 & Node.js",

    auditControl: "Controllo Analisi",
    auditConfig: "Configurazione",
    auditConfigSub: "Configura il percorso o la sitemap di partenza per l'analisi",
    crawling: "IN CORSO",
    standby: "IN ATTESA",
    targetDomain: "Dominio o URL Target da Scansionare",
    relativeResolve: "i link relativi dello stesso host verranno risolti",
    siteSections: "Sezioni del Sito di Bacalov",
    homepagePreset: "Homepage (Inizio)",
    artisticPreset: "Produzione Artistica",
    newsPreset: "News & Eventi",
    galleryPreset: "Info Galleria",
    scanBufferLimit: "Limite di Pagine Scansionate",
    beginCrawl: "Avvia",
    stop: "Arresta",
    clearHistory: "Reimposta Cronologia Scansione",
    advanced: "Avanzate",

    statsTitle: "Pannello Metriche di Controllo",
    pagesScanned: "Pagine Scansionate",
    totalVideos: "Embed YouTube Totali",
    onlineVideos: "Tracce Online",
    offlineVideos: "Video Offline / Rimossi",
    completionRate: "Tasso di Salute del Sistema",
    ofPages: "delle pagine tracciate",
    ofVideos: "dei link video rilevati",
    rateSub: "Percentuale di embed funzionanti online",

    uniqueVideosTitle: "Embed Video Unici Trovati",
    videoListSub: "Tabella di ricerca interattiva che elenca i video identificati e il loro stato di riproduzione",
    searchVideosPlaceholder: "Filtra la tabella per Titolo del video, ID o URL della pagina...",
    allStatus: "Tutti gli Stati",
    online: "Online",
    removed: "Offline / Rimosso",
    noVideosFound: "Nessun embed YouTube unico rilevato nel database della sessione corrente.",
    unrecognizedWarning: "Nota: Il video qui sopra non appartiene all'elenco ordinato standard della pagina. Appare dopo le opere d'arte note.",
    positionsText: "Posizione indicizzata nella pagina",
    foundOnPage: "Trovato sulla pagina:",

    scannedPagesTitle: "Registro Pagine Scansionate",
    scannedPagesSub: "Resoconto di esecuzione delle scansioni e controlli automatici",
    activeAutomatedRetry: "Rilevate Pagine con Errori non Risolti",
    forceRetryBtn: "Forza Riprova Pagine",
    colUrl: "Url",
    colVideosCount: "Video YouTube Trovati",
    colStatus: "Stato Scansione",
    statusScanned: "Scansionata",
    statusFailed: "Fallita",
    statusPending: "In coda",
    noPagesLogged: "Nessuna pagina è ancora stata logged in questa sessione.",

    snapshotTitle: "Cronologia degli Snapshot Locali & Cloud",
    snapshotSub: "Gestisci gli snapshot storici e le baseline di monitoraggio dell'intero sito",
    saveNewBtn: "Salva Stato Corrente in un Nuovo Snapshot",
    savePlaceholder: "Es. Controllo prima delle modifiche",
    cancel: "Annulla",
    save: "Salva",
    googleDriveCloudBackup: "Archivio Cloud Google Drive",
    driveConnectedAs: "Sincronizzazione Drive Attiva come:",
    disconnectBtn: "Disconnetti Account",
    folderReady: "La cartella di lavoro 'YouTube Snapshot History' è sincronizzata.",
    unsecuredLocalWarning: "Gli snapshot sono caricati temporaneamente nella memoria cache del server e potrebbero scomparire al riavvio del container Cloud Run.",
    connectDriveBtn: "Connetti Google Drive",
    continueLocalBtn: "Continua con l'archiviazione locale temporanea",
    localSnapshots: "Snapshot Locali Temporanei",
    driveSnapshots: "Snapshot Google Drive",
    emptySnapshots: "Nessuno snapshot salvato trovato.",
    saveAction: "Salva Snapshot",
    loadAction: "Carica",
    deleteAction: "Elimina",

    snapshotComparer: "Strumento di Confronto Snapshot",
    comparerTitle: "Confronta Snapshot di Controllo",
    comparerSub: "Evidenzia i video eliminati o ripristinati tra due stati salvati",
    baselineSnap: "Baseline (Snapshot Precedente)",
    comparisonSnap: "Target (Nuovo Snapshot)",
    compPlaceholder: "Seleziona lo snapshot per il confronto...",
    compareBtn: "Confronta Snapshot",
    hideDetails: "Nascondi dettagli",
    noDiffs: "Confronto completato: Entrambi gli snapshot contengono lo stesso set di video. Nessuna variazione trovata.",
    diffsSummary: "Modifiche rilevate tra la baseline e il target:",
    diffOffline: "Diventato Offline / Rimosso da YouTube",
    diffOnline: "Ora Online / Reinserito",
    diffFoundOnPage: "Inizialmente integrato nella pagina",

    aiTitle: "Assistente di Controllo Interattivo Gemini AI",
    aiSub: "Analizza i risultati della scansione corrente con l'GenAI per identificare problemi strutturali, pattern danneggiati e raccomandazioni",
    aiPromptBtn: "Genera Analisi con AI",
    aiGenerating: "Sintetizzando la struttura del sito con il modello Gemini...",
    aiReportResult: "Analisi delle Prestazioni & Raccomandazioni AI",

    activeChangesTitle: "Rilevate Modifiche Attive in Tempo Reale",
    activeChangesSub: "Abbiamo riscontrato differenze rispetto ai tuoi snapshot storici!",
    changesGoOffline: "embed video non sono più disponibili (rimossi da YouTube o bloccati)",
    changesGoOnline: "nuovi embed video sono scritti nel sito",
    restoredOnline: "ripristinati online",

    quickAuditTitle: "Verifica Istantanea Integrità",
    quickAuditSub: "Scrivi o incolla l'URL di una pagina specifica per estrarre istantaneamente i video YouTube e verificarne lo stato di riproduzione senza avviare una scansione completa del sito.",
    quickAuditPlaceholder: "es. https://luisbacalov.com/produzione-artistica/django/",
    quickAuditBtn: "Analizza",
    quickAuditLoading: "Analisi in corso...",
    directScanOutcome: "RISULTATO_ANALISI_DIRETTA",
    analysisFailed: "Analisi istantanea fallita",
    noVideosDetected: "Nessun video YouTube o collegamento di incorporamento rilevato in questa pagina.",

    modalTitle: "Archiviazione Sicura degli Snapshot",
    modalSub: "Connetti il tuo account Google Drive per salvare permanentemente i tuoi snapshot di scansione sul tuo cloud privato:",
    modalLabel: "YouTube Snapshot History luisbacalov.com",
    modalWarning: "In questo modo proteggerai i tuoi confronti storici da cancellazioni accidentali della cache locale del browser o dal riavvio del container Cloud Run.",
    
    driveConnected: "Drive Online",
    driveDisconnected: "Drive Offline",
    driveReconnect: "Drive Offline",

    // Hyperlinks section 4 boxes & panels
    hpPagesScanned: "Pagine scansionate",
    hpHyperlinksDetected: "Hyperlinks rilevati",
    hpBrokenHyperlinks: "Hyperlinks interrotti",
    hpUncertainHyperlinks: "Hyperlinks incerti",
    hpScannedPagesLog: "Registro pagine scansionate"
  }
};
