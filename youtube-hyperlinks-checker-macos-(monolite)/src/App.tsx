import { useState, useEffect, useRef, FormEvent, useMemo } from "react";
import { 
  Compass, 
  Film, 
  ShieldCheck, 
  RefreshCw, 
  Sparkles, 
  Search, 
  HelpCircle, 
  Music, 
  Globe, 
  Flame, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowRight,
  Plus,
  Trash2,
  Cloud
} from "lucide-react";
import { CrawlJobState, SingleCheckResult, YouTubeVideo, CrawlSnapshot, HyperlinksJobState, HyperlinkCheck } from "./types";
import CrawlConfig from "./components/CrawlConfig";
import StatsOverview from "./components/StatsOverview";
import VideoList from "./components/VideoList";
import PageList from "./components/PageList";
import SnapshotManager from "./components/SnapshotManager";
import SnapshotComparer from "./components/SnapshotComparer";
import PancakeLane from "./components/PancakeLane";
import { FatherScoreIcon } from "./components/FatherScoreIcon";
import { translations } from "./lib/translations";
import CommandPalette from "./components/CommandPalette";
import HyperlinkChecker from "./components/HyperlinkChecker";
import { decodeHtmlEntities } from "./lib/chronology";
import { apiClient } from "./services/apiClient";


// Rileva se l'applicazione sta girando in versione nativa Android (Capacitor/Mobile)
const isAndroidApp = typeof window !== "undefined" && (
  !!(window as any).Capacitor ||
  window.location.origin.startsWith("capacitor://") ||
  window.location.search.includes("android=true") ||
  window.location.search.includes("platform=android")
);

// Rileva se l'applicazione sta girando all'interno del wrapper nativo per macOS (Electron/Desktop) o con parametri dedicati, escludendo i normali browser e PWA su Mac
const isMacApp = typeof window !== "undefined" && !window.location.search.includes("win=true") && !window.location.search.includes("platform=win") && !isAndroidApp && (
  !!(window as any).isElectron ||
  /electron/i.test(window.navigator?.userAgent || "") ||
  window.location.search.includes("mac=true") ||
  window.location.search.includes("platform=mac") ||
  // Poiché l'app desktop macOS esegue un server Express locale su localhost:3000, 
  // mentre la PWA e la preview online girano su domini Cloud Run (*.run.app),
  // possiamo usare localhost/127.0.0.1 per rilevare in modo sincrono e sicuro l'app Mac.
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1"
);

// Rileva se l'applicazione sta girando all'interno del wrapper nativo per Windows (Electron/Desktop) o con parametri dedicati
const isWinApp = typeof window !== "undefined" && !isAndroidApp && (
  window.location.search.includes("win=true") ||
  window.location.search.includes("platform=win") ||
  (!!(window as any).isElectron && /win/i.test(window.navigator?.userAgent || ""))
);

// Rileva se l'utente è su un client macOS
const isMacClient = typeof window !== "undefined" && (
  /mac/i.test(window.navigator?.platform || "") || 
  /mac/i.test(window.navigator?.userAgent || "")
) && !window.location.search.includes("win=true") && !window.location.search.includes("platform=win");

const shortcutLabel = isMacClient ? "⌘K" : "Ctrl+K";

// Safe localStorage adapter to prevent DOMException / SecurityError crashes inside sandboxed iframe previews.
const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch (e) {
      console.warn(`[Safe Storage] getItem failed for key "${key}":`, e);
    }
    return (window as any).__fallback_memory_storage?.[key] || null;
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(key, value);
        return;
      }
    } catch (e) {
      console.warn(`[Safe Storage] setItem failed for key "${key}":`, e);
    }
    if (typeof window !== "undefined") {
      if (!(window as any).__fallback_memory_storage) {
        (window as any).__fallback_memory_storage = {};
      }
      (window as any).__fallback_memory_storage[key] = value;
    }
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(key);
        return;
      }
    } catch (e) {
      console.warn(`[Safe Storage] removeItem failed for key "${key}":`, e);
    }
    if (typeof window !== "undefined" && (window as any).__fallback_memory_storage) {
      delete (window as any).__fallback_memory_storage[key];
    }
  }
};

function getLocalDeletedSnapshotIds(): string[] {
  const stored = safeStorage.getItem("bacalov_deleted_snapshots");
  if (stored) {
    try {
      const list = JSON.parse(stored);
      if (Array.isArray(list)) return list;
    } catch (e) {}
  }
  return [];
}

function saveLocalDeletedSnapshotIds(list: string[]) {
  safeStorage.setItem("bacalov_deleted_snapshots", JSON.stringify(Array.from(new Set(list))));
}

function getLocalUndeletedSnapshotIds(): string[] {
  const stored = safeStorage.getItem("bacalov_undeleted_snapshots");
  if (stored) {
    try {
      const list = JSON.parse(stored);
      if (Array.isArray(list)) return list;
    } catch (e) {}
  }
  return [];
}

function saveLocalUndeletedSnapshotIds(list: string[]) {
  safeStorage.setItem("bacalov_undeleted_snapshots", JSON.stringify(Array.from(new Set(list))));
}

function saveSnapshotsHistoryToLocalStorage(snapshotsList: CrawlSnapshot[]) {
  const key = "bacalov_snapshots_history";
  
  // Scanned pages take huge amounts of data and break localStorage (many megabytes).
  // We preemptively remove `scannedPages` from all snapshots when storing locally.
  const baseOptimized = snapshotsList.map(snap => ({
    ...snap,
    job: snap.job ? {
      ...snap.job,
      scannedPages: undefined, // Fully strip scannedPages!
      pages: undefined
    } : undefined
  }));

  try {
    safeStorage.setItem(key, JSON.stringify(baseOptimized));
  } catch (err: any) {
    console.warn("Storage quota exceeded. Optimizing local history storage cache...", err);
    try {
      // Keep full data only for the 2 most recent snapshots, make older ones ultra-light (just metadata)
      const optimized = baseOptimized.map((snap, idx) => {
        if (idx < 2) {
          return snap; // keep recent full
        }
        return {
          ...snap,
          job: snap.job ? {
            ...snap.job,
            videos: [], // remove heavy array
            isPlaceholderLocalCache: true
          } : undefined
        };
      });
      safeStorage.setItem(key, JSON.stringify(optimized));
      console.log("Successfully saved optimized cache containing 2 recent full snapshots and meta history.");
    } catch (innerErr) {
      console.warn("Still exceeded quota. Stripping all deep job arrays for local cache fallback...", innerErr);
      try {
        const ultraLight = baseOptimized.map(snap => ({
          ...snap,
          job: snap.job ? {
            ...snap.job,
            videos: [], // fully strip videos to save megabytes
          } : undefined
        }));
        safeStorage.setItem(key, JSON.stringify(ultraLight));
        console.log("Successfully saved ultra-light local history.");
      } catch (finalErr) {
        console.error("Totally unable to save to localStorage. No-op to avoid crashing app execution.", finalErr);
      }
    }
  }
}

export default function App() {
  const [lang, setLang] = useState<"en" | "it">("it");

  const [zoomLevel, setZoomLevel] = useState<number>(() => {
    try {
      const savedVideo = safeStorage.getItem("bacalov_video_zoom");
      if (savedVideo) return parseFloat(savedVideo);
      const savedHyperlink = safeStorage.getItem("bacalov_hyperlink_zoom");
      if (savedHyperlink) return parseFloat(savedHyperlink);
      return 1.0;
    } catch {
      return 1.0;
    }
  });
  const videoZoom = zoomLevel;
  const hyperlinkZoom = zoomLevel;

  useEffect(() => {
    // Ensure any previously active dark class is cleared off the body
    document.body.classList.remove("dark");
    safeStorage.removeItem("app_theme_mode");
  }, []);

  const t = translations[lang];
  const [job, setJob] = useState<CrawlJobState | null>(null);
  const [activeTab, setActiveTab] = useState<"crawl" | "single">("crawl");
  const [scanCompletedInSession, setScanCompletedInSession] = useState(false);

  const effectiveJob = job;
  
  // Snapshots State
  const [snapshots, setSnapshots] = useState<CrawlSnapshot[]>([]);
  const [deletedSnapshotsBin, setDeletedSnapshotsBin] = useState<CrawlSnapshot[]>([]);
  const [lastImportedIds, setLastImportedIds] = useState<string[]>(() => {
    try {
      const saved = safeStorage.getItem("bacalov_last_imported_ids");
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error("Error reading last imported ids", e);
    }
    return [];
  });
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [pageListSearch, setPageListSearch] = useState("");
  
  const [temporaryBaseline, setTemporaryBaseline] = useState<CrawlSnapshot | null>(() => {
    try {
      const saved = safeStorage.getItem("bacalov_temp_baseline");
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error("Error reading temp baseline", e);
    }
    return null;
  });

  const sortedSnapshots = useMemo(() => {
    const list = [...snapshots];
    if (temporaryBaseline) {
      list.push(temporaryBaseline);
    }
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [snapshots, temporaryBaseline]);



  // Screen Wake Lock API State to prevent browser sleep/hibernation on active crawls
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockRef = useRef<any>(null);

  // States for clearing server cache Confirmation
  const [showClearServerModal, setShowClearServerModal] = useState(false);
  const [isClearingServer, setIsClearingServer] = useState(false);
  const [serverClearSuccess, setServerClearSuccess] = useState(false);

  // States for configuring custom Android scan server URL
  const [showAndroidServerModal, setShowAndroidServerModal] = useState(false);
  const [tempBackendUrl, setTempBackendUrl] = useState(() => {
    return safeStorage.getItem("backend_server_url") || "https://ais-pre-35yhqtcndfz4gwmnwyplvq-44880295932.europe-west1.run.app";
  });

  // Controlled video list state for on-the-fly interactive filtering from the deltas panel
  const [customBaselineId, setCustomBaselineId] = useState<string>("");
  const [videoListSearch, setVideoListSearch] = useState("");
  const [videoListFilter, setVideoListFilter] = useState<"all" | "online" | "offline" | "checking">("all");
  const [videoListIsOpen, setVideoListIsOpen] = useState(false);
  const [videoListTargetedIds, setVideoListTargetedIds] = useState<string[] | null>(null);
  const [videoListFilterLabel, setVideoListFilterLabel] = useState<string | null>(null);

  // Controlled page list state for programmatic expansion and filter switches
  const [pageListIsOpen, setPageListIsOpen] = useState(false);
  const [pageListStatusFilter, setPageListStatusFilter] = useState<"all" | "scanned" | "failed">("all");
  const [copied, setCopied] = useState(false);

  const loadedSnapshot = useMemo(() => {
    if (!sortedSnapshots || sortedSnapshots.length === 0) return null;
    if (!effectiveJob) return null;
    let activeOriginalJobId = effectiveJob.id;
    let restoredSnapId = "";
    if (effectiveJob.id?.startsWith("restored-")) {
      restoredSnapId = effectiveJob.id.replace("restored-", "");
    }
    return sortedSnapshots.find(s => s.id === restoredSnapId || (s.job && s.job.id === activeOriginalJobId)) || null;
  }, [sortedSnapshots, effectiveJob]);

  const baseline = useMemo(() => {
    if (!sortedSnapshots || sortedSnapshots.length === 0) return null;
    if (!effectiveJob) return null;

    if (customBaselineId) {
      const selected = sortedSnapshots.find(s => s.id === customBaselineId);
      if (selected) return selected;
    }

    let activeOriginalJobId = effectiveJob.id;
    let restoredSnapId = "";
    
    if (effectiveJob.id?.startsWith("restored-")) {
      restoredSnapId = effectiveJob.id.replace("restored-", "");
      const foundSnap = sortedSnapshots.find(s => s.id === restoredSnapId);
      if (foundSnap && foundSnap.job) {
        activeOriginalJobId = foundSnap.job.id;
      }
    }

    const candidates = sortedSnapshots.filter(s => {
      const isSameSnapshotId = restoredSnapId !== "" && s.id === restoredSnapId;
      const isSameJobSession = s.job && s.job.id && activeOriginalJobId && s.job.id === activeOriginalJobId;
      return !isSameSnapshotId && !isSameJobSession;
    });

    const jobTime = loadedSnapshot ? new Date(loadedSnapshot.timestamp).getTime() : (effectiveJob.startTime ? new Date(effectiveJob.startTime).getTime() : Date.now());
    const olderCandidates = candidates.filter(s => new Date(s.timestamp).getTime() < jobTime);

    if (olderCandidates.length === 0) return null;
    return olderCandidates[0];
  }, [sortedSnapshots, effectiveJob, customBaselineId, loadedSnapshot]);

  const currentDeltas = useMemo(() => {
    if (!effectiveJob || !baseline) return null;
    if (effectiveJob.status === "idle" && (!effectiveJob.scannedPages || effectiveJob.scannedPages.length === 0)) {
      return null;
    }

    const jobTime = loadedSnapshot ? new Date(loadedSnapshot.timestamp).getTime() : (effectiveJob.startTime ? new Date(effectiveJob.startTime).getTime() : Date.now());
    const baselineTime = new Date(baseline.timestamp).getTime();
    const isSwapped = baselineTime > jobTime;

    const olderJob = isSwapped ? effectiveJob : baseline.job;
    const newerJob = isSwapped ? baseline.job : effectiveJob;

    if (!olderJob || !newerJob) return null;

    const currentVideos = newerJob.videos || [];
    const baselineVideos = olderJob.videos || [];

    const currentMap = new Map<string, YouTubeVideo>();
    currentVideos.forEach(v => currentMap.set(v.id, v));

    const baselineMap = new Map<string, YouTubeVideo>();
    baselineVideos.forEach(v => baselineMap.set(v.id, v));

    const currentPages = newerJob.scannedPages || [];
    const currentPagesMap = new Map<string, any>();
    currentPages.forEach(p => currentPagesMap.set(p.url, p));

    const currentHasPages = currentPages.length > 0;
    const removed = baselineVideos.filter(v => {
      if (currentMap.has(v.id)) return false;
      if (!currentHasPages) return true;

      const foundOnPages = v.foundOnPages || [];
      const wasFullyFailedInCurrent = foundOnPages.length > 0 && foundOnPages.every(pageUrl => {
        const currentPage = currentPagesMap.get(pageUrl);
        return currentPage && currentPage.status === "failed";
      });

      return !wasFullyFailedInCurrent;
    });

    const added = currentVideos.filter(v => !baselineMap.has(v.id));

    const wentOffline = currentVideos.filter(v => {
      const isOfflineNow = v.status.online === false;
      const prev = baselineMap.get(v.id);
      const wasOnlinePrev = prev ? prev.status.online === true : false;
      return isOfflineNow && wasOnlinePrev;
    });

    const baselinePages = olderJob.scannedPages || [];
    const offlinePages = baselinePages.filter(p => {
      if (p.status === "failed") return false; // Only care if it was previously ok/scanned
      
      const currentMatched = currentPagesMap.get(p.url);
      if (!currentMatched) return true; // Completely disappeared from site tree
      if (currentMatched.status === "failed") return true; // Found but failed to load
      return false;
    });

    return { 
      added,
      removed, 
      wentOffline, 
      offlinePages,
      isSwapped,
      baselineName: baseline.name,
      baselineTimestamp: baseline.timestamp,
      loadedName: loadedSnapshot?.name || (lang === "it" ? "Scansione Corrente" : "Active Audit"),
      loadedTimestamp: loadedSnapshot?.timestamp || effectiveJob.startTime || new Date().toISOString()
    };
  }, [effectiveJob, baseline, loadedSnapshot, lang]);

  const mergedVideosForCatalog = useMemo(() => {
    if (!effectiveJob) return [];
    const activeVideos = effectiveJob.videos || [];
    // Se la scansione è ancora in corso, non uniamo i video del baseline non ancora visitati (ritenuti prematuramente "rimossi").
    // In questo modo i conteggi mostrano solo i dati effettivi scoperti fino a questo momento.
    if (effectiveJob.status === "running") {
      return activeVideos;
    }
    if (!currentDeltas || !currentDeltas.removed || currentDeltas.removed.length === 0) {
      return activeVideos;
    }

    const removedItemEntries = currentDeltas.removed.map((v: any) => ({
      ...v,
      isRemovedFromSites: true,
      status: {
        ...v.status,
        online: false,
        reason: "REMOVED_FROM_PAGE"
      }
    }));

    return [...activeVideos, ...removedItemEntries];
  }, [effectiveJob, currentDeltas]);

  const handleApplyVideoFilter = (ids: string[] | null, statusFilterName: "all" | "online" | "offline" | "checking", filterTitle: string) => {
    setVideoListFilter(statusFilterName);
    setVideoListSearch(""); // Clear manual search query for predictable matching
    setVideoListTargetedIds(ids);
    setVideoListFilterLabel(filterTitle);
    setVideoListIsOpen(true);

    // Smooth scroll down to the video catalog wrapper element
    setTimeout(() => {
      const el = document.getElementById("video-catalog-card");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 120);
  };

  const handleClearVideoFilter = () => {
    setVideoListTargetedIds(null);
    setVideoListFilter("all");
    setVideoListFilterLabel(null);
  };

  const handleApplyPageFilter = (statusFilterName: "all" | "scanned" | "failed") => {
    setPageListStatusFilter(statusFilterName);
    setPageListIsOpen(true);

    // Smooth scroll down to the scanned pages wrapper
    setTimeout(() => {
      const el = document.getElementById("internal-scanned-pages-wrapper");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 120);
  };

  const handleScannedPagesCardClick = () => {
    setPageListIsOpen(true);
    setTimeout(() => {
      const el = document.getElementById("internal-scanned-pages-wrapper");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 120);
  };

  const handleCopyReport = () => {
    if (!job || !currentDeltas) return;

    const addedList = currentDeltas.added || [];
    const removedList = currentDeltas.removed || [];
    const offlineList = currentDeltas.wentOffline || [];
    const pagesOfflineList = currentDeltas.offlinePages || [];

    const isIt = lang === "it";
    
    let text = "";
    if (isIt) {
      text += `=== REPORT CONFRONTO CAMBIAMENTI ===\n\n`;
      text += `Baseline di Confronto: ${currentDeltas.baselineName || "Predefinito/Automatico"} (${new Date(currentDeltas.baselineTimestamp).toLocaleString("it-IT")})\n`;
      text += `Scansione Attiva: ${(loadedSnapshot?.name) || "Risultato Corrente"} (${new Date(currentDeltas.loadedTimestamp).toLocaleString("it-IT")})\n\n`;
      
      text += `--- STATISTICHE CAMBIAMENTI ---\n`;
      text += `• Nuovi Video Rilevati: ${addedList.length}\n`;
      text += `• Video Rimossi: ${removedList.length}\n`;
      text += `• Video Andati Offline: ${offlineList.length}\n`;
      text += `• Pagine Mancanti/Scomparse: ${pagesOfflineList.length}\n\n`;

      if (addedList.length > 0) {
        text += `[+] NUOVI VIDEO RILEVATI:\n`;
        addedList.forEach((v: any) => {
          text += `  - [${v.id}] ${decodeHtmlEntities(v.snippet?.title || "Senza Titolo")}\n`;
          text += `    Trovato su Pagine: ${(v.foundOnPages || []).join(", ")}\n`;
        });
        text += `\n`;
      }

      if (offlineList.length > 0) {
        text += `[-] VIDEO ANDATI OFFLINE:\n`;
        offlineList.forEach((v: any) => {
          text += `  - [${v.id}] ${decodeHtmlEntities(v.snippet?.title || "Senza Titolo")}\n`;
          text += `    Trovato su Pagine: ${(v.foundOnPages || []).join(", ")}\n`;
        });
        text += `\n`;
      }

      if (pagesOfflineList.length > 0) {
        text += `[!] PAGINE MANCANTI O IRRAGGIUNGIBILI:\n`;
        pagesOfflineList.forEach((p: any) => {
          text += `  - ${p.url} (${decodeHtmlEntities(p.title) || "Senza Titolo"})\n`;
        });
        text += `\n`;
      }
    } else {
      text += `=== CHANGE CHECK COMPARISON REPORT ===\n\n`;
      text += `Comparison Baseline: ${currentDeltas.baselineName || "Default/Automatic"} (${new Date(currentDeltas.baselineTimestamp).toLocaleString()})\n`;
      text += `Active Audit: ${(loadedSnapshot?.name) || "Current Audit"} (${new Date(currentDeltas.loadedTimestamp).toLocaleString()})\n\n`;
      
      text += `--- CHANGE METRICS ---\n`;
      text += `• Newly Detected Videos: ${addedList.length}\n`;
      text += `• Removed Videos: ${removedList.length}\n`;
      text += `• Videos Went Offline: ${offlineList.length}\n`;
      text += `• Missing/Unreachable Pages: ${pagesOfflineList.length}\n\n`;

      if (addedList.length > 0) {
        text += `[+] NEWLY DETECTED VIDEOS:\n`;
        addedList.forEach((v: any) => {
          text += `  - [${v.id}] ${decodeHtmlEntities(v.snippet?.title || "Untitled")}\n`;
          text += `    Found on Pages: ${(v.foundOnPages || []).join(", ")}\n`;
        });
        text += `\n`;
      }

      if (offlineList.length > 0) {
        text += `[-] VIDEOS WENT OFFLINE:\n`;
        offlineList.forEach((v: any) => {
          text += `  - [${v.id}] ${decodeHtmlEntities(v.snippet?.title || "Untitled")}\n`;
          text += `    Found on Pages: ${(v.foundOnPages || []).join(", ")}\n`;
        });
        text += `\n`;
      }

      if (pagesOfflineList.length > 0) {
        text += `[!] MISSING OR UNREACHABLE PAGES:\n`;
        pagesOfflineList.forEach((p: any) => {
          text += `  - ${p.url} (${decodeHtmlEntities(p.title) || "Untitled"})\n`;
        });
        text += `\n`;
      }
    }

    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(err => {
      console.error("Failed to copy comparison report to clipboard", err);
    });
  };

  const handleUploadTemporaryBaseline = (snapshot: CrawlSnapshot) => {
    setTemporaryBaseline(snapshot);
    try {
      safeStorage.setItem("bacalov_temp_baseline", JSON.stringify(snapshot));
    } catch (e) {
      console.error("Failed to save temp baseline to localStorage", e);
    }
    setCustomBaselineId(snapshot.id);
  };

  const handleClearTemporaryBaseline = () => {
    setTemporaryBaseline(null);
    try {
      safeStorage.removeItem("bacalov_temp_baseline");
    } catch (e) {
      console.error("Failed to remove temp baseline from localStorage", e);
    }
  };

  // References to keep polling loop free of closure staleness
  const jobRef = useRef<CrawlJobState | null>(null);
  const hasAutoLoadedLatest = useRef(false);

  useEffect(() => {
    jobRef.current = job;
  }, [job]);

  // Single quick checking inputs
  const [singleUrl, setSingleUrl] = useState("");
  const [singleLoading, setSingleLoading] = useState(false);
  const [singleResult, setSingleResult] = useState<SingleCheckResult | null>(null);

  // App mode: video integrity or hyperlink verification, using hash and localStorage to resist sudden Page Reloads (such as within sandbox or manual browser refreshing)
  const [appMode, setAppMode] = useState<"video" | "hyperlink">(() => {
    try {
      if (typeof window !== "undefined") {
        const hash = window.location.hash;
        if (hash === "#hyperlink" || hash === "#/hyperlink") return "hyperlink";
        if (hash === "#video" || hash === "#/video") return "video";
        
        const saved = safeStorage.getItem("bacalov_app_mode");
        if (saved === "hyperlink" || saved === "video") return saved;
      }
    } catch (e) {
      console.warn("Could not read app mode from URL hash or localStorage:", e);
    }
    return "video";
  });
  const [hyperlinkJob, setHyperlinkJob] = useState<any | null>(null);
  const effectiveHyperlinkJob = hyperlinkJob;
  const hyperlinkJobRef = useRef<any | null>(null);
  const hyperlinkPollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const consecutivePollErrorsRef = useRef<number>(0);

  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [countdownSeconds, setCountdownSeconds] = useState(15);
  const offlineSinceRef = useRef<number | null>(null);

  const [isDualScanEnabled, setIsDualScanEnabled] = useState(false);
  const isDualScanEnabledRef = useRef(false);
  const [showDualScanCompletedPopup, setShowDualScanCompletedPopup] = useState(false);
  useEffect(() => {
    isDualScanEnabledRef.current = isDualScanEnabled;
  }, [isDualScanEnabled]);

  useEffect(() => {
    hyperlinkJobRef.current = hyperlinkJob;
  }, [hyperlinkJob]);

  useEffect(() => {
    offlineSinceRef.current = offlineSince;
  }, [offlineSince]);

  // Sync back to localStorage and address bar hash router on appMode updates
  useEffect(() => {
    try {
      safeStorage.setItem("bacalov_app_mode", appMode);
      window.location.hash = appMode;
    } catch (e) {
      console.warn("Failed to synchronize active appMode with browser state:", e);
    }
  }, [appMode]);

  // Listen to address bar hashchange events for browser forward/backward navigation cohesion
  useEffect(() => {
    const handleHashChange = () => {
      try {
        const hash = window.location.hash;
        if (hash === "#hyperlink" || hash === "#/hyperlink") {
          setAppMode("hyperlink");
        } else if (hash === "#video" || hash === "#/video") {
          setAppMode("video");
        }
      } catch (e) {}
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  // Fetch current hyperlinks status
  const fetchHyperlinkStatus = async () => {
    try {
      if (typeof window !== "undefined" && window.navigator && window.navigator.onLine === false) {
        return;
      }
      const data = await apiClient.hyperlinks.getStatus();
      
      // Track transition from running to ended when dual scan is active
      const prevHyperlinkJob = hyperlinkJobRef.current;
      if (prevHyperlinkJob?.status === "running" && (data.status === "completed" || data.status === "failed" || data.status === "idle")) {
        if (isDualScanEnabledRef.current) {
          setIsDualScanEnabled(false);
          setShowDualScanCompletedPopup(true);
        }
      }

      setHyperlinkJob(data);
      consecutivePollErrorsRef.current = 0;
      
      if (offlineSinceRef.current !== null) {
        setOfflineSince(null);
      }
    } catch (err) {
      console.warn("Could not query hyperlinks status:", err);
      if (typeof window !== "undefined" && window.navigator && window.navigator.onLine !== false) {
        if (hyperlinkJobRef.current?.status === "running") {
          consecutivePollErrorsRef.current += 1;
          if (consecutivePollErrorsRef.current >= 18) {
            setHyperlinkJob({
              ...(hyperlinkJobRef.current || {}),
              status: "failed",
              error: "NETWORK_ERROR",
              endTime: new Date().toISOString()
            });
            consecutivePollErrorsRef.current = 0;
          }
        }
      }
    }
  };

  const handleStartHyperlinksCrawl = async (url: string = "https://luisbacalov.com", isPhaseTwoStart = false) => {
    if (isDualScanEnabled && !isPhaseTwoStart) {
      setAppMode("video");
      handleStartCrawl(url, 1800);
      return;
    }
    try {
      const startedJob = await apiClient.hyperlinks.start({ url });
      setHyperlinkJob(startedJob);
    } catch (err) {
      console.error("Start hyperlinks crawl failure:", err);
    }
  };

  const handleStopHyperlinksCrawl = async () => {
    setIsDualScanEnabled(false);
    try {
      const stoppedJob = await apiClient.hyperlinks.stop();
      setHyperlinkJob(stoppedJob);
    } catch (err) {
      console.error("Stop hyperlinks crawl failure:", err);
    }
  };

  const handleClearHyperlinksCrawl = async () => {
    try {
      const clearedState = await apiClient.hyperlinks.clear();
      setHyperlinkJob(clearedState || { status: "idle", links: [], scannedPages: [] });
    } catch (err) {
      console.error("Clear hyperlinks history failure:", err);
      setHyperlinkJob({ status: "idle", links: [], scannedPages: [] });
    }
  };

  const handleRetryFailedHyperlinks = async () => {
    try {
      const restartedJob = await apiClient.hyperlinks.retry();
      setHyperlinkJob(restartedJob);
    } catch (err) {
      console.error("Retry failed hyperlinks failure:", err);
    }
  };

  // Poll timer tracker
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Poll loop for hyperlinks
  useEffect(() => {
    fetchHyperlinkStatus();

    if (hyperlinkJob?.status === "running") {
      hyperlinkPollIntervalRef.current = setInterval(() => {
        fetchHyperlinkStatus();
      }, 1500);
    }

    return () => {
      if (hyperlinkPollIntervalRef.current) {
        clearInterval(hyperlinkPollIntervalRef.current);
      }
    };
  }, [hyperlinkJob?.status]);

  // Fetch Snapshots from local server (always local-first on Mac)
  const fetchSnapshots = async () => {
    let loadedFromLocalApi = false;
    try {
      const data = await apiClient.snapshots.list();
      if (Array.isArray(data)) {
        setSnapshots(data);
        saveSnapshotsHistoryToLocalStorage(data);
        loadedFromLocalApi = true;

        if (!hasAutoLoadedLatest.current && data && data.length > 0) {
          const currentJob = jobRef.current;
          if (!currentJob || !currentJob.videos || currentJob.videos.length === 0) {
            const sortedList = [...data].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
            const latestSnap = sortedList[0];
            if (latestSnap) {
              console.log("Auto-loading latest local snapshot:", latestSnap.name);
              hasAutoLoadedLatest.current = true;
              try {
                const resData = await apiClient.snapshots.load(latestSnap.id);
                if (resData && resData.job) {
                  setJob(resData.job);
                } else {
                  setJob({
                    ...latestSnap.job,
                    id: "restored-" + latestSnap.id
                  });
                }
              } catch (e) {
                console.warn("Auto loading snapshot failed:", e);
                setJob({
                  ...latestSnap.job,
                  id: "restored-" + latestSnap.id
                });
              }
            }
          } else {
            hasAutoLoadedLatest.current = true;
          }
        }
      }
    } catch (err) {
      console.warn("Failed to fetch local snapshots from server API:", err);
    }

    if (!loadedFromLocalApi) {
      const stored = safeStorage.getItem("bacalov_snapshots_history");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          setSnapshots(parsed);
          
          if (!hasAutoLoadedLatest.current && parsed.length > 0) {
            const currentJob = jobRef.current;
            if (!currentJob || !currentJob.videos || currentJob.videos.length === 0) {
              const sortedList = [...parsed].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
              const latestSnap = sortedList[0];
              if (latestSnap) {
                console.log("Offline mode: Auto-loading latest local snapshot from LocalStorage:", latestSnap.name);
                hasAutoLoadedLatest.current = true;
                setJob({
                  ...latestSnap.job,
                  id: "restored-" + latestSnap.id
                });
              }
            } else {
              hasAutoLoadedLatest.current = true;
            }
          }
        } catch (e) {
          console.error("Failed to parse local snapshots fallback:", e);
        }
      }
    }
  };

  // Fetch Trash Snapshots from local server or fall back to localStorage
  const fetchTrashSnapshots = async () => {
    let loadedFromLocalApi = false;
    try {
      const data = await apiClient.snapshots.getTrash();
      if (Array.isArray(data)) {
        setDeletedSnapshotsBin(data);
        safeStorage.setItem("bacalov_trash_snapshots", JSON.stringify(data));
        loadedFromLocalApi = true;
      }
    } catch (err) {
      console.warn("Failed to fetch trash snapshots from server:", err);
    }

    if (!loadedFromLocalApi) {
      try {
        const saved = safeStorage.getItem("bacalov_trash_snapshots");
        if (saved) {
          setDeletedSnapshotsBin(JSON.parse(saved));
        }
      } catch (e) {
        console.error("Failed to parse local trash snapshots fallback:", e);
      }
    }
  };

  // Fetch current crawl job status of Express Server
  const fetchCrawlStatus = async (initially = false) => {
    if (typeof window !== "undefined" && !window.navigator.onLine) {
      return;
    }
    try {
      const data = await apiClient.crawler.getStatus();
      if (data) {
        const prevJob = jobRef.current;
        if (prevJob?.status === "running" && data.status === "completed") {
          setScanCompletedInSession(true);

          if (isDualScanEnabledRef.current) {
            setTimeout(() => {
              handleStartHyperlinksCrawl(undefined, true);
            }, 1000);
          }
          const now = new Date();
          const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

          const stored = safeStorage.getItem("bacalov_snapshots_history");
          let localList = stored ? JSON.parse(stored) : [];

          const localIndex = localList.findIndex((s: any) => s.job?.id === data.id);
          const isUpdate = localIndex !== -1;
          const formattedTitle = isUpdate
            ? `Scan (Retry) ${monthNames[now.getMonth()]} ${now.getDate()}, ${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`
            : `Scan ${monthNames[now.getMonth()]} ${now.getDate()}, ${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;

          const onlineCount = data.videos?.filter((v: any) => v.status?.online === true).length || 0;
          const offlineCount = data.videos?.filter((v: any) => v.status?.online === false).length || 0;

          const localAutoSnapshot = {
            id: isUpdate ? localList[localIndex].id : "snap-auto-" + Math.random().toString(36).substring(2, 11),
            name: formattedTitle,
            timestamp: now.toISOString(),
            pageLimit: data.pageLimit || 0,
            pagesScanned: data.scannedPages?.length || 0,
            totalVideos: data.videos?.length || 0,
            onlineCount,
            offlineCount,
            job: JSON.parse(JSON.stringify(data))
          };

          if (isUpdate) {
            localList[localIndex] = localAutoSnapshot;
          } else {
            localList = [localAutoSnapshot, ...localList];
          }
          saveSnapshotsHistoryToLocalStorage(localList);
          setSnapshots(localList);

          setTimeout(() => {
            fetchSnapshots();
          }, 600);
        }
        
        const isClientRestored = jobRef.current?.id?.startsWith("restored-");
        const isServerEmpty = data.status === "idle" && (!data.scannedPages || data.scannedPages.length === 0) && (!data.videos || data.videos.length === 0);
        
        if (!(isClientRestored && isServerEmpty)) {
          setJob(data);
        }

        if (offlineSinceRef.current !== null) {
          setOfflineSince(null);
        }
      }
    } catch (err) {
      console.warn("Could not query crawler status (server may be offline/restarting):", err);
    }
  };

  // Add global event listener to handle macOS/Browser connection losses with a 15-second grace period
  useEffect(() => {
    const handleOfflineEvent = () => {
      const isJobRunning = jobRef.current?.status === "running";
      const isHyperlinkJobRunning = hyperlinkJobRef.current?.status === "running";
      
      if ((isJobRunning || isHyperlinkJobRunning) && offlineSinceRef.current === null) {
        setOfflineSince(Date.now());
      }
    };

    const handleOnlineEvent = () => {
      setOfflineSince(null);
      consecutivePollErrorsRef.current = 0;
      fetchCrawlStatus(true);
      fetchHyperlinkStatus();
    };

    window.addEventListener("offline", handleOfflineEvent);
    window.addEventListener("online", handleOnlineEvent);

    return () => {
      window.removeEventListener("offline", handleOfflineEvent);
      window.removeEventListener("online", handleOnlineEvent);
    };
  }, []);

  // Grace period countdown ticker
  useEffect(() => {
    if (offlineSince === null) {
      setCountdownSeconds(15);
      return;
    }

    const timer = setInterval(() => {
      const elapsed = Date.now() - offlineSince;
      const remaining = Math.max(0, 15 - Math.floor(elapsed / 1000));
      setCountdownSeconds(remaining);

      if (elapsed >= 15000) {
        if (jobRef.current && jobRef.current.status === "running") {
          setJob({
            ...jobRef.current,
            status: "failed" as any,
            error: "Connection lost",
            pagesScanned: 0,
            videos: [],
            scannedPages: []
          });
        }
        if (hyperlinkJobRef.current && hyperlinkJobRef.current.status === "running") {
          setHyperlinkJob({
            ...hyperlinkJobRef.current,
            status: "failed",
            error: "NETWORK_ERROR",
            endTime: new Date().toISOString()
          });
        }
        setOfflineSince(null);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [offlineSince]);

  // Fetch initial snapshots on mount
  useEffect(() => {
    fetchSnapshots();
    fetchTrashSnapshots();
  }, []);

  // Pre-fetch fresh data synchronously from the server whenever active section (appMode) changes
  useEffect(() => {
    if (appMode === "video") {
      fetchCrawlStatus(true);
      fetchSnapshots();
    } else {
      fetchHyperlinkStatus();
    }
  }, [appMode]);

  // Google Drive connection is persistent: we display the "Reconnect" button if they logged in previously.
  // We cannot trigger signInWithPopup automatically on mount because modern browser popup-blockers
  // strictly require a direct user-initiated click event, which threw the 'auth/popup-blocked' error.

  // Global shortcut to trigger the Command Palette (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handleCommandLineShortcut = (e: KeyboardEvent) => {
      if (appMode !== "hyperlink" && (e.metaKey || e.ctrlKey) && e.key?.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      }
    };
    window.addEventListener("keydown", handleCommandLineShortcut);
    return () => window.removeEventListener("keydown", handleCommandLineShortcut);
  }, [appMode]);

  // Listen for Enter / Return key to close the dual scan completed popup
  useEffect(() => {
    if (!showDualScanCompletedPopup) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        setShowDualScanCompletedPopup(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [showDualScanCompletedPopup]);

  // Intercept standard CMD-+ and CMD-- for synchronized view zooming without adding any UI elements
  useEffect(() => {
    const handleZoomShortcut = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) return;

      const key = e.key;
      const isPlus = key === "=" || key === "+";
      const isMinus = key === "-";
      const isZero = key === "0";

      if (isPlus || isMinus || isZero) {
        e.preventDefault();
        e.stopPropagation();

        setZoomLevel(prev => {
          let next = prev;
          if (isPlus) next = Math.min(2.0, prev + 0.1);
          else if (isMinus) next = Math.max(0.65, prev - 0.1);
          else if (isZero) next = 1.0;
          
          next = Math.round(next * 100) / 100;
          try {
            safeStorage.setItem("bacalov_video_zoom", String(next));
            safeStorage.setItem("bacalov_hyperlink_zoom", String(next));
          } catch (err) {
            console.warn("Storage write failed:", err);
          }
          return next;
        });
      }
    };

    window.addEventListener("keydown", handleZoomShortcut, { capture: true });
    return () => window.removeEventListener("keydown", handleZoomShortcut, { capture: true });
  }, []);

  const handleSearchVideoFromPalette = (videoId: string) => {
    setVideoListIsOpen(true);
    setVideoListSearch(videoId);
    setTimeout(() => {
      const el = document.getElementById("video-list-anchor");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 180);
  };

  const handleSearchPageFromPalette = (pageUrl: string) => {
    setPageListIsOpen(true);
    setPageListSearch(pageUrl);
    setTimeout(() => {
      const el = document.getElementById("page-list-anchor");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 180);
  };

  const handleForceReload = async () => {
    const isNestedPreviewIframe = typeof window !== "undefined" && window.self !== window.top;

    if (isNestedPreviewIframe) {
      console.log("Running inside AI Studio preview iframe: reloading directly to avoid purging platform's proxy service worker.");
      try {
        window.location.reload();
      } catch (reloadErr) {
        console.warn("window.location.reload() was blocked by sandbox, using path fallback with preserved hash:", reloadErr);
        try {
          window.location.href = window.location.pathname + window.location.search + window.location.hash;
        } catch (hrefErr) {
          console.error("Navigation completely blocked inside this sandboxed container iframe:", hrefErr);
        }
      }
      return;
    }

    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        for (const key of keys) {
          try {
            await caches.delete(key);
          } catch (innerErr) {
            console.warn("Could not delete cache:", key, innerErr);
          }
        }
      }
    } catch (e) {
      console.warn("Blocked or errored cleaning caches in sandboxed iframe:", e);
    }

    // No in-memory state clearing is performed here to avoid black screens and state corruptions if the browser sandbox blocks the subsequent reload calls.

    try {
      window.location.reload();
    } catch (reloadErr) {
      console.warn("window.location.reload() was blocked by sandbox, using path fallback:", reloadErr);
      try {
        window.location.href = window.location.pathname + window.location.search + window.location.hash;
      } catch (hrefErr) {
        console.error("Navigation completely blocked inside this sandboxed container iframe:", hrefErr);
      }
    }
  };

  const handleClearServerCache = async () => {
    setIsClearingServer(true);
    setServerClearSuccess(false);
    try {
      await apiClient.snapshots.clearServerCache();
      
      // Svuota tutti i dati in RAM della PWA
      setSnapshots([]);
      setDeletedSnapshotsBin([]);
      setJob(null);
      setTemporaryBaseline(null);
      
      // Svuota persistenza locale del browser
      safeStorage.removeItem("bacalov_snapshots_history");
      safeStorage.removeItem("bacalov_temp_baseline");
      safeStorage.removeItem("bacalov_deleted_snapshots");
      safeStorage.removeItem("bacalov_undeleted_snapshots");
      safeStorage.removeItem("bacalov-hyperlinks-verified-online");

      setServerClearSuccess(true);
    } catch (err: any) {
      console.error("Non è stato possibile cancellare la memoria del server:", err);
    } finally {
      setIsClearingServer(false);
    }
  };

  // Start back crawling polling loop if job is running
  useEffect(() => {
    fetchCrawlStatus(true);
    
    // Auto-poll if job is running
    if (job?.status === "running") {
      pollIntervalRef.current = setInterval(() => {
        fetchCrawlStatus();
      }, 1500);
    }

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [job?.status]);

  // Screen Wake Lock API logic to keep PWA active and prevent sleep during a crawl campaign
  useEffect(() => {
    let activeLock: any = null;
    let isMounted = true;

    const requestWakeLock = async () => {
      if (!("wakeLock" in navigator)) {
        console.log("Screen Wake Lock API is not supported on this browser platform.");
        return;
      }
      if (job?.status !== "running") {
        return;
      }
      try {
        if (wakeLockRef.current) {
          return;
        }
        activeLock = await (navigator as any).wakeLock.request("screen");
        if (isMounted) {
          wakeLockRef.current = activeLock;
          setWakeLockActive(true);
          console.log("🛡️ Screen Wake Lock acquired successfully to keep app active.");

          activeLock.addEventListener("release", () => {
            console.log("🛡️ Screen Wake Lock released.");
            if (isMounted) {
              setWakeLockActive(false);
              wakeLockRef.current = null;
            }
          });
        } else {
          await activeLock.release();
        }
      } catch (err) {
        console.warn("🛡️ Screen Wake Lock request failed/blocked (e.g., low battery, background tab):", err);
      }
    };

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch (e) {
          console.error("🛡️ Error releasing wake lock:", e);
        }
        wakeLockRef.current = null;
        setWakeLockActive(false);
      }
    };

    if (job?.status === "running") {
      requestWakeLock();

      const handleVisibilityChange = () => {
        if (document.visibilityState === "visible" && job?.status === "running") {
          requestWakeLock();
        }
      };

      document.addEventListener("visibilitychange", handleVisibilityChange);
      return () => {
        isMounted = false;
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        releaseWakeLock();
      };
    } else {
      releaseWakeLock();
      return () => {
        isMounted = false;
      };
    }
  }, [job?.status]);

  const handleSaveSnapshot = async (name: string) => {
    // Determine the source job state
    const sourceJob = jobRef.current;
    if (!sourceJob) {
      throw new Error("No scanned session found to save.");
    }

    const onlineCount = sourceJob.videos.filter((v: any) => v.status?.online === true).length;
    const offlineCount = sourceJob.videos.filter((v: any) => v.status?.online === false).length;

    const newSnapshot = {
      id: "snap-" + Math.random().toString(36).substring(2, 11),
      name: name || `Scan on ${new Date().toLocaleDateString()}`,
      timestamp: new Date().toISOString(),
      pageLimit: sourceJob.pageLimit || 0,
      pagesScanned: sourceJob.scannedPages?.length || 0,
      totalVideos: sourceJob.videos?.length || 0,
      onlineCount,
      offlineCount,
      job: sourceJob
    };

    // Specular save inside localStorage
    const stored = safeStorage.getItem("bacalov_snapshots_history");
    let localList = stored ? JSON.parse(stored) : [];
    localList = [newSnapshot, ...localList];
    saveSnapshotsHistoryToLocalStorage(localList);
    setSnapshots(localList);

    try {
      await apiClient.snapshots.save({
        name,
        jobPayload: sourceJob,
        id: newSnapshot.id,
        timestamp: newSnapshot.timestamp
      });
    } catch (err) {
      console.warn("Server API error, snapshot remains saved in browser localStorage successfully:", err);
    }
  };

  const handleLoadSnapshot = async (id: string) => {
    const found = snapshots.find((s) => s.id === id);
    if (!found) {
      throw new Error("Snapshot not found.");
    }

    setScanCompletedInSession(false);

    try {
      const data = await apiClient.snapshots.load(id);
      if (data && data.job) {
        setJob(data.job);
      } else {
        setJob({
          ...found.job,
          id: "restored-" + found.id
        });
      }
    } catch (err) {
      console.warn("Offline or API communication error. Restored local snapshot successfully, bypassing server:", err);
      setJob({
        ...found.job,
        id: "restored-" + found.id
      });
    }
  };

  const handleDeleteAllSnapshots = async () => {
    if (snapshots.length === 0) return;

    const nextTrashBin = [...snapshots, ...deletedSnapshotsBin];
    setDeletedSnapshotsBin(nextTrashBin);
    safeStorage.setItem("bacalov_trash_snapshots", JSON.stringify(nextTrashBin));

    try {
      await Promise.all(
        snapshots.map((snap) =>
          apiClient.snapshots.moveToTrash(snap).catch((e) => console.warn("Failed trash persistence for: ", snap.id, e))
        )
      );
    } catch (e) {
      console.warn("Failed to complete persistent server trash migrations:", e);
    }

    const allIds = snapshots.map((s) => s.id);

    const currentDeleted = getLocalDeletedSnapshotIds();
    const mergedDeleted = Array.from(new Set([...currentDeleted, ...allIds]));
    saveLocalDeletedSnapshotIds(mergedDeleted);

    const currentUndeleted = getLocalUndeletedSnapshotIds();
    saveLocalUndeletedSnapshotIds(currentUndeleted.filter((x) => !allIds.includes(x)));

    saveSnapshotsHistoryToLocalStorage([]);
    setSnapshots([]);

    try {
      await apiClient.snapshots.recordDeleted(allIds);
    } catch (err) {
      console.warn("Offline mode or API communication failure. Deleted all from local store.", err);
    }
  };

  const handleDeleteSnapshot = async (id: string) => {
    const foundSnapshot = snapshots.find((s) => s.id === id);
    if (foundSnapshot) {
      const nextTrashBin = [foundSnapshot, ...deletedSnapshotsBin];
      setDeletedSnapshotsBin(nextTrashBin);
      safeStorage.setItem("bacalov_trash_snapshots", JSON.stringify(nextTrashBin));

      try {
        await apiClient.snapshots.moveToTrash(foundSnapshot);
      } catch (e) {
        console.warn("Failed to add deleted snapshot to persistent server trash:", e);
      }
    }

    const currentDeleted = getLocalDeletedSnapshotIds();
    currentDeleted.push(id);
    saveLocalDeletedSnapshotIds(currentDeleted);

    const currentUndeleted = getLocalUndeletedSnapshotIds();
    saveLocalUndeletedSnapshotIds(currentUndeleted.filter(x => x !== id));

    const stored = safeStorage.getItem("bacalov_snapshots_history");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        const filtered = parsed.filter((s: any) => s.id !== id);
        saveSnapshotsHistoryToLocalStorage(filtered);
        setSnapshots(filtered);
      } catch (e) {
        console.error(e);
      }
    }

    try {
      await apiClient.snapshots.recordDeleted([id]).catch(() => {});
      await apiClient.snapshots.delete(id);
    } catch (err) {
      console.warn("Offline mode or API communication failure. Deleted from browser localStorage. Server out-of-sync.", err);
    }
  };

  const handleRestoreSnapshot = async (snapshot: CrawlSnapshot) => {
    const id = snapshot.id;

    const currentDeleted = getLocalDeletedSnapshotIds();
    const filteredDeleted = currentDeleted.filter(x => x !== id);
    saveLocalDeletedSnapshotIds(filteredDeleted);

    const currentUndeleted = getLocalUndeletedSnapshotIds();
    saveLocalUndeletedSnapshotIds([...currentUndeleted, id]);

    const nextTrashBin = deletedSnapshotsBin.filter(s => s.id !== id);
    setDeletedSnapshotsBin(nextTrashBin);
    safeStorage.setItem("bacalov_trash_snapshots", JSON.stringify(nextTrashBin));

    try {
      await apiClient.snapshots.restoreFromTrash(id);
    } catch (e) {
      console.warn("Failed to remove from server trash on restore:", e);
    }

    const stored = safeStorage.getItem("bacalov_snapshots_history");
    let localList: CrawlSnapshot[] = [];
    if (stored) {
      try {
        localList = JSON.parse(stored);
      } catch (e) {
        console.error(e);
      }
    }
    if (!localList.some(s => s.id === id)) {
      localList = [snapshot, ...localList].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      saveSnapshotsHistoryToLocalStorage(localList);
      setSnapshots(localList);
    }

    try {
      await apiClient.snapshots.purgeDeleted(id).catch(() => {});
      await apiClient.snapshots.import(snapshot);
    } catch (err) {
      console.warn("Undelete sync on server failed, running in local-only:", err);
    }
  };

  const handleEmptyTrash = async () => {
    try {
      await apiClient.snapshots.emptyTrash();
    } catch (e) {
      console.warn("Failed to empty server trash snapshots database", e);
    }

    setDeletedSnapshotsBin([]);
    safeStorage.removeItem("bacalov_trash_snapshots");
  };

  const handleImportSnapshot = async (snapshotOrArray: any) => {
    const isArray = Array.isArray(snapshotOrArray);
    const snapshotsToAdd = isArray ? snapshotOrArray : [snapshotOrArray];

    const stored = safeStorage.getItem("bacalov_snapshots_history");
    let localList = stored ? JSON.parse(stored) : [];

    const existingIds = new Set(localList.map((s: any) => s.id));
    const existingTimestamps = new Set(localList.map((s: any) => s.timestamp));

    const seenIdsInBatch = new Set<string>();
    const seenTimestampsInBatch = new Set<string>();
    
    const uniqueNew: any[] = [];
    for (const s of snapshotsToAdd) {
      if (!s) continue;
      const id = s.id;
      const ts = s.timestamp;
      
      const isDuplicate = 
        existingIds.has(id) || 
        (ts && existingTimestamps.has(ts)) ||
        seenIdsInBatch.has(id) ||
        (ts && seenTimestampsInBatch.has(ts));
        
      if (!isDuplicate) {
        uniqueNew.push(s);
        seenIdsInBatch.add(id);
        if (ts) seenTimestampsInBatch.add(ts);
      }
    }

    if (uniqueNew.length === 0) {
      return;
    }

    localList = [...uniqueNew, ...localList];
    saveSnapshotsHistoryToLocalStorage(localList);
    setSnapshots(localList);

    const newIds = uniqueNew.map(s => s.id);
    setLastImportedIds(newIds);
    safeStorage.setItem("bacalov_last_imported_ids", JSON.stringify(newIds));

    try {
      await Promise.all(
        uniqueNew.map(async (snap) => {
          await apiClient.snapshots.import(snap);
        })
      );
    } catch (err) {
      console.warn("Server unavailable. Snapshot(s) imported offline in browser localStorage successfully.", err);
    }
  };

  const handleUndoLastImport = async () => {
    if (lastImportedIds.length === 0) return;

    const toRemove = new Set(lastImportedIds);
    const stored = safeStorage.getItem("bacalov_snapshots_history");
    const localList = stored ? JSON.parse(stored) : [];

    const filteredLocal = localList.filter((s: any) => !toRemove.has(s.id));
    
    saveSnapshotsHistoryToLocalStorage(filteredLocal);
    setSnapshots(filteredLocal);
    setLastImportedIds([]);
    safeStorage.removeItem("bacalov_last_imported_ids");

    try {
      await apiClient.snapshots.overwrite(filteredLocal);
    } catch (err) {
      console.warn("Server sync on Undo Last Import failed:", err);
    }
  };

  const handleConfirmLastImport = () => {
    setLastImportedIds([]);
    safeStorage.removeItem("bacalov_last_imported_ids");
  };

  // Handle Crawler Starting Campaign
  const handleStartCrawl = async (url: string, pageLimit: number) => {
    setScanCompletedInSession(false);
    try {
      const startedJob = await apiClient.crawler.start({ url, pageLimit });
      setJob(startedJob);
    } catch (err) {
      console.error("Start crawl transaction failed:", err);
    }
  };

  // Handle Crawler Stopping Campaign
  const handleStopCrawl = async () => {
    setScanCompletedInSession(false);
    setIsDualScanEnabled(false);
    try {
      const stoppedJob = await apiClient.crawler.stop();
      setJob(stoppedJob);
    } catch (err) {
      console.error("Stop crawler transaction failed:", err);
    }
  };

  // Handle Crawler Retry Campaign for Failed Pages
  const handleRetryFailedPages = async () => {
    const currentJob = jobRef.current;
    if (!currentJob) return;

    setScanCompletedInSession(false);
    setJob((prev) => prev ? { ...prev, status: "running" } : null);

    try {
      const updatedJob = await apiClient.crawler.retry({ job: currentJob });
      setJob(updatedJob);
    } catch (err: any) {
      console.error("Retry failed pages error:", err?.message || err);
      setJob((prev) => prev ? { ...prev, status: "completed" } : null);
    }
  };

  // Handle Crawler Clearing Campaign
  const handleClearCrawl = async () => {
    setScanCompletedInSession(false);
    try {
      const clearedState = await apiClient.crawler.clear();
      setJob(clearedState || { status: "idle", videos: [], scannedPages: [] });
    } catch (err) {
      console.error("Clear crawler history failed:", err);
      setJob({ status: "idle", videos: [], scannedPages: [] });
    }
  };

  // Synchronous Quick check URL
  const handleQuickCheckSingle = async (e: FormEvent) => {
    e.preventDefault();
    if (!singleUrl.trim()) return;
    
    setSingleLoading(true);
    setSingleResult(null);

    try {
      const data = await apiClient.crawler.checkSingle(singleUrl);
      setSingleResult(data);
    } catch (err: any) {
      setSingleResult({
        url: singleUrl,
        videos: [],
        success: false,
        error: err.message || "Network request failed"
      });
    } finally {
      setSingleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fbfcfa] flex flex-col antialiased">
      {/* Top Navigation Editorial Bar */}
      <header className="bg-white border-b border-gray-150 py-2 sm:py-2.5">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3.5">
            <div className="flex items-center shrink-0 translate-y-[5px]">
              <FatherScoreIcon className="h-8 sm:h-10 w-auto text-gray-800" />
            </div>
            <div className="space-y-0.5">
              <h1 className="text-lg sm:text-xl font-sans font-bold text-gray-900 tracking-tight leading-tight" id="app-title">
                {appMode === "hyperlink"
                  ? (lang === "it" ? "Monitor hyperlinks luisbacalov.com" : "Monitor hyperlinks luisbacalov.com")
                  : (lang === "it" ? "Monitor Video luisbacalov.com" : "Video Monitor luisbacalov.com")}
              </h1>
            </div>
          </div>

          {/* Mode Switchers & Language Toggle */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            {/* Language Toggle and switchers row */}
            <div className="flex items-center justify-between sm:justify-start gap-1.5 w-full sm:w-auto">
              {/* Language Selector Pill */}
              <div className="flex space-x-0.5 border border-gray-200 p-0.5 bg-gray-100/60 rounded-md select-none shadow-2xs" id="language-switcher-pill">
                <button
                  type="button"
                  onClick={() => setLang("it")}
                  className={`py-0.5 px-2 text-[10px] font-sans font-semibold rounded transition-all ${lang === "it" ? "bg-white border border-gray-200/80 text-gray-900 shadow-2xs font-extrabold" : "border border-transparent text-gray-500 hover:text-gray-900"}`}
                  id="lang-toggle-it"
                >
                  IT
                </button>
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`py-0.5 px-2 text-[10px] font-sans font-semibold rounded transition-all ${lang === "en" ? "bg-white border border-gray-200/80 text-gray-900 shadow-2xs font-extrabold" : "border border-transparent text-gray-500 hover:text-gray-900"}`}
                  id="lang-toggle-en"
                >
                  EN
                </button>
              </div>
            </div>

            {/* Tab switchers (only visible in video mode to keep visual simplicity in hyperlinks mode) */}
            {appMode === "video" && (
              <div className="flex space-x-0.5 border border-gray-200 p-0.5 bg-gray-50/50 rounded-lg w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setActiveTab("crawl")}
                  className={`flex-1 sm:flex-none whitespace-nowrap py-1 px-3 text-[11px] font-sans tracking-tight font-semibold rounded-md transition-all ${activeTab === "crawl" ? "bg-white text-gray-950 shadow-xs border border-gray-150/50" : "text-gray-500 hover:text-gray-950"}`}
                >
                  {t.crawlTab}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("single")}
                  className={`flex-1 sm:flex-none whitespace-nowrap py-1 px-3 text-[11px] font-sans tracking-tight font-semibold rounded-md transition-all ${activeTab === "single" ? "bg-white text-gray-950 shadow-xs border border-gray-150/50" : "text-gray-500 hover:text-gray-950"}`}
                >
                  {t.directAuditTab}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Reconnecting banner with countdown */}
      {offlineSince !== null && (
        <div className="bg-amber-500 text-white text-[11px] sm:text-xs font-sans py-2.5 px-4 shadow-md flex items-center justify-center space-x-2 animate-in slide-in-from-top-4 duration-300 select-none shrink-0 border-b border-amber-600/50">
          <span className="animate-spin text-base">🔄</span>
          <span className="font-bold tracking-tight">
            {lang === "it" 
              ? `Connessione persa. Tentativo di riconnessione automatica in corso... (Fine sessione tra ${countdownSeconds}s)` 
              : `Connection lost. Attempting automated reconnection... (Failure fallback in ${countdownSeconds}s)`}
          </span>
        </div>
      )}

      {/* Main Container */}
      <main className="max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-4 flex-1">
        
        {/* Hyperlinks Check Section (mounted persistently inside a display style wrapper to keep logs alive) */}
        <div style={{ display: appMode === "hyperlink" ? "block" : "none" }} className="pb-10">
          <div style={{ zoom: hyperlinkZoom }}>
            <HyperlinkChecker
              job={effectiveHyperlinkJob}
              lang={lang}
              onStart={handleStartHyperlinksCrawl}
              onStop={handleStopHyperlinksCrawl}
              onClear={handleClearHyperlinksCrawl}
              onRetryFailedPages={handleRetryFailedHyperlinks}
              isMacApp={isMacApp}
              isWinApp={isWinApp}
              isDualScanEnabled={isDualScanEnabled}
              onToggleDualScan={() => setIsDualScanEnabled((prev) => !prev)}
              isOtherScanRunning={effectiveJob?.status === "running"}
            />
          </div>
        </div>

        {/* Video Check Section (mounted persistently, shown only when appMode is video) */}
        <div style={{ display: appMode === "video" ? "block" : "none" }}>
          {activeTab === "crawl" ? (
            <div style={{ zoom: videoZoom }} className="space-y-4">
              {/* Minimalist physical track lane representing the crawling conveyor state (Pancake) */}
              <PancakeLane job={effectiveJob} />

              {/* Warning banner for failed pages after the automated check */}
              {effectiveJob && effectiveJob.status === "completed" && (effectiveJob.scannedPages || []).filter(p => p.status === "failed").length > 0 && (
                <div 
                  className="bg-rose-50/75 border border-rose-200/80 rounded-2xl p-5 shadow-3xs flex flex-col md:flex-row md:items-center justify-between gap-4 animate-in fade-in slide-in-from-top-4 duration-300" 
                  id="scan-failed-pages-warning-banner"
                >
                  <div className="flex items-start space-x-3.5">
                    <div className="p-2.5 bg-rose-100 text-rose-800 rounded-xl mt-0.5">
                      <AlertTriangle className="w-5 h-5 animate-pulse" />
                    </div>
                    <div>
                      <h4 className="text-sm font-sans font-bold text-rose-950">
                        {lang === "it" ? "Pagine Errate Rilevate" : "Unresolved Failed Pages Detected"}
                      </h4>
                      <p className="text-xs text-rose-700/90 mt-1 max-w-2xl leading-relaxed">
                        {lang === "it" ? (
                          <>
                            La scansione è terminata ed è stato eseguito il <strong>Triage Automatico delle Pagine Errate</strong>, ma <strong>{(effectiveJob.scannedPages || []).filter(p => p.status === "failed").length} pagine</strong> non si sono caricate correttamente. Eventuali riproduttori video inclusi in queste pagine mancheranno da questo report.
                          </>
                        ) : (
                          <>
                            The site audit finished and our <strong>Automated Single-Pass Retry Campaign</strong> was run, but <strong>{(effectiveJob.scannedPages || []).filter(p => p.status === "failed").length} pages</strong> still could not be successfully crawled. Any video embeds on those pages are missing from this audit snapshot.
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-end md:self-center shrink-0">
                    <a 
                      href="#internal-scanned-pages-wrapper"
                      className="text-xs font-bold text-rose-800 hover:text-rose-950 transition-colors px-2 py-1"
                    >
                      {lang === "it" ? "Vedi Log ↓" : "View Logs ↓"}
                    </a>
                    <button
                      onClick={handleRetryFailedPages}
                      className="flex items-center gap-2 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white rounded-lg text-xs font-extrabold transition-all cursor-pointer shadow-3xs"
                      id="banner-force-retry-btn"
                      title="Force custom manual scan attempt for these failed urls"
                    >
                      <RefreshCw size={13} />
                      <span>{lang === "it" ? "Forza Riprova Pagine" : "Force Retry Pages"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Core Operation Sections */}
              <div className="space-y-4 flex flex-col">
                <CrawlConfig
                  job={effectiveJob}
                  onStart={handleStartCrawl}
                  onStop={handleStopCrawl}
                  onClear={handleClearCrawl}
                  lang={lang}
                  onCopyReport={handleCopyReport}
                  copied={copied}
                  isDualScanEnabled={isDualScanEnabled}
                  onToggleDualScan={() => setIsDualScanEnabled((prev) => !prev)}
                  isOtherScanRunning={effectiveHyperlinkJob?.status === "running"}
                />
                
                <StatsOverview 
                  job={effectiveJob} 
                  lang={lang} 
                  snapshots={sortedSnapshots} 
                  isHistorical={!!effectiveJob?.id?.startsWith("restored-")}
                  onScannedPagesCardClick={handleScannedPagesCardClick}
                  onOfflineCardClick={() => {
                    setVideoListIsOpen(true);
                    setVideoListSearch("");
                    setVideoListFilter("offline");
                    setVideoListTargetedIds(null);
                    setVideoListFilterLabel(null);
                    setTimeout(() => {
                      const el = document.getElementById("video-list-anchor");
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "start" });
                      }
                    }, 180);
                  }}
                  onAddedCardClick={(addedIds) => {
                    setVideoListIsOpen(true);
                    setVideoListSearch("");
                    if (addedIds && addedIds.length > 0) {
                      setVideoListFilter("all");
                      setVideoListTargetedIds(addedIds);
                      setVideoListFilterLabel(
                        lang === "it" ? "Nuovi video rilevati" : "New videos detected"
                      );
                    } else {
                      setVideoListFilter("all");
                      setVideoListTargetedIds(null);
                      setVideoListFilterLabel(null);
                    }
                    setTimeout(() => {
                      const el = document.getElementById("video-list-anchor");
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "start" });
                      }
                    }, 180);
                  }}
                />

                {/* Embedded Video Table Lookup list */}
                {effectiveJob && (
                  <div id="video-list-anchor" className="scroll-mt-6">
                    <VideoList 
                      videos={mergedVideosForCatalog} 
                      lang={lang} 
                      search={videoListSearch}
                      onSearchChange={setVideoListSearch}
                      filter={videoListFilter}
                      onFilterChange={setVideoListFilter}
                      isOpen={videoListIsOpen}
                      onIsOpenChange={setVideoListIsOpen}
                      targetedIds={videoListTargetedIds}
                      onClearTargeted={handleClearVideoFilter}
                      filterLabel={videoListFilterLabel}
                    />
                  </div>
                )}
              </div>

              {/* Bottom Analytical & Comparative Sections */}
              <div className="space-y-6">
                {/* Bottom Section - Detailed Scanned Pages logs */}
                {effectiveJob && (
                  <div id="page-list-anchor" className="scroll-mt-6">
                    <PageList 
                      pages={effectiveJob.scannedPages} 
                      onRetryFailed={handleRetryFailedPages}
                      isRetryingOrRunning={effectiveJob.status === "running"}
                      lang={lang}
                      isOpen={pageListIsOpen}
                      onIsOpenChange={setPageListIsOpen}
                      statusFilter={pageListStatusFilter}
                      onStatusFilterChange={setPageListStatusFilter}
                      search={pageListSearch}
                      onSearchChange={setPageListSearch}
                      offlinePages={currentDeltas?.offlinePages}
                    />
                  </div>
                )}

                <div id="snapshot-manager-card" className="scroll-mt-6">
                  <SnapshotManager
                    snapshots={sortedSnapshots}
                    currentJob={effectiveJob}
                    onSave={handleSaveSnapshot}
                    onLoad={handleLoadSnapshot}
                    onDelete={handleDeleteSnapshot}
                    onDeleteAll={handleDeleteAllSnapshots}
                    onImport={handleImportSnapshot}
                    deletedSnapshotsBin={deletedSnapshotsBin}
                    onRestoreSnapshot={handleRestoreSnapshot}
                    onEmptyTrash={handleEmptyTrash}
                    lang={lang}
                    isWinApp={isWinApp}
                    isMacApp={isMacApp}
                    lastImportedCount={lastImportedIds.length}
                    onUndoLastImport={handleUndoLastImport}
                    onConfirmLastImport={handleConfirmLastImport}
                    customBaselineId={customBaselineId}
                    onChangeCustomBaselineId={setCustomBaselineId}
                    onClearTemporaryBaseline={handleClearTemporaryBaseline}
                    onUploadTemporaryBaseline={handleUploadTemporaryBaseline}
                  />
                </div>
              </div>

            </div>
          ) : (
            <div style={{ zoom: videoZoom }} className="max-w-4xl mx-auto space-y-6">
              <div className="bg-white border border-gray-100 rounded-2xl p-6 shadow-xs">
                <div>
                  <h2 className="text-lg font-sans font-semibold text-gray-900">
                    {t.quickAuditTitle}
                  </h2>
                  <p className="text-xs text-gray-500 mt-1">
                    {lang === "it" ? (
                      <>
                        Scrivi o incolla l&apos;URL di una pagina specifica (es. <span className="font-mono text-gray-900 font-semibold bg-gray-55 px-1 rounded">https://luisbacalov.com/produzione-artistica/django/</span>) per estrarre istantaneamente i video YouTube e verificarne lo stato di riproduzione senza avviare una scansione completa del sito.
                      </>
                    ) : (
                      <>
                        Type or paste any specific page URL (e.g. <span className="font-mono text-gray-900 font-semibold bg-gray-55 px-1 rounded">https://luisbacalov.com/produzione-artistica/django/</span>) to instantly extract embedded YouTube frames and check their playback status without doing a site-wide crawl.
                      </>
                    )}
                  </p>
                </div>

                <form onSubmit={handleQuickCheckSingle} className="mt-5 flex gap-2">
                  <input
                    type="url"
                    required
                    placeholder={t.quickAuditPlaceholder}
                    value={singleUrl}
                    onChange={(e) => setSingleUrl(e.target.value)}
                    disabled={singleLoading}
                    className="flex-1 block px-4 py-2.5 text-xs bg-gray-55 border border-gray-200 rounded-xl text-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                  />
                  <button
                    type="submit"
                    disabled={singleLoading}
                    className="bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white font-medium text-xs py-2.5 px-5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    {singleLoading ? (
                      <>
                        <LoaderIcon className="w-3.5 h-3.5 animate-spin" />
                        <span>{t.quickAuditLoading}</span>
                      </>
                    ) : (
                      <>
                        <span>{t.quickAuditBtn}</span>
                        <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </form>
              </div>

              {/* Quick Result Panel view */}
              {singleResult && (
                <div className="bg-white border border-gray-150 rounded-2xl overflow-hidden shadow-xs">
                  <div className="p-4 bg-gray-50 border-b border-gray-150 flex items-center justify-between">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-gray-600">
                      {t.directScanOutcome}
                    </span>
                    <span className="text-[10px] text-gray-500">
                      {lang === "it" ? "Sorgente" : "Source"}: {singleResult.url}
                    </span>
                  </div>

                  {!singleResult.success ? (
                    <div className="p-8 text-center text-rose-600">
                      <AlertTriangle className="mx-auto w-8 h-8 text-rose-500 mb-2" />
                      <p className="text-sm font-semibold">{t.analysisFailed}</p>
                      <p className="text-xs text-rose-500/80 mt-1">{singleResult.error}</p>
                    </div>
                  ) : singleResult.videos.length === 0 ? (
                    <div className="p-12 text-center text-gray-500">
                      <CheckCircle2 className="mx-auto w-8 h-8 text-emerald-500 mb-2" />
                      <p className="text-sm font-semibold text-gray-900">
                        {lang === "it" ? "Analisi Completata - Risultato Regolare" : "Scan Complete - Standard Pass"}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        {t.noVideosDetected}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      <div className="p-4 bg-emerald-50/50 border-b border-gray-100 flex items-center text-emerald-800 text-xs gap-2">
                        <CheckCircle2 size={16} className="text-emerald-600" />
                        {lang === "it" ? (
                          <span>Estratti e verificati con successo <strong>{singleResult.videos.length} incorporamenti video unici</strong>!</span>
                        ) : (
                          <span>Extracted and checked <strong>{singleResult.videos.length} unique video embeddings</strong> successfully!</span>
                        )}
                      </div>

                      {singleResult.videos.map((video) => {
                        const status = video.status;
                        return (
                          <div key={video.id} className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-gray-50/50">
                            <div className="flex items-center space-x-4 min-w-0 flex-1">
                              <div className="relative w-20 h-12 bg-gray-100 rounded-lg overflow-hidden flex-shrink-0 border border-gray-250">
                                <img 
                                  src={`https://img.youtube.com/vi/${video.id}/mqdefault.jpg`} 
                                  alt="Thumbnail"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-[10px] font-mono font-medium text-gray-400">ID: {video.id}</p>
                                <h4 className="text-xs font-sans font-bold text-gray-900 whitespace-normal break-words mt-0.5">
                                  {status.title || (lang === "it" ? "Caricamento titolo..." : "Loading Title...")}
                                </h4>
                                {status.author && (
                                  <p className="text-[10px] text-gray-500 mt-0.5">{lang === "it" ? "Canale" : "Channel"}: {status.author}</p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center space-x-3">
                              {status.checking ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-mono tracking-wide uppercase font-bold bg-amber-50 text-amber-700">
                                  {lang === "it" ? "Verifica" : "Checking"}
                                </span>
                              ) : status.online ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-mono tracking-wide uppercase font-bold bg-emerald-50 text-emerald-700">Online</span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[10px] font-mono tracking-wide uppercase font-bold bg-rose-50 text-rose-700" title={status.reason}>
                                  {lang === "it" ? "Offline / Rimosso" : "Removed"}
                                </span>
                              )}
                              
                              <a
                                href={`https://www.youtube.com/watch?v=${video.id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-gray-400 hover:text-gray-900 border border-gray-200 hover:bg-gray-50 p-1.5 rounded-lg transition-all"
                              >
                                <ArrowRight size={14} />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Footer Branding Area */}
      <footer style={{ zoom: zoomLevel }} className="bg-white border-t border-gray-150 pt-4.5 pb-4 mt-auto text-[11px] text-gray-400 select-none">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col items-center">
          
          {/* Riga 1: Azioni Cliccabili / Funzioni operative (Pulsanti operativi al centro, Switcher all'estrema destra) */}
          <div className="relative flex flex-col sm:flex-row items-center justify-center gap-2 w-full">
            
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {appMode !== "hyperlink" && (
                <button
                   type="button"
                   onClick={() => setIsCommandPaletteOpen(true)}
                   className="flex items-center gap-1 text-gray-500 hover:text-amber-800 transition-colors cursor-pointer shrink-0 font-medium bg-gray-50 hover:bg-amber-50 px-1.5 py-0.5 rounded border border-gray-200 hover:border-amber-200 shadow-3xs text-[10px]"
                   title={lang === "it" ? `Cerca o digita comandi (${shortcutLabel})` : `Search or run commands (${shortcutLabel})`}
                   id="footer-spotlight-btn"
                >
                  <span className="bg-white border border-gray-200 text-[8px] font-mono rounded px-1 py-0 text-center select-none leading-none">{shortcutLabel}</span>
                  <span>Spotlight</span>
                </button>
              )}

              {!isMacApp && !isWinApp && !isAndroidApp && (
                <>
                  {typeof window !== "undefined" && window.self === window.top && (
                    <button
                      type="button"
                      onClick={handleForceReload}
                      className="flex items-center gap-1 hover:text-amber-700 text-gray-500 transition-colors cursor-pointer group shrink-0 font-medium bg-gray-50 hover:bg-amber-50 px-1.5 py-0.5 rounded border border-gray-200 hover:border-amber-200 shadow-3xs text-[10px]"
                      title="Forza l'aggiornamento dell'app svuotando cache e service worker"
                      id="footer-update-pwa-btn"
                    >
                      <RefreshCw size={10} className="group-hover:rotate-180 transition-transform duration-500 text-gray-400 group-hover:text-amber-600" />
                      <span>{lang === "it" ? "Aggiorna PWA" : "Update PWA"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowClearServerModal(true);
                      setServerClearSuccess(false);
                    }}
                    className="flex items-center gap-1 text-gray-500 hover:text-red-700 transition-colors cursor-pointer group shrink-0 font-medium bg-gray-50 hover:bg-red-50 px-1.5 py-0.5 rounded border border-gray-200 hover:border-red-200 shadow-3xs text-[10px]"
                    title={lang === "it" ? "Cancella lo storico e la memoria persistente del server" : "Clear snapshot history and server persistent cache"}
                    id="footer-clear-server-mem-btn"
                  >
                    <Trash2 size={10} className="group-hover:scale-110 transition-transform duration-300 text-gray-405 group-hover:text-red-500 shrink-0" />
                    <span>{lang === "it" ? "Cancella memoria" : "Clear memory"}</span>
                  </button>
                </>
              )}

              {isAndroidApp && (
                <button
                  type="button"
                  onClick={() => {
                    const current = safeStorage.getItem("backend_server_url") || "https://ais-pre-35yhqtcndfz4gwmnwyplvq-44880295932.europe-west1.run.app";
                    setTempBackendUrl(current);
                    setShowAndroidServerModal(true);
                  }}
                  className="flex items-center gap-1 text-gray-500 hover:text-amber-800 transition-colors cursor-pointer group shrink-0 font-medium bg-gray-50 hover:bg-amber-50 px-1.5 py-0.5 rounded border border-gray-200 hover:border-amber-200 shadow-3xs text-[10px]"
                  title={lang === "it" ? "Impostazioni server di scansione" : "Scan backend server settings"}
                  id="footer-android-settings-btn"
                >
                  <Globe size={10} className="text-gray-400 group-hover:text-amber-600 shrink-0 select-none animate-pulse" />
                  <span>{lang === "it" ? "Server Android" : "Android Server"}</span>
                </button>
              )}
            </div>

            {/* Switcher di modalità posizionato all'estrema destra */}
            <div className="sm:absolute sm:right-0 sm:top-1/2 sm:-translate-y-1/2 flex items-center justify-center shrink-0">
              <button
                type="button"
                onClick={() => setAppMode(appMode === "video" ? "hyperlink" : "video")}
                className="flex items-center gap-1 px-1.5 py-0.5 bg-gray-50 hover:bg-gray-100 text-gray-500 hover:text-gray-900 font-sans font-medium border border-gray-200 rounded shadow-3xs text-[10px] cursor-pointer transition-all active:scale-98"
                id="toggle-app-mode-btn"
              >
                <Globe size={10} className="text-gray-400" />
                <span>
                  {appMode === "video" 
                    ? (lang === "it" ? "Controllo hyperlinks" : "Controllo hyperlinks") 
                    : (lang === "it" ? "Controllo video" : "Controllo video")}
                </span>
              </button>
            </div>

          </div>

        </div>
      </footer>



      {/* Modern, minimalist confirmation dialog to clear cloud server memory */}
      {showClearServerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-xs transition-opacity duration-300" id="clear-server-mem-modal">
          <div className="bg-white rounded-2xl border border-gray-150 shadow-xl max-w-sm w-full overflow-hidden p-6 relative animate-in fade-in zoom-in-95 duration-200">
            {/* Top Close Button */}
            <button 
              onClick={() => setShowClearServerModal(false)}
              disabled={isClearingServer}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
              title={lang === "it" ? "Chiudi" : "Close"}
              id="close-clear-server-modal"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"></path>
              </svg>
            </button>

            {/* Icon Group */}
            <div className="flex items-center space-x-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center border border-red-100 flex-shrink-0">
                <Trash2 size={20} className="text-red-500" />
              </div>
              <h3 className="text-base font-sans font-extrabold text-gray-900 tracking-tight">
                {lang === "it" ? "Cancella memoria server" : "Clear Server Memory"}
              </h3>
            </div>

            {!serverClearSuccess ? (
              <>
                <p className="text-xs text-gray-600 leading-relaxed mb-4">
                  {lang === "it" 
                    ? "Questa operazione eliminerà definitivamente lo storico degli snapshot di scansione e i file temporanei salvati su questo server cloud."
                    : "This operation will permanently delete the snapshot history and temporary files saved on this cloud server."}
                </p>
                
                <p className="text-xs text-amber-700/95 font-medium leading-relaxed bg-amber-50 border border-amber-100 rounded-lg p-3 mb-5">
                  ⚠️ {lang === "it"
                    ? "Nota: I dati personali salvati sul tuo computer (se utilizzi l'app macOS o Windows) non verranno toccati."
                    : "Note: Personal data stored on your computer (if using the macOS or Windows app) will not be modified."}
                </p>

                {/* Confirm action buttons */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleClearServerCache}
                    disabled={isClearingServer}
                    className="w-full h-10 flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    id="modal-confirm-clear-server-btn"
                  >
                    {isClearingServer ? (
                      <>
                        <LoaderIcon className="animate-spin w-4 h-4 text-white" />
                        <span>{lang === "it" ? "Cancellazione in corso..." : "Clearing..."}</span>
                      </>
                    ) : (
                      <>
                        <Trash2 size={13} />
                        <span>{lang === "it" ? "Sì, cancella la memoria" : "Yes, clear memory"}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowClearServerModal(false)}
                    disabled={isClearingServer}
                    className="w-full h-10 flex items-center justify-center text-xs font-bold text-gray-400 hover:text-gray-700 hover:bg-gray-50 rounded-xl transition-all cursor-pointer disabled:opacity-55"
                    id="modal-cancel-clear-server-btn"
                  >
                    {lang === "it" ? "Annulla" : "Cancel"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-xs text-emerald-600 bg-emerald-50 border border-emerald-100 rounded-xl p-4 mb-5 leading-relaxed">
                  {lang === "it" 
                    ? "La memoria del server del cloud è stata svuotata correttamente! Tutti gli snapshot in memoria e i dati di tracciamento sono stati rimossi."
                    : "Cloud server cache has been cleared successfully! All memory snapshots and tracking states have been purged."}
                </div>
                
                <button
                  type="button"
                  onClick={() => {
                    setShowClearServerModal(false);
                    // Ricarica la finestra per ripartire da un'istanza immacolata al 100%
                    window.location.reload();
                  }}
                  className="w-full h-10 flex items-center justify-center bg-gray-900 hover:bg-gray-800 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                  id="modal-success-clear-close-btn"
                >
                  {lang === "it" ? "Chiudi e riavvia" : "Close and restart"}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Settings Dialog for Android / Capacitor Server Connection */}
      {showAndroidServerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-xs transition-opacity duration-300" id="android-server-settings-modal">
          <div className="bg-white rounded-2xl border border-gray-150 shadow-xl max-w-sm w-full overflow-hidden p-6 relative animate-in fade-in zoom-in-95 duration-200">
            {/* Top Close Button */}
            <button 
              onClick={() => setShowAndroidServerModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-650 transition-colors cursor-pointer"
              title={lang === "it" ? "Chiudi" : "Close"}
              id="close-android-settings-modal"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"></path>
              </svg>
            </button>

            {/* Icon Group */}
            <div className="flex items-center space-x-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center border border-amber-100 flex-shrink-0">
                <Globe size={18} className="text-amber-600 animate-spin-slow" />
              </div>
              <h3 className="text-base font-sans font-extrabold text-gray-900 tracking-tight">
                {lang === "it" ? "Server per Android" : "Android Server Interface"}
              </h3>
            </div>

            <p className="text-[11.5px] text-gray-500 leading-relaxed mb-4">
              {lang === "it" 
                ? "Configura l'indirizzo IP del tuo Mac (es. http://192.168.1.15:3000) per connettere l'applicazione Android al tuo server di scansione locale, oppure mantieni l'indirizzo Cloud per testare con il server online."
                : "Set your Mac's local IP address (e.g., http://192.168.1.15:3000) to connect the Android app to your local scanning service, or keep the default Cloud URL for remote testing."}
            </p>

            <div className="mb-4">
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                {lang === "it" ? "Indirizzo API Server" : "API Server URL"}
              </label>
              <input
                type="text"
                value={tempBackendUrl}
                onChange={(e) => setTempBackendUrl(e.target.value)}
                placeholder="https://... o http://IP:3000"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-250 rounded-lg text-xs font-mono text-gray-800 outline-none focus:border-amber-500 focus:bg-white transition-all shadow-3xs"
              />
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  try {
                    let formatted = tempBackendUrl.trim();
                    if (formatted && !formatted.startsWith("http://") && !formatted.startsWith("https://")) {
                      formatted = "http://" + formatted;
                    }
                    safeStorage.setItem("backend_server_url", formatted);
                    // Force refresh internal state / reload to bind instantly
                    window.location.reload();
                  } catch (e) {
                    console.error("Save failed", e);
                  }
                }}
                className="w-full h-10 flex items-center justify-center gap-2 bg-gray-950 hover:bg-gray-850 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                id="modal-save-android-settings-btn"
              >
                <span>{lang === "it" ? "Salva e aggiorna" : "Save and refresh"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTempBackendUrl("https://ais-pre-35yhqtcndfz4gwmnwyplvq-44880295932.europe-west1.run.app");
                }}
                className="w-full h-8 flex items-center justify-center text-[10.5px] font-semibold text-gray-400 hover:text-amber-800 hover:bg-amber-50 rounded-xl transition-all cursor-pointer"
                id="modal-restore-cloud-btn"
              >
                <span>{lang === "it" ? "Ripristina Server di Default (Cloud)" : "Restore Default Server (Cloud)"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modern, minimalist macOS Spotlight search wrapper for the Maestro Luis Bacalov YouTube Trackers */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        lang={lang}
        setLang={setLang}
        job={job}
        videos={mergedVideosForCatalog}
        snapshots={sortedSnapshots}
        onStartCrawl={handleStartCrawl}
        onStopCrawl={handleStopCrawl}
        onClearCrawl={handleClearCrawl}
        onSearchVideo={handleSearchVideoFromPalette}
        onSearchPage={handleSearchPageFromPalette}
        onToggleAdvancedSettings={() => {
          const gear = document.getElementById("config-toggle-gear-btn");
          if (gear) {
            gear.click();
            gear.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }}
        onOpenSnapshotManager={() => {
          setTimeout(() => {
            const el = document.getElementById("snapshot-manager-card");
            if (el) {
              el.scrollIntoView({ behavior: "smooth", block: "start" });
            }
          }, 150);
        }}
        isMacApp={isMacApp}
      />

      {/* Centered Dual Scan Completed Popup (Elegant and Discrete) */}
      {showDualScanCompletedPopup && (
        <div 
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-gray-900/40 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          id="dual-scan-completed-modal"
          onClick={() => setShowDualScanCompletedPopup(false)}
        >
          <div 
            className="relative bg-white border border-gray-150 rounded-2xl p-5 max-w-sm w-full shadow-2xl flex flex-col items-center text-center animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
            id="dual-scan-completed-container"
          >
            {/* Elegant Close Button ✕ (Top Right) */}
            <button
              type="button"
              onClick={() => setShowDualScanCompletedPopup(false)}
              className="absolute top-3.5 right-3.5 text-gray-400 hover:text-gray-600 font-sans font-semibold text-sm transition-colors cursor-pointer select-none"
              aria-label="Close"
              id="dual-scan-popup-close-x"
            >
              ✕
            </button>

            {/* Stylish Amber circular icon VH */}
            <div 
              className="h-11 w-11 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 font-sans font-extrabold text-sm tracking-tighter select-none mb-3.5 shadow-3xs"
              id="dual-scan-popup-icon"
            >
              VH
            </div>

            {/* Simplified elegant text */}
            <h3 
              className="text-gray-900 font-sans font-bold text-sm tracking-tight leading-tight mb-4"
              id="dual-scan-popup-title"
            >
              {lang === "it" 
                ? "Scansione Video e Hyperlinks completata"
                : "Video & Hyperlinks scan completed"}
            </h3>

            {/* Ok button */}
            <button
              type="button"
              onClick={() => setShowDualScanCompletedPopup(false)}
              className="px-6 py-1.5 bg-amber-100/80 hover:bg-amber-200/80 active:scale-[0.97] text-amber-950 border border-amber-300/80 font-sans font-bold text-[11px] rounded-lg transition-all cursor-pointer shadow-2xs"
              id="dual-scan-popup-button"
            >
              Ok
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Compact SVG Loader Icon
function LoaderIcon(props: { className?: string }) {
  return (
    <svg 
      className={props.className} 
      xmlns="http://www.w3.org/2000/svg" 
      fill="none" 
      viewBox="0 0 24 24" 
      stroke="currentColor" 
      strokeWidth={2}
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
    </svg>
  );
}
