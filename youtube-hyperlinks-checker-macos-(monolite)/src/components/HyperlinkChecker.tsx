import React, { useState, useMemo, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Play, 
  StopCircle, 
  RefreshCw, 
  CheckCircle2, 
  AlertTriangle, 
  HelpCircle, 
  ExternalLink, 
  Globe, 
  Search, 
  Link2, 
  Network,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  AlertCircle,
  History,
  X,
  Timer,
  FolderOpen,
  Clock
} from "lucide-react";
import { HyperlinkCheck, HyperlinksJobState } from "../types";
import { safeStorage, safeSessionStorage } from "../lib/safeStorage";
import { apiClient } from "../services/apiClient";
import { getChronoSortKey } from "../lib/chronology";

let sessionBrokenExpanded: boolean | null = null;
let sessionUncertainExpanded: boolean | null = null;
let sessionScannedPagesExpanded: boolean | null = null;

interface HyperlinkCheckerProps {
  job: HyperlinksJobState | null;
  lang: "it" | "en";
  onStart: (targetUrl?: string) => void;
  onStop: () => void;
  onClear: () => void;
  onRetryFailedPages?: () => void;
  isMacApp?: boolean;
  isWinApp?: boolean;
  isDualScanEnabled?: boolean;
  onToggleDualScan?: () => void;
  isOtherScanRunning?: boolean;
}

export default function HyperlinkChecker({
  job,
  lang,
  onStart,
  onStop,
  onClear,
  onRetryFailedPages,
  isMacApp = false,
  isWinApp = false,
  isDualScanEnabled = false,
  onToggleDualScan,
  isOtherScanRunning = false
}: HyperlinkCheckerProps) {
  const searchQuery = "";
  const setSearchQuery = (_v: string) => {};
  const statusFilter = "all";
  const setStatusFilter = (_v: "all" | "broken" | "uncertain") => {};
  const [expandedLinks, setExpandedLinks] = useState<Record<string, boolean>>({});
  const [brokenExpanded, setBrokenExpanded] = useState(() => {
    return sessionBrokenExpanded !== null ? sessionBrokenExpanded : false;
  });
  const [uncertainExpanded, setUncertainExpanded] = useState(() => {
    return sessionUncertainExpanded !== null ? sessionUncertainExpanded : false;
  });
  const [scannedPagesExpanded, setScannedPagesExpanded] = useState(() => {
    return sessionScannedPagesExpanded !== null ? sessionScannedPagesExpanded : false;
  });
  const scannedPageSearchQuery = "";
  const setScannedPageSearchQuery = (_v: string) => {};
  const scannedPageStatusFilter = "all";
  const setScannedPageStatusFilter = (_v: "all" | "scanned" | "failed") => {};
  const [isRetrying, setIsRetrying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lastVerifiedUrl, setLastVerifiedUrl] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const undoTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [snapshotsDirInfo, setSnapshotsDirInfo] = useState<{ customDir: string; isCustom: boolean; defaultDir: string } | null>(null);
  const [isUpdatingDir, setIsUpdatingDir] = useState(false);

  const fetchSnapshotsDirInfo = async () => {
    try {
      const data = await apiClient.system.getDirectorySetting();
      setSnapshotsDirInfo(data);
    } catch (err) {
      console.error("Failed to load snapshots directory info:", err);
    }
  };

  useEffect(() => {
    if (isWinApp || isMacApp) {
      fetchSnapshotsDirInfo();
    }
  }, [isWinApp, isMacApp]);

  const handleSelectSnapshotsDirectory = async () => {
    setIsUpdatingDir(true);
    try {
      const data = await apiClient.system.selectDirectory();
      if (data.success && data.customDir) {
        setSnapshotsDirInfo({
          customDir: data.customDir,
          isCustom: true,
          defaultDir: data.defaultDir || (snapshotsDirInfo?.defaultDir || "")
        });
        alert(
          lang === "it"
            ? "Cartella di salvataggio aggiornata con successo! I dati precedenti sono stati trasferiti nella nuova cartella."
            : "Save folder successfully updated! Existing snapshots have been migrated to the new location."
        );
      } else if (data.cancelled) {
        // quiet cancel
      } else {
        throw new Error(data.error || "Failed to update directory");
      }
    } catch (err: any) {
      alert(err.message || (lang === "it" ? "Errore nella selezione della cartella." : "Error selecting folder."));
    } finally {
      setIsUpdatingDir(false);
    }
  };

  const handleResetSnapshotsDirectory = async () => {
    setIsUpdatingDir(true);
    try {
      const data = await apiClient.system.resetDirectory();
      if (data.success && data.customDir) {
        setSnapshotsDirInfo({
          customDir: data.customDir,
          isCustom: false,
          defaultDir: data.customDir
        });
        alert(
          lang === "it"
            ? "Cartella di salvataggio ripristinata al percorso standard di default."
            : "Save folder reset to default path successfully."
        );
      }
    } catch (err: any) {
      alert(err.message || (lang === "it" ? "Errore nel ripristino del percorso standard." : "Error resetting standard path."));
    } finally {
      setIsUpdatingDir(false);
    }
  };

  const displayJob = useMemo(() => {
    return job || {
      status: "idle",
      links: [],
      scannedPages: [],
      pagesDiscovered: 0,
      linksDiscovered: 0,
      linksChecked: 0,
      pagesScanned: 0,
      failedPages: [],
      restoredFromCache: false,
      endTime: "",
      startTime: ""
    } as any;
  }, [job]);

  // States for the real spider crawling return transition
  const [isReturning, setIsReturning] = useState(false);
  const [returnProgressPercent, setReturnProgressPercent] = useState<number | null>(null);

  const isRunning = job ? job.status === "running" : false;
  const prevIsRunningRef = useRef(isRunning);

  useEffect(() => {
    if (prevIsRunningRef.current && !isRunning) {
      // Transition from running to idle/completed detected
      const checked = job?.linksChecked || 0;
      const discovered = job?.linksDiscovered || 0;
      let lastProgress = 0;
      if (discovered > 0) {
        lastProgress = Math.min(100, Math.round((checked / discovered) * 100));
      } else {
        lastProgress = 100;
      }

      setIsReturning(true);
      setReturnProgressPercent(lastProgress);

      const frame = requestAnimationFrame(() => {
        setReturnProgressPercent(0);
      });

      const timeout = setTimeout(() => {
        setIsReturning(false);
        setReturnProgressPercent(null);
      }, 2200);

      return () => {
        cancelAnimationFrame(frame);
        clearTimeout(timeout);
        // Do NOT leave isReturning stuck as true if this effect is cleaned up or re-rendered!
        setIsReturning(false);
        setReturnProgressPercent(null);
      };
    }
    prevIsRunningRef.current = isRunning;
  }, [isRunning, job]);

  const [elapsed, setElapsed] = useState<number>(0);

  useEffect(() => {
    if (!job || !job.startTime) {
      setElapsed(0);
      return;
    }

    const startMs = new Date(job.startTime).getTime();

    const updateElapsed = () => {
      const nowMs = job.endTime ? new Date(job.endTime).getTime() : Date.now();
      const diffSecs = Math.max(0, Math.floor((nowMs - startMs) / 1000));
      setElapsed(diffSecs);
    };

    updateElapsed();

    if (job.status === "running") {
      const interval = setInterval(updateElapsed, 1000);
      return () => clearInterval(interval);
    }
  }, [job?.startTime, job?.endTime, job?.status]);

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    const pad = (num: number) => String(num).padStart(2, "0");
    if (h > 0) {
      return `${h}:${pad(m)}:${pad(s)}`;
    }
    return `${pad(m)}:${pad(s)}`;
  };

  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current) {
        clearTimeout(undoTimeoutRef.current);
      }
    };
  }, []);

  const isLoadedRef = useRef(false);

  const [verifiedUrls, setVerifiedUrls] = useState<string[]>(() => {
    try {
      const saved = safeStorage.getItem("bacalov-hyperlinks-verified-online");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [sessionVerifiedBrokenUrls, setSessionVerifiedBrokenUrls] = useState<string[]>([]);

  // Consente di sincronizzare l'archivio dei link verificati tra il localStorage e il file fisico .json sul server/pc dell'utente
  useEffect(() => {
    apiClient.hyperlinks.getVerifiedOnline()
      .then(res => {
        const serverUrls = res.verifiedUrls;
        if (Array.isArray(serverUrls)) {
          // Unione intelligente tra locale e remoto per preservare le verifiche fatte sia su Mac che online
          setVerifiedUrls(prev => {
            const merged = Array.from(new Set([...prev, ...serverUrls]));
            try {
              safeStorage.setItem("bacalov-hyperlinks-verified-online", JSON.stringify(merged));
            } catch (e) {
              console.error("Errore salvataggio local storage", e);
            }
            return merged;
          });
        }
        isLoadedRef.current = true;
      })
      .catch(err => {
        console.warn("Impossibile caricare i link verificati dal server, uso cache locale:", err);
        isLoadedRef.current = true;
      });
  }, []);

  useEffect(() => {
    if (!isLoadedRef.current) return;

    apiClient.hyperlinks.saveVerifiedOnline(verifiedUrls).catch(err => {
      console.warn("Impossibile salvare i link verificati sul server:", err);
    });
  }, [verifiedUrls]);

  const toggleVerifyUrl = (url: string) => {
    setVerifiedUrls(prev => {
      const isVerified = prev.includes(url);
      const updated = isVerified
        ? prev.filter(u => u !== url)
        : [...prev, url];
      try {
        safeStorage.setItem("bacalov-hyperlinks-verified-online", JSON.stringify(updated));
      } catch (e) {
        console.error("Failed to save verified links", e);
      }

      if (!isVerified) {
        setLastVerifiedUrl(url);
        if (undoTimeoutRef.current) {
          clearTimeout(undoTimeoutRef.current);
        }
        undoTimeoutRef.current = setTimeout(() => {
          setLastVerifiedUrl(null);
        }, 10000); // 10 seconds timeout
      } else {
        if (lastVerifiedUrl === url) {
          setLastVerifiedUrl(null);
        }
      }

      return updated;
    });
  };

  const undoLastVerification = () => {
    if (!lastVerifiedUrl) return;
    const urlToUndo = lastVerifiedUrl;
    setVerifiedUrls(prev => {
      const updated = prev.filter(u => u !== urlToUndo);
      try {
        safeStorage.setItem("bacalov-hyperlinks-verified-online", JSON.stringify(updated));
      } catch (e) {
        console.error("Failed to save verified links", e);
      }
      return updated;
    });
    setLastVerifiedUrl(null);
    if (undoTimeoutRef.current) {
      clearTimeout(undoTimeoutRef.current);
    }
  };

  const handleScrollToPanel = (panelId: string, expandFn: () => void) => {
    expandFn();
    setTimeout(() => {
      const el = document.getElementById(panelId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 120);
  };

  const [brokenMaxHeight, setBrokenMaxHeight] = useState(() => {
    const saved = safeStorage.getItem("bacalov-hyperlinks-broken-height");
    return saved ? parseInt(saved, 10) : 420;
  });
  const [uncertainMaxHeight, setUncertainMaxHeight] = useState(() => {
    const saved = safeStorage.getItem("bacalov-hyperlinks-uncertain-height");
    return saved ? parseInt(saved, 10) : 420;
  });
  const [scannedPagesMaxHeight, setScannedPagesMaxHeight] = useState(() => {
    const saved = safeStorage.getItem("bacalov-hyperlinks-scanned-pages-height");
    return saved ? parseInt(saved, 10) : 420;
  });

  const [dismissedRestoredAlert, setDismissedRestoredAlert] = useState(false);
  const [dismissedFailedAlert, setDismissedFailedAlert] = useState(false);

  useEffect(() => {
    setDismissedRestoredAlert(false);
    setDismissedFailedAlert(false);
  }, [job?.id]);

  useEffect(() => {
    if (job?.status === "running") {
      setDismissedFailedAlert(false);
    }
  }, [job?.status]);

  const getFormattedDateTime = (isoString?: string) => {
    if (!isoString) return { date: "--/--/----", time: "--:--" };
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return { date: "--/--/----", time: "--:--" };
      
      const dateStr = d.toLocaleDateString(lang === "it" ? "it-IT" : "en-US", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });
      
      const timeStr = d.toLocaleTimeString(lang === "it" ? "it-IT" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
      
      return { date: dateStr, time: timeStr };
    } catch (e) {
      return { date: "--/--/----", time: "--:--" };
    }
  };

  const resizingRef = useRef<"broken" | "uncertain" | "scannedPages" | null>(null);
  const startYRef = useRef(0);
  const startHeightRef = useRef(0);

  const handleBrokenMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = "broken";
    startYRef.current = e.clientY;
    startHeightRef.current = brokenMaxHeight;
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
  };

  const handleUncertainMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = "uncertain";
    startYRef.current = e.clientY;
    startHeightRef.current = uncertainMaxHeight;
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
  };

  const handleScannedPagesMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = "scannedPages";
    startYRef.current = e.clientY;
    startHeightRef.current = scannedPagesMaxHeight;
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const deltaY = e.clientY - startYRef.current;
      const newHeight = Math.max(150, Math.min(1200, startHeightRef.current + deltaY));
      if (resizingRef.current === "broken") {
        setBrokenMaxHeight(newHeight);
        safeStorage.setItem("bacalov-hyperlinks-broken-height", String(newHeight));
      } else if (resizingRef.current === "uncertain") {
        setUncertainMaxHeight(newHeight);
        safeStorage.setItem("bacalov-hyperlinks-uncertain-height", String(newHeight));
      } else if (resizingRef.current === "scannedPages") {
        setScannedPagesMaxHeight(newHeight);
        safeStorage.setItem("bacalov-hyperlinks-scanned-pages-height", String(newHeight));
      }
    };

    const handleMouseUp = () => {
      if (resizingRef.current) {
        resizingRef.current = null;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [brokenMaxHeight, uncertainMaxHeight, scannedPagesMaxHeight]);

  const prevStatusRef = useRef<string | null>(null);

  useEffect(() => {
    if (job) {
      if (
        prevStatusRef.current === "running" &&
        (job.status === "completed" || job.status === "failed")
      ) {
        // No auto-expansion of panels to avoid pushing screen or forcing scroll, matching video tab behavior
      }
      prevStatusRef.current = job.status;
    } else {
      prevStatusRef.current = null;
    }
  }, [job]);

  // Reset filters to "all" when starting a new scan or when cleared completely
  const jobStatus = job?.status;
  const isJobNull = job === null;
  useEffect(() => {
    if (isJobNull || jobStatus === "running") {
      setStatusFilter("all");
      setSearchQuery("");
      setSessionVerifiedBrokenUrls([]);
    }
  }, [isJobNull, jobStatus]);

  const t = {
    title: lang === "it" ? "Controllo Hyperlinks" : "Hyperlink Integrity Scan",
    subTitle: lang === "it"
      ? "Verifica l'integrità degli hyperlinks esterni presenti nella sezione 'Produzione artistica' del sito luisbacalov.com."
      : "Verify the integrity of external outbound hyperlinks located across the 'Artistic Production' catalog sections.",
    emptyTitle: lang === "it" ? "Pronto per la verifica" : "Ready to Analyze",
    emptyDesc: lang === "it"
      ? "Questo strumento scansionerà in profondità tutte le pagine di 'Produzione artistica' (in italiano, inglese e spagnolo) ed eseguirà verifiche veloci per trovare hyperlinks esterni interrotti o non più collegati correttamente. I link interni dello stesso sito e i video di YouTube saranno ignorati automaticamente per focalizzare l'analisi."
      : "This dedicated utility will deep scan all pages of the 'Artistic Production' hierarchy (across Italian, English, and Spanish) and verify outbound hyperlinks for status. Internal paths and active YouTube videos are filtered and ignored from this panel.",
    startBtn: lang === "it" ? "Avvia" : "Start",
    stopBtn: lang === "it" ? "Arresta" : "Stop",
    resetBtn: lang === "it" ? "Reimposta dati" : "Reset Data",
    scanningState: lang === "it" ? "Scansione e verifica in corso..." : "Analyzing outbound hyperlinks...",
    scannedPagesLabel: lang === "it" ? "Pagine analizzate" : "Pages Scanned",
    discoveredLinksLabel: lang === "it" ? "Hyperlinks rilevati" : "Links Discovered",
    checkedLinksLabel: lang === "it" ? "Hyperlinks verificati" : "Links Verified",
    currentUrlLabel: lang === "it" ? "Attività corrente" : "Current URL",
    healthyCount: lang === "it" ? "Hyperlinks sani" : "Healthy Outbound Links",
    healthyCountDesc: lang === "it" 
      ? "Verificati e attivi."
      : "Verified and active.",
    brokenTitle: lang === "it" ? "Hyperlinks Interrotti o Errati" : "Broken & Missing Links",
    brokenDesc: lang === "it"
      ? "Questi hyperlinks esterni restituiscono errori di rete o codici di stato di errore. Dovrebbero essere corretti o rimossi."
      : "These links returned standard error status codes or network timeouts. Consider replacing or removing them.",
    uncertainTitle: lang === "it" ? "Hyperlinks con Stati Incerti" : "Uncertain / Cloudflare Protected Links",
    uncertainDesc: lang === "it"
      ? "Hyperlinks protetti da firewall, clicca per verificare manualmente se sono visibili dal tuo browser."
      : "These URLs returned standard firewall status codes. Open directly to verify live user visibility.",
    searchPlaceholder: lang === "it" ? "Cerca hyperlink per indirizzo o pagina di origine..." : "Filter link results by URL or source page...",
    noBrokenLinks: lang === "it" ? "Nessun hyperlink interrotto trovato!" : "No typical broken links detected!",
    noUncertainLinks: lang === "it" ? "Nessun hyperlink incerto rilevato." : "No uncertain firewall paths logged.",
    pagesFoundOnLabel: lang === "it" ? "Trovato nelle seguenti pagine:" : "Encountered on the following pages:",
    statusLabel: lang === "it" ? "Stato" : "Status",
    checkingLabel: lang === "it" ? "Verifica..." : "Checking...",
    openLinkBtnTitle: lang === "it" ? "Apri nel browser" : "Verify in Browser",
    failedStateTitle: lang === "it" ? "Analisi Interrotta" : "Audit Disrupted",
    completedStateTitle: lang === "it" ? "Verifica Completata" : "Audit Conducted"
  };

  const toggleExpand = (url: string) => {
    setExpandedLinks(p => ({ ...p, [url]: !p[url] }));
  };

  // Categorize Links
  const linkStats = useMemo(() => {
    const links = displayJob.links || [];
    const healthy: HyperlinkCheck[] = [];
    const broken: HyperlinkCheck[] = [];
    const uncertain: HyperlinkCheck[] = [];
    const verifiedUncertain: HyperlinkCheck[] = [];

    links.forEach(link => {
      if (link.checking) {
        // Still checking
        return;
      }
      
      const status = link.status;
      const isUncertain = status === 403 || status === 429;
      const isVerified = isUncertain && verifiedUrls.includes(link.url);
      const isVerifiedBroken = !isUncertain && sessionVerifiedBrokenUrls.includes(link.url);
      const isHealthy = (status !== null && status >= 200 && status < 400 && !isUncertain) || isVerified || isVerifiedBroken;

      if (isHealthy) {
        healthy.push(link);
        if (isVerified) {
          verifiedUncertain.push(link);
        }
      } else if (isUncertain) {
        uncertain.push(link);
      } else {
        broken.push(link);
      }
    });

    return { healthy, broken, uncertain, verifiedUncertain, total: links.length };
  }, [displayJob, verifiedUrls, sessionVerifiedBrokenUrls]);

  // Filter links based on query
  const filteredBroken = useMemo(() => {
    if (!searchQuery.trim()) return linkStats.broken;
    const lower = searchQuery.toLowerCase();
    return linkStats.broken.filter(l => 
      l.url.toLowerCase().includes(lower) || 
      l.pagesFoundOn.some(p => p.toLowerCase().includes(lower))
    );
  }, [linkStats.broken, searchQuery]);

  const filteredUncertain = useMemo(() => {
    const listToFilter = linkStats.uncertain;

    if (!searchQuery.trim()) return listToFilter;
    const lower = searchQuery.toLowerCase();
    return listToFilter.filter(l => 
      l.url.toLowerCase().includes(lower) || 
      l.pagesFoundOn.some(p => p.toLowerCase().includes(lower))
    );
  }, [linkStats.uncertain, searchQuery]);

  const filteredVerifiedUncertain = useMemo(() => {
    const listToFilter = linkStats.verifiedUncertain;

    if (!searchQuery.trim()) return listToFilter;
    const lower = searchQuery.toLowerCase();
    return listToFilter.filter(l => 
      l.url.toLowerCase().includes(lower) || 
      l.pagesFoundOn.some(p => p.toLowerCase().includes(lower))
    );
  }, [linkStats.verifiedUncertain, searchQuery]);

  const getPageDisplayTitle = (url: string) => {
    const chrono = getChronoSortKey(url);
    if (chrono.isMatched && chrono.group === 1) {
      const prefix = url.toLowerCase().includes("/en/") ? "EN: " : url.toLowerCase().includes("/es/") ? "ES: " : "";
      return prefix + chrono.title;
    }
    
    if (chrono.group === 0) {
      if (url.toLowerCase().includes("/en/")) return "EN: Homepage";
      if (url.toLowerCase().includes("/es/")) return "ES: Homepage";
      return "Homepage";
    }

    try {
      const parsed = new URL(url);
      const decName = decodeURIComponent(parsed.pathname).replace(/\/$/, "");
      if (!decName || decName === "/" || decName === "") {
        return "Homepage";
      }
      const parts = decName.split("/").filter(Boolean);
      let lastPart = parts[parts.length - 1] || "Pagina";
      lastPart = lastPart.replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
      if (parts[0] === "en") {
        return `EN: ${lastPart}`;
      } else if (parts[0] === "es") {
        return `ES: ${lastPart}`;
      } else {
        return lastPart;
      }
    } catch (e) {
      return url;
    }
  };

  const parsedScannedPages = useMemo(() => {
    const isRunning = displayJob.status === "running";
    const visitedSet = new Set(displayJob.visitedPages || []);
    const failedSet = new Set(displayJob.failedPages || []);

    return (displayJob.scannedPages || []).map(url => {
      let status: "scanned" | "failed" | "pending" = "scanned";
      if (failedSet.has(url)) {
        status = "failed";
      } else if (isRunning && !visitedSet.has(url)) {
        status = "pending";
      }

      return {
        url,
        status,
        title: ""
      };
    }).sort((a, b) => {
      const keyA = getChronoSortKey(a.url, "");
      const keyB = getChronoSortKey(b.url, "");
      if (keyA.group !== keyB.group) {
        return keyA.group - keyB.group;
      }
      if (keyA.numberVal !== keyB.numberVal) {
        return keyA.numberVal - keyB.numberVal;
      }
      if (keyA.langIndex !== keyB.langIndex) {
        return keyA.langIndex - keyB.langIndex;
      }
      return a.url.localeCompare(b.url);
    });
  }, [displayJob.scannedPages, displayJob.failedPages, displayJob.visitedPages, displayJob.status]);

  const filteredScannedPages = useMemo(() => {
    return parsedScannedPages;
  }, [parsedScannedPages]);

  // Compute progress percent
  const progressPercent = useMemo(() => {
    if (!job) return 0;
    if (job.status === "completed") return 100;

    // Fase 1: Esplorazione delle pagine interne del sito per raccogliere i link
    const hasStartedVerifying = job.links && job.links.length > 0;
    if (!hasStartedVerifying) {
      const pagesScanned = job.pagesScanned || 0;
      const pagesDiscovered = job.pagesDiscovered || 1;
      const scanRatio = pagesScanned / Math.max(1, pagesDiscovered);
      // Distribuiamo la Fase 1 dal lo 0% al 48% di progresso complessivo
      return Math.min(48, Math.round(scanRatio * 48));
    }

    // Fase 2: Verifica dell'integrità dei singoli collegamenti esterni trovati
    const linksChecked = job.linksChecked || 0;
    const linksDiscovered = job.linksDiscovered || 1;
    const checkRatio = linksChecked / Math.max(1, linksDiscovered);
    // Distribuiamo la Fase 2 dal 48% al 100% di progresso complessivo
    return Math.min(100, 48 + Math.round(checkRatio * 52));
  }, [job, displayJob, linkStats, lang]);

  const isCopyDisabled = useMemo(() => {
    const hasData = displayJob.links && displayJob.links.length > 0;
    const isCompleted = displayJob.status === "completed" || (displayJob.status === "idle" && displayJob.restoredFromCache);
    return !(isCompleted && hasData);
  }, [displayJob]);

  const copyRichReportToClipboard = async () => {
    if (isCopyDisabled) return;
    const activeJob = displayJob;
    if (!activeJob) return;

    const dateStr = new Date().toLocaleDateString(lang === "it" ? "it-IT" : "en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    // 1. Plain Text representation (fallback and raw paste)
    let text = "";
    if (lang === "it") {
      text += `======================================================================\n`;
      text += `REPORT DI VERIFICA INTEGRITÀ COLLEGAMENTI IPERTESTUALI (HYPERLINKS)\n`;
      text += `Generato il: ${dateStr}\n`;
      text += `Sito analizzato: https://luisbacalov.com\n`;
      text += `======================================================================\n\n`;

      text += `--- STATISTICHE GENERALI ---\n`;
      text += `• Sottopagine scansionate con successo: ${(activeJob.scannedPages?.length || 0) - (activeJob.failedPages?.length || 0)} su ${activeJob.pagesDiscovered}\n`;
      text += `• Collegamenti ipertestuali univoci rilevati: ${activeJob.linksDiscovered}\n`;
      text += `• Collegamenti rotti o errati trovati: ${linkStats.broken.length}\n`;
      text += `• Collegamenti con stato incerto (es. protetti): ${linkStats.uncertain.length}\n`;
      text += `• Collegamenti sani o attivi: ${linkStats.healthy.length}\n`;
      text += `\n`;

      if (linkStats.broken.length > 0) {
        text += `======================================================================\n`;
        text += `⚠️ SEZIONE 1: COLLEGAMENTI ROTTI O ERRATI (${linkStats.broken.length})\n`;
        text += `Questi indirizzi restituiscono codici di errore o sono irraggiungibili.\n`;
        text += `======================================================================\n\n`;

        linkStats.broken.forEach((link, idx) => {
          const statusStr = link.status ? `Codice HTTP ${link.status}` : "Errore di Rete / Timeout";
          const descStr = link.statusText || link.error || "Nessun dettaglio aggiuntivo";
          text += `${idx + 1}. [URL DA SISTEMARE]: ${link.url}\n`;
          text += `   Stato: ${statusStr} (${descStr})\n`;
          text += `   Pagine del sito in cui è presente questo link:\n`;
          link.pagesFoundOn.forEach(p => {
            text += `     - ${p}\n`;
          });
          text += `\n`;
        });
      }

      if (linkStats.uncertain.length > 0) {
        text += `======================================================================\n`;
        text += `🔍 SEZIONE 2: COLLEGAMENTI CON STATO INCERTO (${linkStats.uncertain.length})\n`;
        text += `Questi indirizzi sono attivi ma potrebbero essere protetti da servizi anti-bot o richiedere autenticazione.\n`;
        text += `======================================================================\n\n`;

        linkStats.uncertain.forEach((link, idx) => {
          const statusStr = link.status ? `Codice HTTP ${link.status}` : "Verifica manuale consigliata";
          const descStr = link.statusText || "Protetto da Firewall o sistemi di sicurezza (es. Cloudflare)";
          text += `${idx + 1}. [URL DA VERIFICARE]: ${link.url}\n`;
          text += `   Stato: ${statusStr} (${descStr})\n`;
          text += `   Pagine del sito in cui è presente questo link:\n`;
          link.pagesFoundOn.forEach(p => {
            text += `     - ${p}\n`;
          });
          text += `\n`;
        });
      }
    } else {
      text += `======================================================================\n`;
      text += `HYPERLINKS INTEGRITY OUTBOUND SCAN REPORT\n`;
      text += `Generated on: ${dateStr}\n`;
      text += `Analyzed Domain: https://luisbacalov.com\n`;
      text += `======================================================================\n\n`;

      text += `--- OVERALL STATISTICS ---\n`;
      text += `• Subpages scanned successfully: ${(activeJob.scannedPages?.length || 0) - (activeJob.failedPages?.length || 0)} of ${activeJob.pagesDiscovered}\n`;
      text += `• Unique hyperlinks discovered: ${activeJob.linksDiscovered}\n`;
      text += `• Broken & missing links found: ${linkStats.broken.length}\n`;
      text += `• Uncertain / Protected firewall links: ${linkStats.uncertain.length}\n`;
      text += `• Healthy active links: ${linkStats.healthy.length}\n`;
      text += `\n`;

      if (linkStats.broken.length > 0) {
        text += `======================================================================\n`;
        text += `⚠️ SECTION 1: BROKEN & MISSING OUTBOUND LINKS (${linkStats.broken.length})\n`;
        text += `These links return error codes or are currently unreachable.\n`;
        text += `======================================================================\n\n`;

        linkStats.broken.forEach((link, idx) => {
          const statusStr = link.status ? `HTTP Status ${link.status}` : "Network Timeout / Error";
          const descStr = link.statusText || link.error || "No additional error info";
          text += `${idx + 1}. [URL TO REPAIR]: ${link.url}\n`;
          text += `   Detected State: ${statusStr} (${descStr})\n`;
          text += `   Website pages containing this link:\n`;
          link.pagesFoundOn.forEach(p => {
            text += `     - ${p}\n`;
          });
          text += `\n`;
        });
      }

      if (linkStats.uncertain.length > 0) {
        text += `======================================================================\n`;
        text += `🔍 SECTION 2: UNCERTAIN & PROTECTION FIREWALL PATHS (${linkStats.uncertain.length})\n`;
        text += `These links are likely online but are protected by anti-scraping walls.\n`;
        text += `======================================================================\n\n`;

        linkStats.uncertain.forEach((link, idx) => {
          const statusStr = link.status ? `HTTP Status ${link.status}` : "Manual check advised";
          const descStr = link.statusText || "Protected by firewall or rate limiter";
          text += `${idx + 1}. [URL TO REVIEW]: ${link.url}\n`;
          text += `   Detected State: ${statusStr} (${descStr})\n`;
          text += `   Website pages containing this link:\n`;
          link.pagesFoundOn.forEach(p => {
            text += `     - ${p}\n`;
          });
          text += `\n`;
        });
      }
    }

    // 2. Rich HTML representation for word processors (TextEdit, Word, Docs, Mail)
    let html = `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; max-width: 1000px; padding: 12px; line-height: 1.6;">`;
    
    if (lang === "it") {
      html += `<h2 style="color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 16px;">Report Verifica Integrità Collegamenti (Hyperlinks)</h2>`;
      html += `<p style="font-size: 14px; color: #64748b; margin-top: -8px; margin-bottom: 24px;">Generato il <strong>${dateStr}</strong> per il sito <strong style="color: #0f172a;">luisbacalov.com</strong></p>`;

      html += `<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 16px; border-radius: 8px; margin-bottom: 24px;">`;
      html += `<h3 style="margin-top: 0; color: #334155; font-size: 15px;">📊 Riepilogo Scansione:</h3>`;
      html += `<ul style="margin: 0; padding-left: 20px; font-size: 14px; color: #475569;">`;
      html += `<li>Pagine Scansionate con Successo: <strong>${(activeJob.scannedPages?.length || 0) - (activeJob.failedPages?.length || 0)} su ${activeJob.pagesDiscovered}</strong></li>`;
      html += `<li>Hyperlinks Rilevati: <strong>${activeJob.linksDiscovered}</strong></li>`;
      html += `<li style="color: #ef4444;">Collegamenti Rotti o Errati: <strong>${linkStats.broken.length}</strong></li>`;
      html += `<li style="color: #d97706;">Collegamenti con Stato Incerto: <strong>${linkStats.uncertain.length}</strong></li>`;
      html += `<li style="color: #10b981;">Collegamenti Sani o Attivi: <strong>${linkStats.healthy.length}</strong></li>`;
      html += `</ul>`;
      html += `</div>`;

      if (linkStats.broken.length > 0) {
        html += `<h3 style="color: #dc2626; border-bottom: 1px solid #fee2e2; padding-bottom: 6px; margin-top: 32px;">⚠️ Sezione 1: Collegamenti Rotti o Errati (${linkStats.broken.length})</h3>`;
        html += `<p style="font-size: 13px; color: #dc2626; margin-top: -8px;">Questi indirizzi restituiscono codici di errore o sono irraggiungibili.</p>`;
        
        linkStats.broken.forEach((link, idx) => {
          const statusStr = link.status ? `Codice HTTP ${link.status}` : "Errore di Rete / Timeout";
          const descStr = link.statusText || link.error || "Nessun dettaglio aggiuntivo";
          
          html += `<div style="background-color: #fff; border: 1px solid #fecaca; border-left: 5px solid #ef4444; padding: 14px; border-radius: 8px; margin-bottom: 16px;">`;
          html += `<div style="font-weight: bold; font-size: 14px;"><a href="${link.url}" target="_blank" style="color: #2563eb; text-decoration: underline;">${idx + 1}. ${link.url}</a> <span style="background-color: #fee2e2; color: #991b1b; font-size: 10px; padding: 2px 6px; border-radius: 4px; margin-left: 8px; text-transform: uppercase;">Rotto</span></div>`;
          html += `<div style="font-size: 13px; margin-top: 4px; color: #475569;">Stato rilevato: <strong style="color: #b91c1c;">${statusStr}</strong> (${descStr})</div>`;
          html += `<div style="margin-top: 8px; font-size: 12px; background-color: #fafafa; border: 1px solid #f1f5f9; padding: 8px; border-radius: 6px;">`;
          html += `<div style="font-weight: bold; color: #64748b; font-size: 11px; text-transform: uppercase; margin-bottom: 4px;">Presente in queste pagine del sito:</div>`;
          link.pagesFoundOn.forEach(p => {
            html += `<a href="${p}" target="_blank" style="color: #4f46e5; text-decoration: underline; display: block; margin-top: 2px;">• ${p}</a>`;
          });
          html += `</div>`;
          html += `</div>`;
        });
      }

      if (linkStats.uncertain.length > 0) {
        html += `<h3 style="color: #d97706; border-bottom: 1px solid #fef3c7; padding-bottom: 6px; margin-top: 32px;">🔍 Sezione 2: Collegamenti con Stato Incerto (${linkStats.uncertain.length})</h3>`;
        html += `<p style="font-size: 13px; color: #d97706; margin-top: -8px;">Collegamenti che potrebbero essere protetti da servizi di sicurezza o firewall.</p>`;
        
        linkStats.uncertain.forEach((link, idx) => {
          const statusStr = link.status ? `Codice HTTP ${link.status}` : "Verifica manuale";
          const descStr = link.statusText || "Richiesta protetta da Firewall (es. Cloudflare)";
          
          html += `<div style="background-color: #fff; border: 1px solid #fde68a; border-left: 5px solid #f59e0b; padding: 14px; border-radius: 8px; margin-bottom: 16px;">`;
          html += `<div style="font-weight: bold; font-size: 14px;"><a href="${link.url}" target="_blank" style="color: #2563eb; text-decoration: underline;">${idx + 1}. ${link.url}</a> <span style="background-color: #fef3c7; color: #92400e; font-size: 10px; padding: 2px 6px; border-radius: 4px; margin-left: 8px; text-transform: uppercase;">Stato Incerto</span></div>`;
          html += `<div style="font-size: 13px; margin-top: 4px; color: #475569;">Stato rilevato: <strong style="color: #b45309;">${statusStr}</strong> (${descStr})</div>`;
          html += `<div style="margin-top: 8px; font-size: 12px; background-color: #fafafa; border: 1px solid #f1f5f9; padding: 8px; border-radius: 6px;">`;
          html += `<div style="font-weight: bold; color: #64748b; font-size: 11px; text-transform: uppercase; margin-bottom: 4px;">Presente in queste pagine del sito:</div>`;
          link.pagesFoundOn.forEach(p => {
            html += `<a href="${p}" target="_blank" style="color: #4f46e5; text-decoration: underline; display: block; margin-top: 2px;">• ${p}</a>`;
          });
          html += `</div>`;
          html += `</div>`;
        });
      }
    } else {
      html += `<h2 style="color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 16px;">Hyperlinks Integrity Outbound Scan Report</h2>`;
      html += `<p style="font-size: 14px; color: #64748b; margin-top: -8px; margin-bottom: 24px;">Generated on <strong>${dateStr}</strong> for domain <strong style="color: #0f172a;">luisbacalov.com</strong></p>`;

      html += `<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 16px; border-radius: 8px; margin-bottom: 24px;">`;
      html += `<h3 style="margin-top: 0; color: #334155; font-size: 15px;">📊 Scan Summary:</h3>`;
      html += `<ul style="margin: 0; padding-left: 20px; font-size: 14px; color: #475569;">`;
      html += `<li>Pages Scanned Successfully: <strong>${(activeJob.scannedPages?.length || 0) - (activeJob.failedPages?.length || 0)} of ${activeJob.pagesDiscovered}</strong></li>`;
      html += `<li>Total Outbound Links Found: <strong>${activeJob.linksDiscovered}</strong></li>`;
      html += `<li style="color: #ef4444;">Broken & Missing Links: <strong>${linkStats.broken.length}</strong></li>`;
      html += `<li style="color: #d97706;">Uncertain Protected Links: <strong>${linkStats.uncertain.length}</strong></li>`;
      html += `<li style="color: #10b981;">Healthy Links: <strong>${linkStats.healthy.length}</strong></li>`;
      html += `</ul>`;
      html += `</div>`;

      if (linkStats.broken.length > 0) {
        html += `<h3 style="color: #dc2626; border-bottom: 1px solid #fee2e2; padding-bottom: 6px; margin-top: 32px;">⚠️ Section 1: Broken & Missing Links (${linkStats.broken.length})</h3>`;
        html += `<p style="font-size: 13px; color: #dc2626; margin-top: -8px;">These links return error codes or are currently unreachable.</p>`;
        
        linkStats.broken.forEach((link, idx) => {
          const statusStr = link.status ? `HTTP Status ${link.status}` : "Network Timeout / Error";
          const descStr = link.statusText || link.error || "No additional info";
          
          html += `<div style="background-color: #fff; border: 1px solid #fecaca; border-left: 5px solid #ef4444; padding: 14px; border-radius: 8px; margin-top: 12px;">`;
          html += `<div style="font-weight: bold; font-size: 14px;"><a href="${link.url}" target="_blank" style="color: #2563eb; text-decoration: underline;">${idx + 1}. ${link.url}</a> <span style="background-color: #fee2e2; color: #991b1b; font-size: 10px; padding: 2px 6px; border-radius: 4px; margin-left: 8px; text-transform: uppercase;">Broken</span></div>`;
          html += `<div style="font-size: 13px; margin-top: 4px; color: #475569;">Detected state: <strong style="color: #b91c1c;">${statusStr}</strong> (${descStr})</div>`;
          html += `<div style="margin-top: 8px; font-size: 12px; background-color: #fafafa; border: 1px solid #f1f5f9; padding: 8px; border-radius: 6px;">`;
          html += `<div style="font-weight: bold; color: #64748b; font-size: 11px; text-transform: uppercase; margin-bottom: 4px;">Found inside website pages:</div>`;
          link.pagesFoundOn.forEach(p => {
            html += `<a href="${p}" target="_blank" style="color: #4f46e5; text-decoration: underline; display: block; margin-top: 2px;">• ${p}</a>`;
          });
          html += `</div>`;
          html += `</div>`;
        });
      }

      if (linkStats.uncertain.length > 0) {
        html += `<h3 style="color: #d97706; border-bottom: 1px solid #fef3c7; padding-bottom: 6px; margin-top: 32px;">🔍 Section 2: Uncertain Protected Links (${linkStats.uncertain.length})</h3>`;
        html += `<p style="font-size: 13px; color: #d97706; margin-top: -8px;">Links protected by cloud firewalls or rate limits.</p>`;
        
        linkStats.uncertain.forEach((link, idx) => {
          const statusStr = link.status ? `HTTP Status ${link.status}` : "Manual check required";
          const descStr = link.statusText || "Protected by Firewall (e.g. Cloudflare)";
          
          html += `<div style="background-color: #fff; border: 1px solid #fde68a; border-left: 5px solid #f59e0b; padding: 14px; border-radius: 8px; margin-top: 12px;">`;
          html += `<div style="font-weight: bold; font-size: 14px;"><a href="${link.url}" target="_blank" style="color: #2563eb; text-decoration: underline;">${idx + 1}. ${link.url}</a> <span style="background-color: #fef3c7; color: #92400e; font-size: 10px; padding: 2px 6px; border-radius: 4px; margin-left: 8px; text-transform: uppercase;">Uncertain</span></div>`;
          html += `<div style="font-size: 13px; margin-top: 4px; color: #475569;">Detected state: <strong style="color: #b45309;">${statusStr}</strong> (${descStr})</div>`;
          html += `<div style="margin-top: 8px; font-size: 12px; background-color: #fafafa; border: 1px solid #f1f5f9; padding: 8px; border-radius: 6px;">`;
          html += `<div style="font-weight: bold; color: #64748b; font-size: 11px; text-transform: uppercase; margin-bottom: 4px;">Found inside website pages:</div>`;
          link.pagesFoundOn.forEach(p => {
            html += `<a href="${p}" target="_blank" style="color: #4f46e5; text-decoration: underline; display: block; margin-top: 2px;">• ${p}</a>`;
          });
          html += `</div>`;
          html += `</div>`;
        });
      }
    }

    html += `</div>`;

    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const textBlob = new Blob([text], { type: "text/plain" });
        const htmlBlob = new Blob([html], { type: "text/html" });
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": textBlob,
            "text/html": htmlBlob
          })
        ]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch (e) {
        console.error("Failed to copy report text", e);
      }
    }
  };

  const handleRetryFailedPages = async () => {
    if (!onRetryFailedPages) return;
    try {
      setIsRetrying(true);
      onRetryFailedPages();
    } catch (err) {
      console.error(err);
    } finally {
      setTimeout(() => setIsRetrying(false), 2000);
    }
  };

  const spiderProgress = (isReturning && returnProgressPercent !== null)
    ? returnProgressPercent
    : isRunning
      ? progressPercent
      : 0;

  // Align position left calculation exactly to match PancakeLane (5% to 95%)
  const leftStyle = useMemo(() => {
    if (!isRunning && !isReturning) {
      return "5%";
    }
    return `calc(${spiderProgress}% * 0.90 + 5%)`;
  }, [isRunning, isReturning, spiderProgress]);

  return (
    <div className="space-y-4 pb-10" id="hyperlinks-checker-container">
      {/* Spider crawling web tracker arena placed ABOVE the Trigger Card - Styled exactly as PancakeLane */}
      <div 
        className="w-full flex items-center relative h-12 overflow-visible select-none"
        id="spider-lane-container"
      >
        <style dangerouslySetInnerHTML={{ __html: `
          @keyframes spider-web-dangle {
            0%, 100% {
              transform: translateY(-3px) rotate(-1.5deg);
            }
            50% {
              transform: translateY(4px) rotate(2deg);
            }
          }
          .animate-spider-dangle {
            animation: spider-web-dangle 1.2s infinite ease-in-out;
          }
        `}} />
        {/* Floating spider web (highly visible, drop-shadowed, borderless) on normal background */}
        <div className="w-full h-12 flex items-center relative overflow-visible z-20" style={{ clipPath: "inset(0px -100px -100px -100px)" }}>

          <motion.div
            className="absolute top-1/2 w-8 h-8 flex items-center justify-center select-none"
            style={{
              left: leftStyle,
              y: "-50%",
              x: "-50%"
            }}
            animate={{ left: leftStyle }}
            transition={{
              type: "spring",
              stiffness: isReturning ? 45 : 85,
              damping: isReturning ? 15 : 18,
              mass: 0.9
            }}
          >
            <div className={`relative text-[20px] leading-none flex items-center justify-center w-full h-full ${(isRunning || isReturning) ? "animate-spider-dangle" : ""}`}>
              {/* Vertical natural delicate gray web hanger thread */}
              <div className="w-[0.5px] bg-gray-400 absolute bottom-full left-1/2 -translate-x-1/2 h-16" />
              <span>🕷️</span>
              {/* Floating spider web (highly visible, drop-shadowed, borderless) */}
              <div className="absolute -bottom-1.5 -left-1 text-[13px] select-none filter drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.1)]">
                🕸️
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* Centered Elongated Trigger Card - Max-width constraint removed to perfectly match full-width of Video Section Trigger Card */}
      <div className="bg-slate-50/70 border border-gray-200/80 rounded-xl p-3.5 shadow-3xs">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          
          {/* 1. Play / Stop Button wrapper - min-width aligned to 120px, visual twin of Video Section Button */}
          <div className="flex-1 min-w-[120px]">
            {job && job.status === "running" ? (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onStop(); }}
                style={{
                  backgroundImage: "linear-gradient(to bottom, #FF4D42, #E02E24)",
                  borderColor: "#C9231A",
                  borderBottomColor: "#A81A12",
                }}
                className="w-full h-[28px] flex items-center justify-center space-x-1.5 text-white text-[10.5px] uppercase tracking-wider py-1.5 px-3 rounded-md font-sans font-bold transition-all active:scale-[0.98] cursor-pointer shadow-3xs border hover:brightness-105 active:brightness-95 hover:shadow-2xs"
              >
                <StopCircle className="w-3 h-3 text-white mr-0.5 animate-pulse" />
                <span>{t.stopBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                id="start-hyperlink-btn"
                disabled={isOtherScanRunning}
                onClick={(e) => { 
                  if (isOtherScanRunning) return;
                  e.stopPropagation(); 
                  onStart(); 
                }}
                style={
                  isOtherScanRunning
                    ? {
                        backgroundImage: "linear-gradient(to bottom, #D1D5DB, #9CA3AF)",
                        borderColor: "#9CA3AF",
                        borderBottomColor: "#6B7280",
                      }
                    : {
                        backgroundImage: "linear-gradient(to bottom, #252529, #0C0C0D)",
                        borderColor: "#18181A",
                        borderBottomColor: "#070708",
                      }
                }
                className={`w-full h-[28px] flex items-center justify-center space-x-1.5 text-[10.5px] uppercase tracking-wider py-1.5 px-3 rounded-md font-sans font-bold transition-all border ${
                  isOtherScanRunning
                    ? "text-[#374151] cursor-not-allowed opacity-90"
                    : "text-[#FAFAFA] active:scale-[0.98] shadow-3xs hover:brightness-105 active:brightness-95 hover:shadow-2xs cursor-pointer"
                }`}
              >
                <Play className={`w-3 h-3 mr-0.5 ${isOtherScanRunning ? "text-[#374151]" : "text-[#FAFAFA] fill-white/20"}`} />
                <span>{t.startBtn}</span>
              </button>
            )}
          </div>

          {/* 2. Copia Rapporto Button - placed directly next to Start/Stop, visual twin of Video Section Copy Button */}
          <button
            type="button"
            id="copy-hyperlinks-report-btn"
            disabled={isCopyDisabled}
            onClick={copyRichReportToClipboard}
            className={`flex items-center justify-center h-[28px] w-[28px] rounded-md border shadow-3xs transition-all duration-200 select-none ${
              isCopyDisabled
                ? "bg-[#fafafa] text-gray-400 opacity-55 cursor-not-allowed border-gray-150"
                : "bg-white hover:bg-gray-50 text-gray-500 hover:text-gray-800 border-gray-200 cursor-pointer hover:border-gray-300 active:scale-[0.98]"
            }`}
            title={
              isCopyDisabled 
                ? (lang === "it" ? "Il rapporto sarà disponibile al completamento della scansione" : "The report will be available once the scan is complete")
                : (lang === "it" ? "Copia il report completo negli appunti del computer" : "Copy the complete report to your computer's clipboard")
            }
          >
            <Copy size={11} className={copied ? "text-emerald-500 animate-pulse" : isCopyDisabled ? "text-gray-400" : "text-gray-500"} />
          </button>

          {/* New Reset Button (only icon) - placed between Copy and Timer, identical style to the Video section */}
          <button
            type="button"
            disabled={isRunning}
            onClick={() => {
              setDismissedFailedAlert(true);
              setIsReturning(false);
              setReturnProgressPercent(null);
              onClear();
            }}
            className={`flex items-center justify-center p-1.5 rounded-md transition-all border shadow-3xs h-[28px] w-[28px] shrink-0 ${
              isRunning 
                ? "bg-gray-100 border-gray-150 text-gray-300 cursor-not-allowed opacity-50" 
                : "bg-white hover:bg-gray-50 text-gray-500 hover:text-gray-800 border-gray-200 cursor-pointer active:scale-[0.98]"
            }`}
            title={lang === "it" ? "Reimposta stato" : "Reset state"}
          >
            <RefreshCw size={13} className={isRunning ? "" : "hover:rotate-45 transition-transform"} />
          </button>

          {/* 3. Timer (always visible, showing clock format, identical to the Video section style/behavior) */}
          <div className="flex items-center space-x-1.5 bg-[#F3F3F5]/85 border border-gray-200 px-3 py-0.5 rounded-full shadow-2xs select-none shrink-0 font-sans h-[28px]">
            <Timer className="w-3 h-3 text-[#555558]" />
            <span className="text-[#1a1a1a] font-bold font-mono tracking-tight tabular-nums text-[10.5px]">
              {formatTime(elapsed || 0)}
            </span>
          </div>

        </div>

      </div>

      {/* Real-time status bar */}
      {(() => {
        const isJobRunning = job && job.status === "running";
        const isJobFailed = displayJob.status === "failed";
        const isUserStopped = isJobFailed && (
          displayJob.error === "USER_STOPPED" || 
          displayJob.error?.includes("arrestata dall'utente") || 
          displayJob.error?.includes("interrotta dall'utente") ||
          displayJob.error?.includes("stopped by the user")
        );
        const isFailedConnection = isJobFailed && !isUserStopped;
        const isCompleted = displayJob.status === "completed" || (displayJob.status === "idle" && displayJob.restoredFromCache);
        
        const progressRatio = (isJobFailed || displayJob.status === "idle") ? 0 : progressPercent;
        
        return (
          <div className="bg-[#ffffff] border border-[#1a1a1a]/10 rounded-sm py-2.5 px-4 shadow-xs font-sans">
            <div className="flex flex-row items-center justify-between gap-4 mb-2.5 w-full font-sans">
              <div className="min-w-0 flex-1">
                <h3 className="text-xs font-sans font-bold uppercase tracking-[0.15em] text-[#1a1a1a] flex items-center gap-2">
                  {isJobRunning ? (
                    <>
                      <span className="relative flex h-2.5 w-2.5 font-sans">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600 font-sans"></span>
                      </span>
                      <span>{lang === "it" ? "SCANSIONE IN CORSO" : "SCANNING IN PROGRESS"}</span>
                    </>
                  ) : isUserStopped ? (
                    <>
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 font-sans" />
                      <span className="text-amber-700 font-sans font-bold">{lang === "it" ? "Scansione interrotta dall'utente" : "Scan stopped by user"}</span>
                    </>
                  ) : isFailedConnection ? (
                    <>
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse font-sans" />
                      <span className="text-rose-700 font-sans font-bold">{lang === "it" ? "Scansione interrotta — Connessione persa" : "Scan interrupted — Connection lost"}</span>
                    </>
                  ) : isCompleted ? (
                    <>
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 font-sans" />
                      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-sans">
                        <span>
                          {displayJob.restoredFromCache 
                            ? (lang === "it" ? "REPORT CARICATO" : "REPORT LOADED") 
                            : (lang === "it" ? "SCANSIONE COMPLETATA" : "SCAN COMPLETED")}
                        </span>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="w-2.5 h-2.5 rounded-full bg-gray-400 font-sans" />
                      <span>{lang === "it" ? "IN ATTESA" : "STANDBY"}</span>
                    </>
                  )}
                </h3>
                {isJobRunning && job?.currentUrl && (
                  <p className="text-xs font-mono text-gray-500 mt-1 pb-1 border-b border-transparent truncate max-w-full sm:max-w-[320px] md:max-w-[420px] lg:max-w-[550px]" title={job.currentUrl}>
                    {lang === "it" ? "Stato" : "Cursor"}: <span className="text-[#1a1a1a] font-medium font-sans">{job.currentUrl}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Custom loading bar with brand black/gold finish */}
            <div className="w-full h-1.5 bg-[#fcfaf7] rounded-none overflow-hidden border border-[#1a1a1a]/10">
              <div
                className="h-full bg-[#1a1a1a] transition-all duration-500 ease-out"
                style={{ width: `${progressRatio}%` }}
              />
            </div>
          </div>
        );
      })()}

      <div className="space-y-6 animate-in fade-in duration-300">
          
          {displayJob.status !== "running" && displayJob.restoredFromCache && !dismissedRestoredAlert && (() => {
            const { date, time } = getFormattedDateTime(displayJob.endTime || displayJob.startTime);
            return (
              <div className="bg-amber-50/90 border border-amber-200/80 rounded-2xl p-4 flex items-start justify-between gap-4 animate-in fade-in duration-200 w-full text-left shadow-3xs">
                <div className="flex items-start space-x-3">
                  <div className="p-2 bg-amber-100 text-amber-800 rounded-lg mt-0.5 shrink-0">
                    <History size={16} className="stroke-[2.2]" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xs font-sans font-extrabold text-[#78350f]">
                      {lang === "it" ? "Dati dell'ultima scansione completata ripristinati" : "Last Completed Scan Restored"}
                    </h3>
                    <p className="text-[11px] text-[#92400e] leading-relaxed font-sans max-w-xl">
                      {lang === "it" ? (
                        <>
                          L'ultima scansione avviata è stata interrotta o non è stata completata a causa di un'interruzione.
                          <br />
                          Sono stati ripristinati i dati dell’ultima scansione completata il <span className="font-extrabold text-[#78350f]">{date}</span> alle <span className="font-extrabold text-[#78350f]">{time}</span>.
                        </>
                      ) : (
                        <>
                          The last started scan was cancelled or interrupted.
                          <br />
                          Results from the last fully completed scan on <span className="font-extrabold text-[#78350f]">{date}</span> at <span className="font-extrabold text-[#78350f]">{time}</span> have been successfully restored.
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <button 
                  type="button"
                  onClick={() => {
                    setDismissedRestoredAlert(true);
                    setIsReturning(false);
                    setReturnProgressPercent(null);
                    onClear();
                  }}
                  className="text-[#78350f] hover:text-[#451a03] transition-colors p-1 hover:bg-amber-100/55 rounded-md select-none shrink-0 cursor-pointer"
                  title={lang === "it" ? "Chiudi" : "Close"}
                >
                  <X size={15} className="stroke-[2.2]" />
                </button>
              </div>
            );
          })()}
          
          {/* Unified Summary Cards (4 box macOS styling) */}
          {(() => {
            const pagesScannedCount = displayJob.pagesScanned ?? 0;
            const pagesDiscoveredCount = displayJob.pagesDiscovered ?? 0;
            const linksDiscoveredCount = displayJob.linksDiscovered ?? 0;
            const brokenLinksCount = linkStats.broken.length;
            const uncertainLinksCount = linkStats.uncertain.length;

            return (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 w-full text-left">
                {/* Box 1: Pagine scansionate */}
                <div 
                  onClick={() => handleScrollToPanel("hyperlinks-scanned-pages-panel-wrapper", () => { setScannedPagesExpanded(true); sessionScannedPagesExpanded = true; })}
                  role="button"
                  tabIndex={0}
                  className="bg-white border border-[#1a1a1a]/15 rounded-sm py-3.5 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:shadow-xs flex flex-col justify-between group hover:border-[#b49e7a] hover:bg-[#faf9f6]/30 transition-all duration-300 cursor-pointer focus:outline-none select-none"
                  title={lang === "it" ? "Scorri al registro delle pagine scansionate" : "Scroll to the scanned pages log"}
                >
                  <div>
                    <span className="block text-[9.5px] font-sans tracking-[0.22em] text-[#b49e7a] group-hover:text-amber-800 font-extrabold uppercase transition-colors">
                      {lang === "it" ? "Pagine scansionate" : "Pages Scanned"}
                    </span>
                    <div className="flex items-baseline space-x-2 mt-1.5">
                      <span className="text-3xl sm:text-[34px] tracking-tight font-serif font-light text-gray-900 group-hover:italic group-hover:text-amber-950 transition-all duration-305">
                        {pagesScannedCount}
                      </span>
                      <span className="text-xs font-mono text-gray-400">/ {pagesDiscoveredCount}</span>
                    </div>
                  </div>
                </div>

                {/* Box 2: Hyperlinks rilevati */}
                <div 
                  className="bg-white border border-[#1a1a1a]/15 rounded-sm py-3.5 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] flex flex-col justify-between select-none"
                >
                  <div>
                    <span className="block text-[9.5px] font-sans tracking-[0.22em] text-[#b49e7a] font-extrabold uppercase select-none">
                      {lang === "it" ? "Hyperlinks rilevati" : "Hyperlinks Detected"}
                    </span>
                    <div className="flex items-baseline space-x-2 mt-1.5">
                      <span className="text-3xl sm:text-[34px] tracking-tight font-serif font-light text-gray-900">
                        {linksDiscoveredCount}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Box 3: Hyperlinks interrotti */}
                <div 
                  onClick={() => {
                    setStatusFilter("broken");
                    handleScrollToPanel("hyperlinks-broken-panel-wrapper", () => { setBrokenExpanded(true); sessionBrokenExpanded = true; });
                  }}
                  role="button"
                  tabIndex={0}
                  className={`bg-white border rounded-sm py-3.5 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:shadow-xs flex flex-col justify-between group transition-all duration-300 cursor-pointer focus:outline-none select-none ${
                    brokenLinksCount > 0 
                      ? "border-red-400 hover:border-red-600 hover:bg-rose-50/5" 
                      : "border-[#1a1a1a]/15 hover:border-[#b49e7a] hover:bg-[#faf9f6]/30"
                  }`}
                  title={lang === "it" ? "Visualizza gli hyperlinks interrotti" : "Show broken hyperlinks"}
                >
                  <div>
                    <span className={`block text-[9.5px] font-sans tracking-[0.22em] font-extrabold uppercase transition-colors ${
                      brokenLinksCount > 0 ? "text-red-700/90 group-hover:text-red-800" : "text-[#b49e7a] group-hover:text-amber-800"
                    }`}>
                      {lang === "it" ? "Hyperlinks interrotti" : "Broken Hyperlinks"}
                    </span>
                    <div className="flex items-baseline space-x-2 mt-1.5">
                      <span className={`text-3xl sm:text-[34px] tracking-tight font-serif font-light transition-all duration-305 group-hover:italic ${
                        brokenLinksCount > 0 ? "text-[#ef4444] font-semibold" : "text-gray-900 group-hover:text-amber-950"
                      }`}>
                        {brokenLinksCount}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Box 4: Hyperlinks incerti */}
                <div 
                  onClick={() => {
                    setStatusFilter("uncertain");
                    handleScrollToPanel("hyperlinks-uncertain-panel-wrapper", () => { setUncertainExpanded(true); sessionUncertainExpanded = true; });
                  }}
                  role="button"
                  tabIndex={0}
                  className={`bg-white border rounded-sm py-3.5 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:shadow-xs flex flex-col justify-between group transition-all duration-300 cursor-pointer focus:outline-none select-none ${
                    uncertainLinksCount > 0 
                      ? "border-[#f97316]/50 hover:border-[#f97316] hover:bg-[#f97316]/5" 
                      : "border-[#1a1a1a]/15 hover:border-[#b49e7a] hover:bg-[#faf9f6]/30"
                  }`}
                  title={lang === "it" ? "Visualizza gli hyperlinks incerti" : "Show uncertain hyperlinks"}
                >
                  <div>
                    <span className={`block text-[9.5px] font-sans tracking-[0.22em] font-extrabold uppercase transition-colors ${
                      uncertainLinksCount > 0 ? "text-amber-700/90 group-hover:text-amber-800" : "text-[#b49e7a] group-hover:text-amber-800"
                    }`}>
                      {lang === "it" ? "Hyperlinks incerti" : "Uncertain Hyperlinks"}
                    </span>
                    <div className="flex items-baseline space-x-2 mt-1.5">
                      <span className={`text-3xl sm:text-[34px] tracking-tight font-serif font-light transition-all duration-305 group-hover:italic ${
                        uncertainLinksCount > 0 ? "text-[#f97316] font-semibold" : "text-gray-900 group-hover:text-amber-950"
                      }`}>
                        {uncertainLinksCount}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Warning Banner and Force Retry Button if there are failed pages */}
          {displayJob.status !== "running" && displayJob.status !== "failed" && displayJob.failedPages && displayJob.failedPages.length > 0 && onRetryFailedPages && (
            <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in duration-200 w-full text-left">
              <div className="flex items-start space-x-4">
                <div className="p-2.5 bg-amber-100 text-amber-800 rounded-xl mt-0.5 shrink-0">
                  <AlertCircle size={21} className="stroke-[2.2]" />
                </div>
                <div className="space-y-1 w-full text-left">
                  <h3 className="text-sm font-sans font-extrabold text-[#744210]">
                    {lang === "it" ? "Pagine non Raggiunte (Timeout o Rete)" : "Connection Errors / Timeout Logged"}
                  </h3>
                  <p className="text-xs text-amber-800/90 leading-relaxed max-w-xl font-sans">
                    {lang === "it" 
                      ? `Durante l'analisi del sito, ${displayJob.failedPages.length} pagine interne non sono state caricate correttamente. Di conseguenza, gli hyperlinks su quelle pagine non sono stati estratti.`
                      : `During site crawl, ${displayJob.failedPages.length} internal pages could not be reached. Outbound links on those specific paths were not parsed.`}
                  </p>
                  <div className="pt-2 flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                    {displayJob.failedPages.map((p) => (
                      <span key={p} className="px-1.5 py-0.5 bg-[#fff8e1]/65 rounded text-[9px] font-mono text-[#5d4037] break-all select-all border border-[#ffe082]">
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              
              <button
                type="button"
                id="hyperlink-force-reload-btn"
                onClick={handleRetryFailedPages}
                disabled={isRetrying}
                className="self-start sm:self-center flex items-center space-x-1.5 px-4 py-2.5 bg-[#d69e2e] hover:bg-amber-700 disabled:bg-amber-300 text-white font-sans font-bold rounded-xl text-xs cursor-pointer select-none shadow-3xs transition-all active:scale-98 shrink-0 hover:shadow-2xs active:shadow-3xs focus:outline-none"
              >
                <RefreshCw size={13} className={isRetrying ? "animate-spin" : ""} />
                <span>{lang === "it" ? "Forza ricarica" : "Force Reload"}</span>
              </button>
            </div>
          )}

          {/* Detailed Lists Stack - Rigid Vertical Column layout aligned to Video Tab behavior */}
          <div className="flex flex-col gap-6" id="hyperlinks-results-lists-stack">
            
            {/* 1. Broken / Errors column */}
            {(statusFilter === "all" || statusFilter === "broken" || jobStatus === "running") && (
              <div className="bg-rose-50/5 border border-rose-200/25 rounded-2xl overflow-hidden shadow-3xs flex flex-col" id="hyperlinks-broken-panel-wrapper">
              <div 
                className="px-6 py-4 bg-rose-100/25 border-b border-rose-200/25 flex items-center justify-between cursor-pointer hover:bg-rose-100/45 transition-colors select-none"
                onClick={() => {
                  const val = !brokenExpanded;
                  setBrokenExpanded(val);
                  sessionBrokenExpanded = val;
                }}
              >
                <div className="flex items-center">
                  <h3 className="text-base font-sans font-semibold tracking-tight text-rose-950">
                    {t.brokenTitle}
                  </h3>
                </div>
                <div className="p-1 text-gray-400 hover:text-gray-600 shrink-0">
                  {brokenExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
              </div>

              {brokenExpanded && (
                filteredBroken.length === 0 ? (
                  <div className="p-8 text-center text-gray-400 text-xs">
                    <CheckCircle2 size={18} className="mx-auto text-emerald-500 mb-2" />
                    {t.noBrokenLinks}
                  </div>
                ) : (
                  <>
                    <div 
                      className="divide-y divide-gray-300 overflow-y-auto"
                      style={{ maxHeight: `${brokenMaxHeight}px` }}
                    >
                      {filteredBroken.map((link, idx) => {
                        const isEven = idx % 2 === 0;
                        return (
                          <div 
                            key={link.url} 
                            className={`p-4 sm:p-5 text-sm space-y-3 ${
                              isEven 
                                ? "bg-white" 
                                : "bg-rose-50/12"
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-start justify-between gap-4">
                              <div className="min-w-0 flex-1 space-y-2">
                                <p className="font-mono text-rose-950 font-semibold text-xs select-all break-all line-clamp-2 hover:line-clamp-none transition-all" title={link.url}>
                                  {link.url}
                                </p>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-sans font-semibold bg-[#FDF2F2] text-[#B91C1C] border border-[#FBD5D5] shadow-2xs select-none">
                                    <AlertTriangle size={11} className="text-[#B91C1C]" />
                                    <span>{link.status ? `${t.statusLabel} ${link.status}` : (lang === "it" ? "Errore Rete" : "Network Error")}</span>
                                  </span>
                                  {link.statusText && (
                                    <span className="text-xs text-rose-600 font-semibold">{link.statusText}</span>
                                  )}
                                  {link.error && (
                                    <span className="text-xs text-rose-600 break-words whitespace-normal">{link.error}</span>
                                  )}
                                </div>

                                {/* Clickable site pages where this link is located */}
                                <div className="pt-0.5">
                                  <span className="text-[10.5px] font-sans font-bold text-gray-400 block mb-1">
                                    {lang === "it" ? "Trovato su:" : "Encountered on Page:"}
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {link.pagesFoundOn.map((p) => {
                                      let pageLabel = p;
                                      try {
                                        const parsed = new URL(p);
                                        let decName = decodeURIComponent(parsed.pathname).replace(/\/$/, "");
                                        if (!decName || decName === "/" || decName === "/it") {
                                          pageLabel = "Homepage";
                                        } else {
                                          const parts = decName.split("/").filter(Boolean);
                                          let lastPart = parts[parts.length - 1] || "Pagina";
                                          lastPart = lastPart.replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
                                          if (parts[0] === "en") {
                                            pageLabel = `EN: ${lastPart}`;
                                          } else if (parts[0] === "es") {
                                            pageLabel = `ES: ${lastPart}`;
                                          } else {
                                            pageLabel = lastPart;
                                          }
                                        }
                                      } catch (err) {}
                                      return (
                                        <a
                                          key={p}
                                          href={p}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="inline-flex items-center gap-1 px-2.5 py-1 font-sans font-medium text-xs bg-[#fbfbfa] hover:bg-[#f6f5f3] text-[#554e45] hover:text-[#1c1a17] border border-gray-150 hover:border-gray-300 rounded transition-all shadow-3xs"
                                          title={p}
                                        >
                                          <span>{pageLabel}</span>
                                          <ExternalLink size={9.5} className="text-gray-400" />
                                        </a>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>

                              <div className="shrink-0 pt-0.5 flex flex-row items-center gap-1.5 font-sans self-end sm:self-start justify-end">
                                {/* Toggle "Verificato online" checkmark button */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSessionVerifiedBrokenUrls(prev => {
                                      return prev.includes(link.url)
                                        ? prev.filter(u => u !== link.url)
                                        : [...prev, link.url];
                                    });
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-sans font-bold rounded-lg border transition-all shadow-3xs cursor-pointer bg-white hover:bg-gray-50 text-gray-700 border-gray-200 active:bg-gray-100 whitespace-nowrap"
                                  title={lang === "it" ? "Segna come verificato online per questa sessione" : "Mark as verified online for this session"}
                                >
                                  <Check size={12} className="text-gray-555 stroke-[2px]" />
                                  <span>{lang === "it" ? "Verificato online" : "Verified online"}</span>
                                </button>

                                <a
                                  href={link.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex p-2 text-rose-700 hover:text-rose-900 bg-rose-50/40 hover:bg-rose-100/60 border border-rose-200/50 hover:border-rose-300 rounded-lg transition-all shadow-3xs"
                                  title={t.openLinkBtnTitle}
                                >
                                  <ExternalLink size={14} />
                                </a>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {/* Handle di trascinamento per altezza */}
                    <div 
                      onMouseDown={handleBrokenMouseDown}
                      className="border-t border-gray-100 h-2.5 w-full cursor-ns-resize flex items-center justify-center bg-gray-50/40 hover:bg-gray-100/60 transition-all group select-none shrink-0"
                      title={lang === "it" ? "Trascina qui per allungare o accorciare la finestra" : "Drag here to resize window height"}
                    >
                      <div className="w-14 h-1 bg-gray-300 rounded-full group-hover:bg-gray-450 group-active:bg-gray-500 transition-colors" />
                    </div>
                  </>
                )
              )}
            </div>
            )}

            {/* 2. Uncertain / Protected firewall paths column */}
            {(statusFilter === "all" || statusFilter === "uncertain" || jobStatus === "running") && (
              <div className="bg-amber-50/8 border border-amber-200/30 rounded-2xl overflow-hidden shadow-3xs font-sans flex flex-col" id="hyperlinks-uncertain-panel-wrapper">
              <div 
                className="px-6 py-4 bg-amber-100/25 border-b border-amber-200/30 flex items-center justify-between cursor-pointer hover:bg-amber-100/45 transition-colors select-none"
                onClick={() => {
                  const val = !uncertainExpanded;
                  setUncertainExpanded(val);
                  sessionUncertainExpanded = val;
                }}
              >
                <div className="flex items-center flex-wrap gap-2.5">
                  <h3 className="text-base font-sans font-semibold tracking-tight text-amber-950">
                    {t.uncertainTitle}
                  </h3>
                </div>
                <div className="p-1 text-gray-400 hover:text-gray-600 shrink-0">
                  {uncertainExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
              </div>

              {uncertainExpanded && (
                <>
                  <AnimatePresence>
                    {lastVerifiedUrl && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="bg-emerald-50/70 border-b border-emerald-150/45 px-4.5 py-2.5 flex items-center justify-between gap-3 text-xs font-sans overflow-hidden shrink-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 size={13.5} className="text-emerald-600 shrink-0" />
                          <span className="text-emerald-950 font-medium truncate">
                            {lang === "it"
                              ? "Hyperlink Verificato!"
                              : "Link marked as Verified!"}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={undoLastVerification}
                            className="font-bold text-emerald-700 hover:text-emerald-950 underline decoration-[1.5px] cursor-pointer transition-colors"
                          >
                            {lang === "it" ? "Annulla" : "Undo"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setLastVerifiedUrl(null)}
                            className="text-emerald-500 hover:text-emerald-800 transition-colors cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {verifiedUrls.length > 0 && (
                    <div className="px-4.5 py-2.5 bg-amber-50/30 border-b border-gray-100 flex items-center justify-between gap-3 text-xs font-sans shrink-0 animate-in fade-in duration-200">
                      <div className="flex items-center gap-2 text-amber-950 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                        <span>
                          {lang === "it"
                            ? `${verifiedUrls.length} link registrati nella Whitelist`
                            : `${verifiedUrls.length} links registered in Whitelist`}
                        </span>
                      </div>
                      <div className="flex items-center shrink-0">
                        {!showResetConfirm ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowResetConfirm(true);
                            }}
                            className="text-[10px] sm:text-[10.5px] font-sans font-bold uppercase tracking-wider text-amber-800 hover:text-amber-950 bg-amber-100/80 hover:bg-amber-150 border border-amber-200/60 px-2.5 py-0.5 rounded transition-all cursor-pointer select-none active:scale-95 shadow-3xs"
                          >
                            {lang === "it" ? "Azzera whitelist" : "Reset Whitelist"}
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5 animate-in fade-in zoom-in-95 duration-150">
                            <span className="text-[10px] text-amber-8/80 italic font-medium">
                              {lang === "it" ? "Sicuro?" : "Sure?"}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setVerifiedUrls([]);
                                setLastVerifiedUrl(null);
                                setShowResetConfirm(false);
                                if (undoTimeoutRef.current) {
                                  clearTimeout(undoTimeoutRef.current);
                                }
                                try {
                                  safeStorage.setItem("bacalov-hyperlinks-verified-online", "[]");
                                } catch (err) {
                                  console.error(err);
                                }
                              }}
                              className="text-[10px] sm:text-[10.5px] font-sans font-bold uppercase tracking-wider text-white bg-rose-500 hover:bg-rose-600 px-2.5 py-0.5 rounded transition-all cursor-pointer select-none shadow-3xs active:scale-95"
                            >
                              {lang === "it" ? "Sì, azzera" : "Yes, reset"}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowResetConfirm(false);
                              }}
                              className="text-[10px] sm:text-[10.5px] font-sans font-semibold text-gray-500 bg-gray-100 hover:bg-gray-200 border border-gray-300/45 px-2.5 py-0.5 rounded transition-all cursor-pointer select-none active:scale-95"
                            >
                              {lang === "it" ? "Annulla" : "Cancel"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {filteredUncertain.length === 0 ? (
                    <div className="p-8 text-center text-gray-400 text-xs">
                      <CheckCircle2 size={18} className="mx-auto text-emerald-500 mb-2" />
                      {t.noUncertainLinks}
                    </div>
                  ) : (
                    <>
                      {/* Active uncertain links list section (new links) */}
                      {filteredUncertain.length === 0 ? (
                        <div className="p-6 text-center text-gray-400 text-xs border-b border-gray-100 bg-gray-50/10 italic">
                          {lang === "it" ? "Nessun nuovo hyperlink incerto da verificare" : "No active uncertain links to verify"}
                        </div>
                      ) : (
                        <div 
                          className="divide-y divide-gray-300 overflow-y-auto"
                          style={{ maxHeight: `${uncertainMaxHeight}px` }}
                        >
                          {filteredUncertain.map((link, idx) => {
                            const isVerified = false;
                            const isEven = idx % 2 === 0;
                            return (
                              <div 
                                key={link.url} 
                                className={`p-4 sm:p-5 text-sm space-y-3 ${
                                  isEven 
                                    ? "bg-white" 
                                    : "bg-amber-50/45"
                                }`}
                              >
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-start justify-between gap-4">
                                  <div className="min-w-0 flex-1 space-y-2 font-sans">
                                    <p className="font-mono text-amber-950 font-semibold text-xs select-all break-all line-clamp-2 hover:line-clamp-none transition-all" title={link.url}>
                                      {link.url}
                                    </p>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-sans font-semibold bg-[#FCF2E6] text-[#A05E03] border border-[#F3DFCA] shadow-2xs select-none">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#EA580C] animate-pulse" />
                                        <span>{link.status ? `${t.statusLabel} ${link.status}` : (lang === "it" ? "Incerto" : "Uncertain")}</span>
                                      </span>
                                      {link.statusText && (
                                        <span className="text-xs text-amber-600 font-semibold">{link.statusText}</span>
                                      )}
                                      <span className="text-[11px] text-amber-600 font-medium">
                                        {lang === "it" ? "Tracciato Sicuro / CDN" : "CDN / Firewall Protection"}
                                      </span>
                                    </div>

                                    {/* Clickable site pages where this link is located */}
                                    <div className="pt-0.5">
                                      <span className="text-[10.5px] font-sans font-bold text-gray-400 block mb-1">
                                        {lang === "it" ? "Trovato su:" : "Encountered on Page:"}
                                      </span>
                                      <div className="flex flex-wrap gap-1">
                                        {link.pagesFoundOn.map((p) => {
                                          let pageLabel = p;
                                          try {
                                            const parsed = new URL(p);
                                            let decName = decodeURIComponent(parsed.pathname).replace(/\/$/, "");
                                            if (!decName || decName === "/" || decName === "/it") {
                                              pageLabel = "Homepage";
                                            } else {
                                              const parts = decName.split("/").filter(Boolean);
                                              let lastPart = parts[parts.length - 1] || "Pagina";
                                              lastPart = lastPart.replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
                                              if (parts[0] === "en") {
                                                pageLabel = `EN: ${lastPart}`;
                                              } else if (parts[0] === "es") {
                                                pageLabel = `ES: ${lastPart}`;
                                              } else {
                                                pageLabel = lastPart;
                                              }
                                            }
                                          } catch (err) {}
                                          return (
                                            <a
                                              key={p}
                                              href={p}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="inline-flex items-center gap-1 px-2.5 py-1 font-sans font-medium text-xs bg-[#fbfbfa] hover:bg-[#f6f5f3] text-[#554e45] hover:text-[#1c1a17] border border-gray-150 hover:border-gray-300 rounded transition-all shadow-3xs"
                                              title={p}
                                            >
                                              <span>{pageLabel}</span>
                                              <ExternalLink size={9.5} className="text-gray-400" />
                                            </a>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="shrink-0 pt-0.5 flex flex-row items-center gap-1.5 font-sans self-end sm:self-start justify-end">
                                    {/* Toggle "Verificato online" checkmark button */}
                                    <button
                                      type="button"
                                      onClick={() => toggleVerifyUrl(link.url)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-sans font-bold rounded-lg border transition-all shadow-3xs cursor-pointer bg-white hover:bg-gray-50 text-gray-700 border-gray-200 active:bg-gray-100 whitespace-nowrap"
                                      title={lang === "it" ? "Segna come verificato online per escluderlo dai prossimi report" : "Mark as verified online to exclude from future scans"}
                                    >
                                      <Check size={12} className="text-gray-550 stroke-[2px]" />
                                      <span>{lang === "it" ? "Verificato online" : "Verified online"}</span>
                                    </button>

                                    <a
                                      href={link.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex p-2 text-amber-700 hover:text-amber-900 bg-amber-50/40 hover:bg-amber-100/60 border border-amber-200/50 hover:border-amber-300 rounded-lg transition-all shadow-3xs"
                                      title={t.openLinkBtnTitle}
                                    >
                                      <ExternalLink size={14} />
                                    </a>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}



                      {/* Handle di trascinamento per altezza */}
                      <div 
                        onMouseDown={handleUncertainMouseDown}
                        className="border-t border-gray-100 h-2.5 w-full cursor-ns-resize flex items-center justify-center bg-gray-50/40 hover:bg-gray-100/60 transition-all group select-none shrink-0"
                        title={lang === "it" ? "Trascina qui per allungare o accorciare la finestra" : "Drag here to resize window height"}
                      >
                        <div className="w-14 h-1 bg-gray-300 rounded-full group-hover:bg-gray-450 group-active:bg-gray-500 transition-colors" />
                      </div>
                    </>
                  )}

                  {/* Desktop actions for Mac/Win desktop apps */}
                  {(isMacApp || isWinApp) && (
                    <div className="p-4 bg-amber-50/20 border-t border-gray-100 flex flex-col gap-3 shrink-0 text-left">
                      <div className="space-y-1">
                        <span className="text-[11px] font-sans text-gray-500 select-none leading-normal block">
                          {lang === "it" 
                            ? "I file della whitelist (hyperlinks-verified-online.json) vengono salvati in questa cartella:" 
                            : "The whitelist files (hyperlinks-verified-online.json) are saved in this folder:"}
                        </span>
                        <div className="font-mono text-[9.5px] break-all bg-white border border-gray-150 px-2 py-1.5 rounded-md text-gray-700 select-all leading-normal max-h-16 overflow-y-auto">
                          {snapshotsDirInfo ? snapshotsDirInfo.customDir : (lang === "it" ? "Caricamento percorso..." : "Loading path...")}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSelectSnapshotsDirectory}
                            disabled={isUpdatingDir}
                            className="px-2.5 py-1 text-[10px] bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold rounded-md shadow-3xs transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50"
                          >
                            {isUpdatingDir 
                              ? (lang === "it" ? "Modifica in corso..." : "Updating...") 
                              : (lang === "it" ? "Scegli un'altra cartella..." : "Scegli un'altra cartella...")}
                          </button>
                          
                          {snapshotsDirInfo?.isCustom && (
                            <button
                              type="button"
                              onClick={handleResetSnapshotsDirectory}
                              disabled={isUpdatingDir}
                              className="px-2.5 py-1 text-[10px] text-gray-500 hover:text-gray-700 font-bold transition-all hover:bg-gray-100 rounded-md cursor-pointer disabled:opacity-50 border border-gray-200"
                            >
                              {lang === "it" ? "Ripristina predefinita" : "Reset to default"}
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await apiClient.system.openFolder("whitelist");
                              if (!res.success) {
                                alert(
                                  lang === "it" 
                                    ? `Impossibile aprire la cartella.` 
                                    : `Failed to open folder.`
                                );
                              }
                            } catch (e: any) {
                              alert(
                                lang === "it" 
                                  ? `Errore di rete nell'apertura della cartella.` 
                                  : `Network error opening folder.`
                              );
                            }
                          }}
                          className="text-[10.5px] font-sans font-bold tracking-tight bg-white text-gray-700 h-8 border border-gray-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5 hover:bg-gray-50 hover:border-gray-300 active:bg-gray-100 cursor-pointer transition-all shadow-3xs shrink-0 sm:self-auto self-start"
                          title={lang === "it" ? "Apri la cartella che sul computer contiene la whitelist" : "Open the computer directory containing the whitelist"}
                        >
                          <FolderOpen size={12} className="text-gray-500" />
                          <span>
                            {lang === "it" ? "Apri cartella whitelist" : "Open whitelist directory"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
            )}

            {/* 3. Scanned Pages Log column */}
            <div className="bg-slate-100/15 border border-slate-200/50 rounded-2xl overflow-hidden shadow-3xs flex flex-col" id="hyperlinks-scanned-pages-panel-wrapper">
              <div 
                className="px-6 py-4 bg-slate-100/50 border-b border-slate-200/50 flex items-center justify-between cursor-pointer hover:bg-slate-100/75 transition-colors select-none"
                onClick={() => {
                  const val = !scannedPagesExpanded;
                  setScannedPagesExpanded(val);
                  sessionScannedPagesExpanded = val;
                }}
              >
                <div className="flex items-center">
                  <h3 className="text-base font-sans font-semibold tracking-tight text-gray-950">
                    {lang === "it" ? "Registro Pagine Scansionate" : "Scanned Pages Log"}
                  </h3>
                </div>
                <div className="p-1 text-gray-400 hover:text-gray-600 shrink-0">
                  {scannedPagesExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
              </div>

              {scannedPagesExpanded && (
                <>
                  {filteredScannedPages.length === 0 ? (
                    <div className="p-8 text-center text-gray-400 text-xs">
                      {lang === "it" ? "Nessuna pagina trovata." : "No pages found."}
                    </div>
                  ) : (
                    <>
                      <div 
                        className="divide-y divide-gray-300 overflow-y-auto"
                        style={{ maxHeight: `${scannedPagesMaxHeight}px` }}
                      >
                        {filteredScannedPages.map((page, idx) => {
                          const displayTitle = getPageDisplayTitle(page.url);
                          const isEven = idx % 2 === 0;
                          return (
                            <div 
                              key={page.url + "-" + idx} 
                              className={`p-4 sm:p-5 text-sm flex flex-col sm:flex-row items-stretch sm:items-start justify-between gap-4 ${
                                isEven 
                                  ? "bg-white" 
                                  : "bg-gray-50/50"
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1 font-sans">
                                <span className="font-extrabold text-[#554e45] text-sm block">
                                  {displayTitle}
                                </span>
                                <p className="font-mono text-gray-400 text-xs whitespace-normal break-all line-clamp-2 hover:line-clamp-none transition-all" title={page.url}>
                                  {page.url}
                                </p>
                              </div>
                              <div className="shrink-0 flex items-center gap-2 pt-0.5 justify-end self-end sm:self-start">
                                {page.status === "failed" ? (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-1 font-sans font-extrabold text-[10px] bg-red-100 text-red-800 rounded border border-red-200">
                                    <AlertTriangle size={11} className="stroke-[2px] text-red-700" />
                                    <span>{lang === "it" ? "Non raggiunta" : "Not reached"}</span>
                                  </span>
                                ) : page.status === "pending" ? (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-1 font-sans font-extrabold text-[10px] bg-gray-50 text-gray-450 rounded border border-gray-200">
                                    <Clock size={11} className="stroke-[2px] text-gray-400" />
                                    <span>{lang === "it" ? "In coda" : "Pending"}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-1 font-sans font-extrabold text-[10px] bg-emerald-100 text-emerald-800 rounded border border-emerald-200">
                                    <CheckCircle2 size={11} className="stroke-[2.2] text-emerald-700" />
                                    <span>{lang === "it" ? "OK" : "OK"}</span>
                                  </span>
                                )}

                                <a
                                  href={page.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex p-1.5 text-gray-500 hover:text-gray-900 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded transition-all shadow-3xs cursor-pointer"
                                  title={lang === "it" ? "Apri nel browser" : "Verify in Browser"}
                                >
                                  <ExternalLink size={12} />
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Handle di trascinamento per altezza */}
                      <div 
                        onMouseDown={handleScannedPagesMouseDown}
                        className="border-t border-gray-100 h-2.5 w-full cursor-ns-resize flex items-center justify-center bg-gray-50/40 hover:bg-gray-100/60 transition-all group select-none shrink-0"
                        title={lang === "it" ? "Trascina qui per allungare o accorciare la finestra" : "Drag here to resize window height"}
                      >
                        <div className="w-14 h-1 bg-gray-300 rounded-full group-hover:bg-gray-450 group-active:bg-gray-500 transition-colors" />
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

          </div>

          {/* Generous bottom spacer to prevent overlap/narrow collisions with footer under various user zoom configurations */}
          <div className="h-16 w-full shrink-0 select-none pb-4" id="hyperlinks-bottom-spacer" />

        </div>
    </div>
  );
}
