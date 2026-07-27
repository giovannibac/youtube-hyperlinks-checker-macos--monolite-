import { useState, useMemo } from "react";
import { 
  ArrowRightLeft, 
  Plus, 
  Minus, 
  AlertTriangle, 
  CheckCircle2, 
  Calendar,
  Sparkles,
  PlayCircle,
  Clock,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  FileText
} from "lucide-react";
import { CrawlSnapshot, CrawlJobState, YouTubeVideo, ScannedPage } from "../types";
import { decodeHtmlEntities } from "../lib/chronology";

interface SnapshotComparerProps {
  snapshots: CrawlSnapshot[];
  currentJob: CrawlJobState | null;
  lang?: "en" | "it";
}

export default function SnapshotComparer({ snapshots, currentJob, lang = "en" }: SnapshotComparerProps) {
  const [baselineId, setBaselineId] = useState<string>("");
  const [targetId, setTargetId] = useState<string>("current");
  const [isOpen, setIsOpen] = useState(false);

  // Derive target & baseline jobs
  const baselineJob = useMemo(() => {
    if (!baselineId) return null;
    if (baselineId === "current") return currentJob;
    const snap = snapshots.find(s => s.id === baselineId);
    return snap ? snap.job : null;
  }, [baselineId, snapshots, currentJob]);

  const targetJob = useMemo(() => {
    if (!targetId) return null;
    if (targetId === "current") return currentJob;
    const snap = snapshots.find(s => s.id === targetId);
    return snap ? snap.job : null;
  }, [targetId, snapshots, currentJob]);

  // Set default baseline to the latest snapshot (if any) when mounting and empty
  useMemo(() => {
    if (!baselineId && snapshots.length > 0) {
      // Find latest one by timestamp
      const sorted = [...snapshots].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      if (sorted[0]) {
        setBaselineId(sorted[0].id);
      }
    }
  }, [snapshots, baselineId]);

  // Run the diff comparison
  const diff = useMemo(() => {
    if (!baselineJob || !targetJob) return null;

    const videosB = baselineJob.videos || [];
    const videosT = targetJob.videos || [];

    const mapB = new Map<string, YouTubeVideo>();
    videosB.forEach(v => mapB.set(v.id, v));

    const mapT = new Map<string, YouTubeVideo>();
    videosT.forEach(v => mapT.set(v.id, v));

    const pagesB = baselineJob.scannedPages || [];
    const pagesT = targetJob.scannedPages || [];

    const pagesBMap = new Map<string, any>();
    pagesB.forEach(p => pagesBMap.set(p.url, p));

    const pagesTMap = new Map<string, any>();
    pagesT.forEach(p => pagesTMap.set(p.url, p));

    // Videos Added (only in T)
    const addedVideos = videosT.filter(v => !mapB.has(v.id));

    // Videos Removed (only in B)
    const targetHasPages = pagesT.length > 0;
    const removedVideos = videosB.filter(v => {
      if (mapT.has(v.id)) return false;
      if (!targetHasPages) return true;

      const foundOnPages = v.foundOnPages || [];
      const wasFullyFailedInTarget = foundOnPages.length > 0 && foundOnPages.every(pageUrl => {
        const targetPage = pagesTMap.get(pageUrl);
        return targetPage && targetPage.status === "failed";
      });

      return !wasFullyFailedInTarget;
    });

    // Status changes for mutual videos
    const wentOffline: { video: YouTubeVideo; prevTitle?: string }[] = [];
    const wentOnline: { video: YouTubeVideo; prevTitle?: string }[] = [];
    const titleUpdated: { video: YouTubeVideo; prevTitle: string; newTitle: string }[] = [];

    videosT.forEach(vT => {
      const vB = mapB.get(vT.id);
      if (vB) {
        // Compare status
        const isOnlineB = vB.status.online;
        const isOnlineT = vT.status.online;

        if (isOnlineB === true && isOnlineT === false) {
          wentOffline.push({ video: vT, prevTitle: vB.status.title });
        } else if (isOnlineB === false && isOnlineT === true) {
          wentOnline.push({ video: vT, prevTitle: vB.status.title });
        } else if (vB.status.title && vT.status.title && vB.status.title !== vT.status.title) {
          titleUpdated.push({ video: vT, prevTitle: vB.status.title, newTitle: vT.status.title });
        }
      }
    });

    // Page updates

    const pageMapB = new Map<string, ScannedPage>();
    pagesB.forEach(p => pageMapB.set(p.url, p));

    const pageMapT = new Map<string, ScannedPage>();
    pagesT.forEach(p => pageMapT.set(p.url, p));

    const addedPages = pagesT.filter(p => !pageMapB.has(p.url));
    const removedPages = pagesB.filter(p => !pageMapT.has(p.url));

    const totalVideosAltered = videosT.length !== videosB.length;

    const hasDifferences = 
      addedVideos.length > 0 || 
      removedVideos.length > 0 || 
      wentOffline.length > 0 || 
      wentOnline.length > 0 || 
      addedPages.length > 0 || 
      removedPages.length > 0 ||
      totalVideosAltered;

    return {
      addedVideos,
      removedVideos,
      wentOffline,
      wentOnline,
      titleUpdated,
      addedPages,
      removedPages,
      hasDifferences,
      totalVideosAltered
    };
  }, [baselineJob, targetJob]);

  const getJobLabel = (id: string) => {
    if (id === "current") return lang === "it" ? "Scansione Corrente (Vista Attiva)" : "Current Scan (Active View)";
    const snap = snapshots.find(s => s.id === id);
    if (!snap) return lang === "it" ? "Punto Sconosciuto" : "Unknown Point";
    
    const isDefaultName = !snap.name || 
      snap.name.toLowerCase().startsWith("scansione ") || 
      snap.name.toLowerCase().startsWith("scan ") || 
      snap.name.toLowerCase().startsWith("scan on");

    const dateStr = new Date(snap.timestamp).toLocaleString(lang === "it" ? "it-IT" : undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: lang !== "it"
    });
    
    return isDefaultName ? dateStr : `${snap.name} (${dateStr})`;
  };

  return (
    <div className="bg-blue-50/15 border border-blue-200/40 rounded-2xl shadow-xs overflow-hidden" id="snapshot-comparer">
      {/* Header Banner */}
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="px-6 py-4 bg-blue-50/30 border-b border-blue-200/35 flex items-center justify-between cursor-pointer hover:bg-blue-100/20 transition-colors"
      >
        <div>
          <h3 className="text-base font-sans font-semibold tracking-tight text-blue-950">
            {lang === "it" ? "Confronto Snapshot & Analisi Differenze" : "Snapshot Comparison & Diff Audit"}
          </h3>
          <p className="text-[11px] text-blue-800/80 mt-0.5 font-sans font-normal">
            {lang === "it" ? "Traccia l'aggiunta, la rimozione e i cambiamenti dello stato online dei video nel tempo." : "Track video additions, removals, and online status changes over time."}
          </p>
        </div>
        <div className="flex items-center space-x-2">
          {isOpen ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
        </div>
      </div>

      {isOpen && (
        <div className="p-5 space-y-5">
          {/* selectors */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[10.5px] font-sans font-semibold text-gray-500 uppercase tracking-wide mb-1 select-none">
                {lang === "it" ? "Punto di Baseline (Prima)" : "Baseline Point (Before)"}
              </label>
              <select
                value={baselineId}
                onChange={(e) => setBaselineId(e.target.value)}
                className="w-full text-xs font-sans font-medium text-gray-800 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:ring-1 focus:ring-gray-950 focus:outline-none"
              >
                <option value="" disabled>{lang === "it" ? "-- Scegli una Baseline --" : "-- Choose a Baseline --"}</option>
                {currentJob && <option value="current">{lang === "it" ? "Scansione Corrente (Vista Attiva)" : "Current Scan (Active View)"}</option>}
                {snapshots.map(s => (
                  <option key={s.id} value={s.id}>{getJobLabel(s.id)}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-sans font-semibold text-gray-500 uppercase tracking-wide mb-1 select-none">
                {lang === "it" ? "Punto di Confronto (Dopo)" : "Comparison Point (After)"}
              </label>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full text-xs font-sans font-medium text-gray-800 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:ring-1 focus:ring-gray-950 focus:outline-none"
              >
                {currentJob && <option value="current">{lang === "it" ? "Scansione Corrente (Vista Attiva)" : "Current Scan (Active View)"}</option>}
                {snapshots.map(s => (
                  <option key={s.id} value={s.id}>{getJobLabel(s.id)}</option>
                ))}
              </select>
            </div>
          </div>

          {!baselineJob || !targetJob ? (
            <div className="text-center py-6 text-gray-400 border border-dashed border-gray-150 rounded-xl">
              <Calendar className="mx-auto w-6 h-6 text-gray-300 mb-1 animate-pulse" />
              <p className="text-xs font-medium">{lang === "it" ? "Seleziona entrambi i punti per generare un report delle differenze" : "Select both points to generate a delta report"}</p>
              <p className="text-[10px] text-gray-400 mt-0.5">
                {lang === "it" ? "Salva la tua scansione corrente o seleziona uno snapshot per eseguire i confronti." : "Save your current scan or load a snapshot to perform comparisons."}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Diff Output */}
              {diff && !diff.hasDifferences ? (
                <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-6 text-center text-emerald-800">
                  <CheckCircle2 className="mx-auto w-8 h-8 text-emerald-500 mb-2" />
                  <h4 className="text-xs font-sans font-bold uppercase tracking-wider">
                    {lang === "it" ? "Stato perfettamente allineato" : "Perfect Status Parity"}
                  </h4>
                  <p className="text-[11px] text-emerald-700 mt-1 max-w-md mx-auto">
                    {lang === "it" 
                      ? "Nessun nuovo video aggiunto o mancante dal sito, nessun degrado nello stato o modifiche alle pagine sono stati rilevati tra i timestamp selezionati."
                      : "No newly added or removed videos, status degradations, or page changes were detected between the selected timestamps."}
                  </p>
                </div>
              ) : diff ? (
                <div className="space-y-4">
                  {/* Delta stats row */}
                   <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center select-none">
                    <div className="bg-gray-50 border border-gray-150 rounded-lg p-2.5">
                      <span className="block text-[10.5px] font-sans font-semibold uppercase tracking-wide text-gray-400">
                        {lang === "it" ? "Aggiunti" : "Added"}
                      </span>
                      <span className="text-base font-sans font-extrabold text-blue-600">+{diff.addedVideos.length}</span>
                    </div>
                    <div className="bg-gray-50 border border-gray-150 rounded-lg p-2.5">
                      <span className="block text-[10.5px] font-sans font-semibold uppercase tracking-wide text-gray-400">
                        {lang === "it" ? "Non Più Presenti" : "Removed"}
                      </span>
                      <span className="text-base font-sans font-extrabold text-gray-500">-{diff.removedVideos.length}</span>
                    </div>
                    <div className="bg-rose-50/30 border border-rose-100 rounded-lg p-2.5">
                      <span className="block text-[10.5px] font-sans font-semibold uppercase text-rose-500 tracking-wide">
                        {lang === "it" ? "Offline" : "Went Offline"}
                      </span>
                      <span className="text-base font-sans font-extrabold text-rose-600">{diff.wentOffline.length}</span>
                    </div>
                    <div className="bg-emerald-50/30 border border-emerald-100 rounded-lg p-2.5">
                      <span className="block text-[10.5px] font-sans font-semibold uppercase text-emerald-600 tracking-wide">
                        {lang === "it" ? "Ripristinati" : "Restored"}
                      </span>
                      <span className="text-base font-sans font-extrabold text-emerald-600">{diff.wentOnline.length}</span>
                    </div>
                  </div>

                  {/* Highlights section: critical degradations */}
                  {diff.addedVideos.length === 0 &&
                   diff.removedVideos.length === 0 &&
                   diff.wentOffline.length === 0 &&
                   diff.wentOnline.length === 0 &&
                   diff.titleUpdated.length === 0 &&
                   diff.totalVideosAltered && (
                    <div className="bg-amber-50 border border-amber-150 rounded-xl p-4">
                      <div className="flex items-start space-x-2 text-amber-800">
                        <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5" />
                        <div>
                          <h4 className="text-xs font-sans font-extrabold uppercase tracking-wide">
                            {lang === "it" ? "Incoerenza nel Conteggio Totale (Possibile Fallimento Scansione)" : "Total Count Discrepancy (Possible Scan Failure)"}
                          </h4>
                          <p className="text-[10px] text-amber-700 mt-0.5 leading-relaxed">
                            {lang === "it" 
                              ? "Il numero totale di video salvati differisce dalla snapshot di riferimento, ma nessun video specifico è classificabile con certezza come 'aggiunto' o 'rimosso'. Ciò accade in genere quando la scansione non è riuscita ad analizzare tutte le pagine (consulta gli errori o i timeout relativi alla scansione)."
                              : "The total saved tracked videos count differs from baseline, but no specific changes can be confidently mapped. This usually indicates some source pages failing to load or timing out completely during the target scan attempt."}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {diff.wentOffline.length > 0 && (
                    <div className="bg-rose-50 border border-rose-150 rounded-xl p-4">
                      <div className="flex items-start space-x-2 text-rose-800">
                        <AlertTriangle className="w-4 h-4 text-rose-600 mt-0.5" />
                        <div>
                          <h4 className="text-xs font-sans font-extrabold uppercase tracking-wide">
                            {lang === "it" ? "Allerta: Rilevati Video Non Più Presenti / Offline" : "Critical Alert: Decommissioned / Offline Videos Detected"}
                          </h4>
                          <p className="text-[10px] text-rose-600 mt-0.5">
                            {lang === "it" 
                              ? "I seguenti video risultavano Online nella scansione baseline ma ora sono Offline/Invisibili nel controllo target:"
                              : "The following videos were verified as Online in the baseline scan but are now Offline/Invisible in the target check:"}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3.5 space-y-2.5">
                        {diff.wentOffline.map(({ video, prevTitle }) => (
                          <div key={video.id} className="bg-white/80 border border-rose-150/40 rounded-lg p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
                            <div className="flex items-center space-x-3">
                              <div className="relative w-14 h-9 bg-gray-100 rounded overflow-hidden flex-shrink-0 border border-gray-200">
                                <img 
                                  src={`https://img.youtube.com/vi/${video.id}/mqdefault.jpg`} 
                                  alt="Thumbnail"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div>
                               <h5 className="text-xs font-sans font-bold text-gray-900 whitespace-normal break-words">{decodeHtmlEntities(video.status.title || prevTitle) || "Untitled Video"}</h5>
                                <span className="text-[9px] font-mono text-gray-400 block mt-0.5">
                                  {lang === "it" ? "Trovato su:" : "Found on:"} {video.foundOnPages.join(", ")}
                                </span>
                              </div>
                            </div>
                            <span className="inline-flex self-start sm:self-center items-center text-[9px] bg-rose-50 font-bold text-rose-700 px-2 py-0.5 rounded border border-rose-100">
                              {lang === "it" ? "Ora Offline" : "Now Offline"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Restored videos */}
                  {diff.wentOnline.length > 0 && (
                    <div className="bg-emerald-50/50 border border-emerald-150 rounded-xl p-4">
                      <div className="flex items-start space-x-2 text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5" />
                        <div>
                          <h4 className="text-xs font-sans font-extrabold uppercase tracking-wide">
                            {lang === "it" ? "Video Ripristinati / Online" : "Restored / Made Online Videos"}
                          </h4>
                          <p className="text-[10px] text-emerald-600 mt-0.5">
                            {lang === "it" 
                              ? "Ottime notizie! Questi video precedentemente risultavano non funzionanti, ma adesso sono Live e Funzionanti:"
                              : "Good news! These videos were previously verified as offline but are now Live & Functional:"}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3.5 space-y-2.5 col-span-12">
                        {diff.wentOnline.map(({ video, prevTitle }) => (
                          <div key={video.id} className="bg-white/80 border border-emerald-150/40 rounded-lg p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
                            <div className="flex items-center space-x-3">
                              <div className="relative w-14 h-9 bg-gray-100 rounded overflow-hidden flex-shrink-0 border border-gray-200">
                                <img 
                                  src={`https://img.youtube.com/vi/${video.id}/mqdefault.jpg`} 
                                  alt="Thumbnail"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div>
                                <h5 className="text-xs font-sans font-bold text-gray-900 whitespace-normal break-words">{decodeHtmlEntities(video.status.title || prevTitle) || "Untitled Video"}</h5>
                                <span className="text-[9px] font-mono text-gray-500 block mt-0.5">Pages: {video.foundOnPages.join(", ")}</span>
                              </div>
                            </div>
                            <span className="inline-flex self-start sm:self-center items-center text-[9px] bg-emerald-50 font-bold text-emerald-700 px-2 py-0.5 rounded border border-emerald-100">
                              {lang === "it" ? "Tornato Online" : "Back Online"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Newly Added Embeds */}
                  {diff.addedVideos.length > 0 && (
                    <div className="border border-blue-100 bg-blue-50/20 rounded-xl p-4">
                      <h4 className="text-xs font-sans font-extrabold uppercase text-blue-900 tracking-wide flex items-center gap-1">
                        <Plus className="w-3.5 h-3.5 text-blue-600" />
                        <span>{lang === "it" ? `Nuovi Embed Video Aggiunti (${diff.addedVideos.length})` : `Newly Added Video Embeds (${diff.addedVideos.length})`}</span>
                      </h4>
                      <p className="text-[10px] text-blue-700/80 mt-0.5">
                        {lang === "it" 
                          ? "Questi video non sono stati rilevati nella scansione baseline ma sono stati verificati nella scansione target."
                          : "These videos were not detected in the baseline scan but have been verified in the target scan."}
                      </p>

                      <div className="mt-3 space-y-2 max-h-[220px] overflow-y-auto pr-1">
                        {diff.addedVideos.map((video) => (
                          <div key={video.id} className="bg-white border border-blue-50 rounded-lg p-2.5 flex items-center justify-between gap-3 shadow-2xs">
                            <div className="flex items-center space-x-2.5 min-w-0">
                              <div className="relative w-12 h-8 bg-gray-50 rounded overflow-hidden flex-shrink-0 border border-gray-150">
                                <img 
                                  src={`https://img.youtube.com/vi/${video.id}/mqdefault.jpg`} 
                                  alt="Thumbnail"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <h5 className="text-xs font-sans font-bold text-gray-900 whitespace-normal break-words">{decodeHtmlEntities(video.status.title) || "Untitled Video"}</h5>
                                <span className="text-[9px] font-mono text-gray-400 block mt-0.5">
                                  {lang === "it" ? "Trovato su:" : "Found on:"} {video.foundOnPages.join(", ")}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center space-x-1 flex-shrink-0">
                              <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded ${video.status.online ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-rose-50 text-rose-700 border border-rose-100'}`}>
                                {video.status.online ? (lang === "it" ? 'Online' : 'Online') : (lang === "it" ? 'Non Funzionante' : 'Offline')}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Removed Embeds */}
                  {diff.removedVideos.length > 0 && (
                    <div className="border border-gray-200 bg-gray-50/50 rounded-xl p-4">
                      <h4 className="text-xs font-sans font-extrabold uppercase text-gray-700 tracking-wide flex items-center gap-1">
                        <Minus className="w-3.5 h-3.5 text-gray-500" />
                        <span>{lang === "it" ? `Embed Video Non Più Presenti sul Sito (${diff.removedVideos.length})` : `Removed Video Embeds (${diff.removedVideos.length})`}</span>
                      </h4>
                      <p className="text-[10px] text-gray-500 mt-0.5">
                        {lang === "it" 
                          ? "Questi video erano presenti nella scansione baseline ma non compaiono più nelle pagine scansionate del punto target."
                          : "These videos existed in the baseline scan but are no longer present on the scanned pages of the target point."}
                      </p>

                      <div className="mt-3 space-y-2 max-h-[220px] overflow-y-auto pr-1">
                        {diff.removedVideos.map((video) => (
                          <div key={video.id} className="bg-white border border-gray-150 rounded-lg p-2.5 flex items-center justify-between gap-3">
                            <div className="flex items-center space-x-2.5 min-w-0">
                              <div className="relative w-12 h-8 bg-gray-50 rounded overflow-hidden flex-shrink-0 border border-gray-150">
                                <img 
                                  src={`https://img.youtube.com/vi/${video.id}/mqdefault.jpg`} 
                                  alt="Thumbnail"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <h5 className="text-xs font-sans font-bold text-gray-650 whitespace-normal break-words">{decodeHtmlEntities(video.status.title) || "Untitled Video"}</h5>
                                <span className="text-[9px] font-mono text-gray-400 block mt-0.5">
                                  {lang === "it" ? "Precedentemente su:" : "Previously on:"} {video.foundOnPages.join(", ")}
                                </span>
                              </div>
                            </div>
                            <span className="text-[8px] font-bold bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
                              {lang === "it" ? "Non più presente" : "Removed"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Page changes summary */}
                  {(diff.addedPages.length > 0 || diff.removedPages.length > 0) && (
                    <div className="border border-gray-150 rounded-xl p-4 bg-gray-50/10">
                      <h4 className="text-xs font-sans font-extrabold uppercase text-gray-800 tracking-wide flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-gray-500" />
                        <span>{lang === "it" ? "Architettura del Sito & Modifiche alle Pagine" : "Website Architecture & Page Changes"}</span>
                      </h4>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {lang === "it" 
                          ? "Traccia le differenze riscontrate nell'esplorazione dei template (limiti diversi dell'albero dei percorsi, pagine aggiunte o strutture dei menu)."
                          : "Track template discovery differences (different folder tree limits, added pages, or modified menu structures)."}
                      </p>

                      <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {diff.addedPages.length > 0 && (
                          <div className="border border-emerald-100 bg-emerald-50/10 rounded-lg p-2.5">
                            <span className="text-[9px] font-mono uppercase font-bold text-emerald-800">
                              {lang === "it" ? `Pagine Aggiunte (${diff.addedPages.length})` : `Added Pages (${diff.addedPages.length})`}
                            </span>
                            <div className="mt-2 space-y-1 block max-h-[140px] overflow-y-auto text-[10px] pr-1">
                              {diff.addedPages.map(p => (
                                <div key={p.url} className="text-gray-900 font-sans truncate" title={p.url}>
                                  🟢 {decodeHtmlEntities(p.title) || p.url.replace(/^https?:\/\/[^\/]+/i, "")}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {diff.removedPages.length > 0 && (
                          <div className="border border-gray-200 bg-gray-50/50 rounded-lg p-2.5">
                            <span className="text-[9px] font-mono uppercase font-bold text-gray-650">
                              {lang === "it" ? `Pagine Non Piu Rilevate (${diff.removedPages.length})` : `Removed Pages (${diff.removedPages.length})`}
                            </span>
                            <div className="mt-2 space-y-1 block max-h-[140px] overflow-y-auto text-[10px] pr-1">
                              {diff.removedPages.map(p => (
                                <div key={p.url} className="text-gray-500 font-sans truncate" title={p.url}>
                                  ⚪ {decodeHtmlEntities(p.title) || p.url.replace(/^https?:\/\/[^\/]+/i, "")}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
