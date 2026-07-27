import { Compass, Film, Link2, Percent, CheckCircle, Ban, Timer } from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import { CrawlJobState, CrawlSnapshot, YouTubeVideo } from "../types";
import { translations } from "../lib/translations";

interface StatsOverviewProps {
  job: CrawlJobState | null;
  lang: "en" | "it";
  snapshots?: CrawlSnapshot[];
  onOfflineCardClick?: () => void;
  onAddedCardClick?: (addedIds: string[] | null) => void;
  isHistorical?: boolean;
  onScannedPagesCardClick?: () => void;
}

export default function StatsOverview({ 
  job, 
  lang, 
  snapshots = [], 
  onOfflineCardClick, 
  onAddedCardClick, 
  isHistorical = false,
  onScannedPagesCardClick
}: StatsOverviewProps) {
  const [elapsed, setElapsed] = useState<number>(0);

  // Find the previous baseline snapshot
  const baseline = useMemo(() => {
    if (!snapshots || snapshots.length === 0) return null;
    if (!job) return null;

    // Determine the original underlying job ID we are currently viewing
    let activeOriginalJobId = job.id;
    let restoredSnapId = "";
    
    if (job.id?.startsWith("restored-")) {
      restoredSnapId = job.id.replace("restored-", "");
      const foundSnap = snapshots.find(s => s.id === restoredSnapId);
      if (foundSnap && foundSnap.job) {
        activeOriginalJobId = foundSnap.job.id;
      }
    }

    // Filter out any snapshot that:
    // 1. Has the same snapshot ID as our restored identifier
    // 2. Belongs to the exact same underlying crawl job session (same job.id)
    const candidates = snapshots.filter(s => {
      const isSameSnapshotId = restoredSnapId !== "" && s.id === restoredSnapId;
      const isSameJobSession = s.job && s.job.id && activeOriginalJobId && s.job.id === activeOriginalJobId;
      return !isSameSnapshotId && !isSameJobSession;
    });

    if (candidates.length > 0) {
      return candidates[0];
    }
    return snapshots[0];
  }, [snapshots, job]);

  // Find the currently active loaded snapshot
  const activeSnapshot = useMemo(() => {
    if (!job || !job.id?.startsWith("restored-") || !snapshots || snapshots.length === 0) {
      return null;
    }
    const snapId = job.id.replace("restored-", "");
    return snapshots.find(s => s.id === snapId);
  }, [job, snapshots]);

  // Determine if it is the latest/most recent saved snapshot
  const isLatestSnapshot = useMemo(() => {
    if (!activeSnapshot || !snapshots || snapshots.length === 0) return false;
    const sorted = [...snapshots].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return sorted[0]?.id === activeSnapshot.id;
  }, [activeSnapshot, snapshots]);

  // Format the visual tag meta label for the active loaded snapshot
  const snapshotMetaLabel = useMemo(() => {
    if (!activeSnapshot) return "";
    
    const isDefaultName = !activeSnapshot.name || 
      activeSnapshot.name.toLowerCase().startsWith("scansione ") || 
      activeSnapshot.name.toLowerCase().startsWith("scan ") || 
      activeSnapshot.name.toLowerCase().startsWith("scan on");

    const dateDisplay = new Date(activeSnapshot.timestamp).toLocaleString(lang === "it" ? "it-IT" : undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: lang !== "it"
    });

    const isLatest = isLatestSnapshot;

    if (lang === "it") {
      const typeStr = isLatest ? " (Ultimo)" : " (Storico)";
      return isDefaultName ? `${dateDisplay}${typeStr}` : `"${activeSnapshot.name}" - ${dateDisplay}${typeStr}`;
    } else {
      const typeStr = isLatest ? " (Latest)" : " (Historical)";
      return isDefaultName ? `${dateDisplay}${typeStr}` : `"${activeSnapshot.name}" - ${dateDisplay}${typeStr}`;
    }
  }, [activeSnapshot, isLatestSnapshot, lang]);

  // Derive target diff delta
  const deltas = useMemo(() => {
    if (!job || !baseline) return null;

    if (job.status === "idle" && (!job.scannedPages || job.scannedPages.length === 0)) {
      return null;
    }

    const currentVideos = job.videos || [];
    const baselineVideos = baseline.job?.videos || [];

    const currentMap = new Map<string, YouTubeVideo>();
    currentVideos.forEach(v => currentMap.set(v.id, v));

    const baselineMap = new Map<string, YouTubeVideo>();
    baselineVideos.forEach(v => baselineMap.set(v.id, v));

    // 1. Added Videos: exist in current scan, but not in baseline
    const added = currentVideos.filter(v => !baselineMap.has(v.id));

    // 2. Removed Videos: existed in baseline, but are missing in current scan
    // Filter out videos that were only found on pages that are failed or not present (unscanned) in current clean job.
    const currentPages = job.scannedPages || [];
    const currentPagesMap = new Map<string, any>();
    currentPages.forEach(p => currentPagesMap.set(p.url, p));

    const currentHasPages = currentPages.length > 0;
    const removed = baselineVideos.filter(v => {
      if (currentMap.has(v.id)) return false;
      if (!currentHasPages) return true;

      const foundOnPages = v.foundOnPages || [];
      const wasFullyFailedOrUnscannedInCurrent = foundOnPages.every(pageUrl => {
        const currentPage = currentPagesMap.get(pageUrl);
        return !currentPage || currentPage.status === "failed";
      });

      return !wasFullyFailedOrUnscannedInCurrent;
    });

    // 3. Went Offline: in both, was online in baseline, but now verify offline in current scan
    const wentOffline = currentVideos.filter(v => {
      const isOfflineNow = v.status.online === false;
      const prev = baselineMap.get(v.id);
      const wasOnlinePrev = prev ? prev.status.online === true : false;
      return isOfflineNow && wasOnlinePrev;
    });

    const totalVideosAltered = currentVideos.length !== baselineVideos.length;
    const hasChanges = added.length > 0 || removed.length > 0 || wentOffline.length > 0 || totalVideosAltered;

    return {
      added,
      removed,
      wentOffline,
      hasChanges,
      totalVideosAltered
    };
  }, [job, baseline]);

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

  if (!job) return null;

  const t = translations[lang];

  const jobStatus = job.status as any;
  const isUserStopped = !!job.userStopped || (jobStatus === "idle" && (job.pagesScanned || 0) > 0);
  const isFailed = jobStatus === "failed" || (job.error !== undefined && job.error !== null && (jobStatus === "idle" || jobStatus === "failed"));
  const isInterruptedOrFailed = isUserStopped || isFailed;

  const totalPages = isInterruptedOrFailed ? 0 : ((job.scannedPages || []).length || 0);
  const scannedPagesCount = isInterruptedOrFailed ? 0 : (job.pagesScanned || 0);
  const pagesDiscovered = isInterruptedOrFailed ? 0 : (job.pagesDiscovered || 0);
  const progressRatio = isInterruptedOrFailed ? 0 : (Math.min(100, Math.round((scannedPagesCount / job.pageLimit) * 100)) || 0);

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

  // Video calculations
  const jobVideos = isInterruptedOrFailed ? [] : (job.videos || []);
  const totalVideos = isInterruptedOrFailed ? 0 : jobVideos.length;
  const onlineVideos = isInterruptedOrFailed ? 0 : jobVideos.filter((v) => v.status?.online === true).length;
  const offlineVideos = isInterruptedOrFailed ? 0 : jobVideos.filter((v) => v.status?.online === false).length;
  const checkingVideos = isInterruptedOrFailed ? 0 : jobVideos.filter((v) => v.status?.checking || v.status?.online === null).length;

  const onlinePercentage = totalVideos > 0 && (onlineVideos + offlineVideos) > 0 
    ? Math.round((onlineVideos / (onlineVideos + offlineVideos)) * 100) 
    : 100;

  const brokenRate = totalVideos > 0 && (onlineVideos + offlineVideos) > 0 
    ? Math.round((offlineVideos / (onlineVideos + offlineVideos)) * 100) 
    : 0;

  return (
    <div className="space-y-3">
      {/* Real-time status bar */}
      <div className="bg-[#ffffff] border border-[#1a1a1a]/10 rounded-sm py-2.5 px-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-2.5 w-full">
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-sans font-bold uppercase tracking-[0.15em] text-[#1a1a1a] flex items-center gap-2">
              {job.status === "running" ? (
                <>
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600"></span>
                  </span>
                  <span>{lang === "it" ? "SCANSIONE IN CORSO" : "SCANNING IN PROGRESS"}</span>
                </>
              ) : isUserStopped ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  <span className="text-amber-700">{lang === "it" ? "Scansione interrotta dall'utente" : "Scan stopped by user"}</span>
                </>
              ) : isFailed ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                  <span className="text-rose-700">{lang === "it" ? "Scansione interrotta — Connessione persa" : "Scan interrupted — Connection lost"}</span>
                </>
              ) : job.status === "completed" ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                  <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span>{isHistorical ? (lang === "it" ? "REPORT CARICATO" : "REPORT LOADED") : (lang === "it" ? "SCANSIONE COMPLETATA" : "SCAN COMPLETED")}</span>
                    {isHistorical && snapshotMetaLabel && (
                      <span className="text-[11px] font-sans font-normal text-gray-400 normal-case tracking-normal shrink-0">
                        {snapshotMetaLabel}
                      </span>
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-gray-400" />
                  <span>{lang === "it" ? "IN ATTESA" : "STANDBY"}</span>
                </>
              )}
            </h3>
            {job.currentUrl && !isInterruptedOrFailed && (
              <p className="text-xs font-mono text-gray-500 mt-1 pb-1 border-b border-transparent truncate max-w-full sm:max-w-[320px] md:max-w-[420px] lg:max-w-[550px]" title={
                lang === "it" && job.currentUrl === "Discovering paths via sitemap..."
                  ? "Ricerca dei collegamenti tramite sitemap..."
                  : job.currentUrl
              }>
                {lang === "it" ? "Stato" : "Cursor"}: <span className="text-[#1a1a1a] font-medium font-sans">
                  {lang === "it" && job.currentUrl === "Discovering paths via sitemap..."
                    ? "Ricerca dei collegamenti tramite sitemap..."
                    : job.currentUrl}
                </span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs font-sans flex-shrink-0 md:justify-end">
            {job.startTime && (
              <div className="flex items-center space-x-1.5 bg-[#F3F3F5]/85 border border-gray-200 px-3 py-0.5 rounded-full shadow-2xs select-none">
                <Timer className="w-3 h-3 text-[#555558]" />
                <span className="text-[#1a1a1a] font-bold font-mono tracking-tight tabular-nums text-[10.5px]">{formatTime(elapsed)}</span>
              </div>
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

      {/* Grid statistics metrics cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Scanned Pages Count */}
        <div 
          onClick={onScannedPagesCardClick}
          role={onScannedPagesCardClick ? "button" : undefined}
          tabIndex={onScannedPagesCardClick ? 0 : undefined}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && onScannedPagesCardClick) {
              e.preventDefault();
              onScannedPagesCardClick();
            }
          }}
          className={`bg-white border border-[#1a1a1a]/15 rounded-sm py-3 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:shadow-xs flex flex-col justify-between group hover:border-[#b49e7a] hover:bg-[#faf9f6]/30 transition-all duration-300 ${onScannedPagesCardClick ? "cursor-pointer" : ""}`}
          title={lang === "it" ? "Scorri al registro completo delle pagine scansionate" : "Scroll to the complete audited pages log panel"}
        >
          <div>
            <span className="block text-[9.5px] font-sans tracking-[0.22em] text-[#b49e7a] group-hover:text-amber-800 font-extrabold uppercase transition-colors">
              {t.pagesScanned}
            </span>
            <div className="flex items-baseline space-x-2 mt-1.5">
              <span className="text-3xl sm:text-[34px] tracking-tight font-serif font-light text-gray-900 group-hover:italic group-hover:text-amber-950 transition-all duration-305">
                {scannedPagesCount}
              </span>
              <span className="text-xs font-mono text-gray-400">/ {pagesDiscovered}</span>
            </div>
          </div>
        </div>

        {/* Matches Unique Youtube Videos */}
        <div 
          id="stats-detected-card"
          onClick={() => {
            if (onAddedCardClick) {
              const addedIds = deltas && deltas.added.length > 0 ? deltas.added.map(v => v.id) : null;
              onAddedCardClick(addedIds);
            }
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && onAddedCardClick) {
              e.preventDefault();
              const addedIds = deltas && deltas.added.length > 0 ? deltas.added.map(v => v.id) : null;
              onAddedCardClick(addedIds);
            }
          }}
          className={`bg-white border rounded-sm py-3 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:shadow-xs flex flex-col justify-between group transition-all duration-300 cursor-pointer ${deltas && deltas.added.length > 0 && job.status !== "running" ? "border-emerald-250 hover:border-emerald-600 hover:bg-emerald-50/10" : "border-[#1a1a1a]/15 hover:border-[#b49e7a] hover:bg-[#faf9f6]/30"}`}
          title={lang === "it" ? "Filtra la tabella per mostrare questi nuovi video rilevati" : "Filter target table to show these newly detected videos"}
        >
          <div>
            <span className={`block text-[9.5px] font-sans tracking-[0.22em] font-extrabold uppercase transition-colors ${deltas && deltas.added.length > 0 && job.status !== "running" ? "text-emerald-700/80 group-hover:text-emerald-800" : "text-[#b49e7a] group-hover:text-amber-800"}`}>
              {isHistorical 
                ? (lang === "it" ? "Video nel Report" : "Videos in Report") 
                : (lang === "it" ? "Video Rilevati" : "Videos Logged")}
            </span>
            <div className="flex items-baseline space-x-2 mt-1.5">
              <span className={`text-3xl sm:text-[34px] tracking-tight font-serif font-light transition-all duration-305 ${deltas && deltas.added.length > 0 && job.status !== "running" ? "text-emerald-650 group-hover:italic text-emerald-600" : "text-gray-900 group-hover:italic group-hover:text-amber-950"}`}>
                {job.status === "running" ? onlineVideos : totalVideos}
              </span>
              {deltas && deltas.added.length > 0 && job.status !== "running" && (
                <span className="text-xs font-sans font-semibold text-emerald-600 ml-1 font-mono">
                  +{deltas.added.length} {isHistorical ? (lang === "it" ? "aggiunti" : "added") : (lang === "it" ? "nuovi" : "new")}
                </span>
              )}
              {checkingVideos > 0 && (
                <span className="text-[9px] font-mono text-[#b49e7a] bg-[#fcfaf7] border border-[#b49e7a]/20 px-1.5 py-0.5 rounded-sm animate-pulse ml-1 shrink-0">
                  {checkingVideos} {lang === "it" ? "verifica" : "run"}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Dead links matched count */}
        <div 
          id="stats-offline-card"
          onClick={onOfflineCardClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && onOfflineCardClick) {
              e.preventDefault();
              onOfflineCardClick();
            }
          }}
          className={`bg-white border rounded-sm py-3 px-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:shadow-xs flex flex-col justify-between group transition-all duration-300 cursor-pointer ${offlineVideos > 0 ? "border-red-600 hover:border-red-700 hover:bg-red-50/10" : "border-[#1a1a1a]/15 hover:border-[#b49e7a] hover:bg-[#faf9f6]/30"}`}
          title={lang === "it" ? "Filtra la tabella per mostrare solo i video offline/rimossi" : "Filter target table to show offline & removed videos"}
        >
          <div>
            <span className={`block text-[9.5px] font-sans tracking-[0.22em] font-extrabold uppercase transition-colors ${offlineVideos > 0 ? "text-red-700/80 group-hover:text-red-800" : "text-[#b49e7a] group-hover:text-[#b49e7a]"}`}>
              {isHistorical 
                ? (lang === "it" ? "Video Offline" : "Offline Videos") 
                : (lang === "it" ? "Offline / Rimossi" : "Offline / Removed")}
            </span>
            <div className="flex items-baseline space-x-1.5 mt-1.5">
              <span className={`text-3xl sm:text-[34px] tracking-tight font-serif font-light transition-all duration-305 group-hover:italic ${
                offlineVideos > 0 
                  ? "text-[#ef4444]" 
                  : "text-gray-900 group-hover:text-amber-950"
              }`}>
                {offlineVideos}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
