import { useState, useEffect } from "react";
import { Play, Square, RefreshCw, Layers, Link as LinkIcon, AlertCircle, Settings, FileText, Timer, Copy } from "lucide-react";
import { CrawlJobState } from "../types";
import { translations } from "../lib/translations";
import { AnimatePresence, motion } from "motion/react";
import { DualScanIcon } from "./DualScanIcon";

interface CrawlConfigProps {
  job: CrawlJobState | null;
  onStart: (url: string, pageLimit: number) => void;
  onStop: () => void;
  onClear: () => void;
  lang: "en" | "it";
  onCopyReport?: () => void;
  copied?: boolean;
  isDualScanEnabled?: boolean;
  onToggleDualScan?: () => void;
  isOtherScanRunning?: boolean;
}

export default function CrawlConfig({ 
  job, 
  onStart, 
  onStop, 
  onClear, 
  lang,
  onCopyReport,
  copied = false,
  isDualScanEnabled = false,
  onToggleDualScan,
  isOtherScanRunning = false
}: CrawlConfigProps) {
  const [url, setUrl] = useState("https://luisbacalov.com");
  const [pageLimit, setPageLimit] = useState(1800);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [elapsed, setElapsed] = useState<number>(0);

  const isRunning = job?.status === "running";
  const anyScanRunning = isRunning || isOtherScanRunning;
  const isCopyDisabled = !job || isRunning || !job.scannedPages || job.scannedPages.length === 0;
  const t = translations[lang];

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

  const handleStart = () => {
    setErrorLocal(null);
    if (!url.trim()) {
      setErrorLocal(lang === "it" ? "Fornire un URL di inizio valido" : "Please provide a valid start URL");
      return;
    }
    try {
      new URL(url); // basic validity check
    } catch {
      setErrorLocal(lang === "it" ? "L'URL deve iniziare con http:// o https://" : "URL must start with http:// or https://");
      return;
    }
    onStart(url, pageLimit);
  };

  return (
    <div className="bg-slate-50/70 border border-gray-200/80 rounded-xl p-3.5 shadow-3xs">
      <div className="space-y-3">
        {/* Action Button Controls Row - Rendered on top of settings so when toggled, it remains static and does not slide/move */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="flex-1 min-w-[120px]" id="video-start-stop-container">
            {isRunning ? (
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
                <Square className="w-3 h-3 text-white fill-white/20 mr-0.5" />
                <span>{t.stop}</span>
              </button>
            ) : (
              <button
                type="button"
                id="start-crawl-button"
                disabled={isOtherScanRunning}
                onClick={(e) => { 
                if (isOtherScanRunning) return;
                  e.stopPropagation(); 
                  handleStart(); 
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
                <span>{t.beginCrawl}</span>
              </button>
            )}
          </div>

          {/* Dual Sequential Scan Toggle Button */}
          {onToggleDualScan && (
            <button
              type="button"
              onClick={(e) => { 
                if (anyScanRunning) return;
                e.stopPropagation(); 
                onToggleDualScan(); 
              }}
              style={
                anyScanRunning && !isDualScanEnabled
                  ? {
                      backgroundImage: "linear-gradient(to bottom, #D1D5DB, #9CA3AF)",
                      borderColor: "#9CA3AF",
                      borderBottomColor: "#6B7280",
                      color: "#374151",
                    }
                  : isDualScanEnabled
                  ? {
                      backgroundColor: "#FFF9E6", // warm ambra tenue light background
                      borderColor: "#F3DFCA", // elegant amber border
                      color: "#865C0C", // elegant contrast amber text
                    }
                  : {
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E5E7EB",
                      color: "#4B5563",
                    }
              }
              className={`flex items-center justify-center h-[28px] w-[28px] rounded-md transition-all duration-205 select-none border shrink-0 ${
                anyScanRunning
                  ? "cursor-not-allowed opacity-90 pointer-events-none"
                  : "shadow-3xs hover:brightness-105 active:brightness-95 active:scale-[0.98] cursor-pointer"
              }`}
              title={
                lang === "it"
                  ? "Scansione Doppia Sequenziale: prima i video e poi a seguire gli hyperlinks"
                  : "Sequential Dual Scan: first videos, then followed by hyperlinks"
              }
            >
             <DualScanIcon className="w-[15px] h-[15px]" />
            </button>
          )}

          {/* Copy Report Button (directly to the right of Start/Stop and to the left of Timer) */}
          {onCopyReport && (
            <button
              type="button"
              disabled={isCopyDisabled}
              onClick={(e) => {
                if (isCopyDisabled) return;
                onCopyReport();
              }}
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
              id="copy-video-report-btn"
            >
              <Copy size={11} className={copied ? "text-emerald-500 animate-pulse" : isCopyDisabled ? "text-gray-400" : "text-gray-500"} />
            </button>
          )}

          <div className="flex items-center space-x-1.5 flex-shrink-0">
            {job && (
              <button
                type="button"
                onClick={(e) => { 
                  if (isRunning) return; 
                  e.stopPropagation(); 
                  onClear(); 
                }}
                disabled={isRunning}
                className={`flex items-center justify-center p-1.5 rounded-md transition-all border shadow-3xs h-[28px] w-[28px] ${
                  isRunning 
                    ? "bg-gray-100 border-gray-150 text-gray-300 cursor-not-allowed opacity-50" 
                    : "bg-white hover:bg-gray-50 text-gray-500 hover:text-gray-800 border-gray-200 cursor-pointer"
                }`}
                title={t.clearHistory}
              >
                <RefreshCw size={13} className={isRunning ? "" : "hover:rotate-45 transition-transform"} />
              </button>
            )}
            <button
              type="button"
              id="config-toggle-gear-btn"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className={`flex items-center justify-center p-1.5 rounded-md transition-all border shadow-3xs cursor-pointer select-none h-[28px] w-[28px] ${showAdvanced ? "bg-[#FFFCEB] border-[#F3DFCA] text-[#865C0C]" : "bg-white hover:bg-gray-50 border-gray-200 text-gray-500 hover:text-gray-800"}`}
              title={lang === "it" ? "Modifica impostazioni ed URL target" : "Modify settings and target URL"}
            >
              <Settings
                size={13}
                className={`transition-transform duration-300 ${showAdvanced ? "rotate-45" : "rotate-0 text-gray-500"}`}
              />
            </button>
          </div>
        </div>

        {errorLocal && (
          <div className="flex items-center space-x-1.5 text-red-600 text-[11px] font-sans pb-1">
             <AlertCircle size={13} />
            <span>{errorLocal}</span>
          </div>
        )}

        {/* Collapsible Panel for setting inputs - Placed AT THE BOTTOM so expansion occurs below the action gear button */}
        <AnimatePresence>
          {showAdvanced && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <div className="space-y-3 pt-3 border-t border-gray-200/50 animate-in fade-in duration-200">
                <p className="text-[11px] text-gray-500 font-sans leading-relaxed">
                  {t.auditConfigSub}
                </p>
                <div>
                  <label htmlFor="target-url-input" className="block text-[10px] font-sans font-bold uppercase tracking-[0.12em] text-[#1a1a1a] mb-1 flex items-center justify-between">
                    <span>{t.targetDomain}</span>
                    <span className="text-[9px] font-mono text-gray-400 normal-case tracking-normal">{t.relativeResolve}</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                      <LinkIcon className="h-3.5 w-3.5 text-gray-400" />
                    </div>
                    <input
                      id="target-url-input"
                      type="text"
                      className="block w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-200 rounded-md text-gray-950 focus:outline-none focus:ring-1 focus:ring-gray-400 font-sans focus:border-transparent transition-all"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      disabled={isRunning}
                      placeholder="e.g. https://luisbacalov.com"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="page-limit-select" className="block text-[10px] font-sans font-bold uppercase tracking-[0.12em] text-[#1a1a1a] mb-1">
                    <span>{t.scanBufferLimit}</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                      <Layers className="h-3.5 w-3.5 text-gray-400" />
                    </div>
                    <select
                      id="page-limit-select"
                      value={pageLimit}
                      onChange={(e) => setPageLimit(Number(e.target.value))}
                      disabled={isRunning}
                      className="block w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-gray-200 rounded-md text-gray-950 focus:outline-none focus:ring-1 focus:ring-gray-400 font-sans focus:border-transparent transition-all appearance-none cursor-pointer"
                    >
                      <option value={5}>{lang === "it" ? "5 pagine (Demo Rapida)" : "5 pages (Quick Demo)"}</option>
                      <option value={20}>{lang === "it" ? "20 pagine (Sezione Standard)" : "20 pages (Standard Section)"}</option>
                      <option value={50}>{lang === "it" ? "50 pagine (Raccomandato)" : "50 pages (Recommended)"}</option>
                      <option value={105}>{lang === "it" ? "100 pagine (Scansione Profonda)" : "100 pages (Deep Crawl)"}</option>
                      <option value={150}>{lang === "it" ? "150 pagine (Indice Completo)" : "150 pages (Full Site Index)"}</option>
                      <option value={300}>{lang === "it" ? "300 pagine (Archivio Esteso)" : "300 pages (Extended Archive)"}</option>
                      <option value={500}>{lang === "it" ? "500 pagine (Scansione Sito Completa)" : "500 pages (Complete Site Scan)"}</option>
                      <option value={1000}>{lang === "it" ? "1000 pagine (Audit Completo)" : "1000 pages (Comprehensive Audit)"}</option>
                      <option value={1500}>{lang === "it" ? "1500 pagine (Indice Trilingue)" : "1500 pages (Tri-lingual Index)"}</option>
                      <option value={1800}>{lang === "it" ? "1800 pagine (Buffer Coerente — Consigliato)" : "1800 pages (Optimized Site Buffer — Recommended)"}</option>
                      <option value={2000}>{lang === "it" ? "2000 pagine (Archivio Bacalov Completo)" : "2000 pages (Full Bacalov Estate)"}</option>
                    </select>
                    <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none text-gray-400 font-sans text-[9px]">
                      ▼
                    </div>
                  </div>
                </div>



              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
