import { useState, useRef, useEffect, ChangeEvent, FormEvent } from "react";
import { safeStorage } from "../lib/safeStorage";
import { apiClient } from "../services/apiClient";
import { 
  History, 
  FolderOpen, 
  Trash2, 
  Download, 
  Upload, 
  Save, 
  Calendar, 
  FileJson, 
  CheckCircle2, 
  XCircle, 
  Sparkles,
  Info,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import { CrawlSnapshot, CrawlJobState } from "../types";

interface SnapshotManagerProps {
  snapshots: CrawlSnapshot[];
  currentJob: CrawlJobState | null;
  onSave: (name: string) => Promise<void>;
  onLoad: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onImport: (snapshot: any) => Promise<void>;
  deletedSnapshotsBin?: CrawlSnapshot[];
  onRestoreSnapshot?: (snapshot: CrawlSnapshot) => Promise<void>;
  onEmptyTrash?: () => Promise<void> | void;
  lang?: "en" | "it";
  isWinApp?: boolean;
  isMacApp?: boolean;
  lastImportedCount?: number;
  onUndoLastImport?: () => Promise<void>;
  onConfirmLastImport?: () => void;
  onDeleteAll?: () => Promise<void> | void;
  customBaselineId?: string;
  onChangeCustomBaselineId?: (val: string) => void;
  onClearTemporaryBaseline?: () => void;
  onUploadTemporaryBaseline?: (snapshot: CrawlSnapshot) => void;
}

export default function SnapshotManager({
  snapshots,
  currentJob,
  onSave,
  onLoad,
  onDelete,
  onImport,
  deletedSnapshotsBin = [],
  onRestoreSnapshot,
  onEmptyTrash,
  lang = "en",
  isWinApp = false,
  isMacApp = false,
  lastImportedCount = 0,
  onUndoLastImport,
  onConfirmLastImport,
  onDeleteAll,
  customBaselineId,
  onChangeCustomBaselineId,
  onClearTemporaryBaseline,
  onUploadTemporaryBaseline
}: SnapshotManagerProps) {
  const [snapshotName, setSnapshotName] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isConfirmingDeleteAll, setIsConfirmingDeleteAll] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  
  const [activeIcon, setActiveIcon] = useState<number>(() => {
    const saved = safeStorage.getItem("selected_pwa_icon_option");
    return saved ? parseInt(saved, 10) : 1;
  });
  const [isIconApplying, setIsIconApplying] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [downloadInfo, setDownloadInfo] = useState<{
    totalSize: number;
    chunkSize: number;
    totalChunks: number;
    filename: string;
  } | null>(null);
  const [isLoadingDownloadInfo, setIsLoadingDownloadInfo] = useState(false);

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
    if (isOpen && (isWinApp || isMacApp)) {
      fetchSnapshotsDirInfo();
    }
  }, [isOpen, isWinApp, isMacApp]);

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
        showMessage(
          lang === "it"
            ? "Cartella di salvataggio aggiornata con successo! I dati precedenti sono stati trasferiti nella nuova cartella."
            : "Save folder successfully updated! Existing snapshots have been migrated to the new location.",
          "success"
        );
      } else if (data.cancelled) {
        // quiet cancel
      } else {
        throw new Error(data.error || "Failed to update directory");
      }
    } catch (err: any) {
      showMessage(err.message || "Errore nella selezione della cartella.", "error");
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
        showMessage(
          lang === "it"
            ? "Cartella di salvataggio ripristinata al percorso standard di default."
            : "Save folder reset to default path successfully.",
          "success"
        );
      }
    } catch (err: any) {
      showMessage(err.message || "Errore nel ripristino del percorso standard.", "error");
    } finally {
      setIsUpdatingDir(false);
    }
  };

  useEffect(() => {
    if (showDownloadModal) {
      setIsLoadingDownloadInfo(true);
      apiClient.downloads.getWindowsInfo()
        .then((data: any) => {
          if (data && (data.totalChunks || data.partsCount)) {
            setDownloadInfo(data);
          }
        })
        .catch((err) => console.error("Failed to load download info", err))
        .finally(() => setIsLoadingDownloadInfo(false));
    }
  }, [showDownloadModal]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showMessage = (text: string, type: "success" | "error") => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 6000);
  };

  const handleApplyIcon = async (optionNumber: number) => {
    setIsIconApplying(true);
    try {
      const res = await apiClient.system.setActiveIcon(optionNumber);
      if (res.success) {
        safeStorage.setItem("selected_pwa_icon_option", optionNumber.toString());
        setActiveIcon(optionNumber);
        showMessage(
          lang === "it"
            ? `Opzione ${optionNumber} impostata con successo! Vedi le note sotto per aggiornare l'icona sul tuo Mac.`
            : `Option ${optionNumber} applied successfully! Read the notes below to force update your macOS Dock.`,
          "success"
        );
      } else {
        throw new Error("Errore durante il cambio dell'icona.");
      }
    } catch (err: any) {
      showMessage(err.message || "Cambio icona fallito.", "error");
    } finally {
      setIsIconApplying(false);
    }
  };

  const handleCreateSnapshot = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentJob || !(currentJob.scannedPages || []).length && !(currentJob.pagesScanned > 0)) {
      showMessage(
        lang === "it" ? "Nessun dato di scansione da salvare come snapshot." : "No scanned data to save as snapshot.",
        "error"
      );
      return;
    }
    
    setIsSaving(true);
    try {
      const defaultName = lang === "it" 
        ? `Scansione del ${new Date().toLocaleDateString('it-IT')}` 
        : `Scan on ${new Date().toLocaleDateString()}`;
      await onSave(snapshotName.trim() || defaultName);
      setSnapshotName("");
      showMessage(
        lang === "it" ? "Snapshot salvato nella cronologia con successo!" : "Snapshot saved to history successfully!",
        "success"
      );
    } catch (err: any) {
      showMessage(
        lang === "it" ? (err.message || "Impossibile salvare lo snapshot.") : (err.message || "Failed to save snapshot."),
        "error"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownload = (snapshot: CrawlSnapshot) => {
    try {
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeName = snapshot.name.toLowerCase().replace(/[^a-z0-9]/g, "-");
      link.href = url;
      link.download = `bacalov-integrity-snapshot-${safeName}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showMessage(
        lang === "it" ? `Esportato "${snapshot.name}" come JSON!` : `Exported "${snapshot.name}" as JSON!`,
        "success"
      );
    } catch (e) {
      showMessage(
        lang === "it" ? "Download del file snapshot fallito." : "Failed to download snapshot file.",
        "error"
      );
    }
  };

  const handleDownloadCSV = (snapshot: CrawlSnapshot) => {
    if (!snapshot.job || !snapshot.job.videos) return;
    try {
      const csvRows = [
        ["ID", lang === "it" ? "Titolo video" : "Video Title", lang === "it" ? "Stato" : "Status", lang === "it" ? "Occorrenze (n. pagine)" : "Occurrences"]
      ];
      snapshot.job.videos.forEach((v: any) => {
        const title = (v.status.title || "").replace(/"/g, '""');
        const state = v.status.online ? "Online" : v.status.online === false ? "Offline" : "Checking";
        csvRows.push([v.id, `"${title}"`, state, v.foundOnPages ? v.foundOnPages.length.toString() : "0"]);
      });
      const csvContent = "\uFEFF" + csvRows.map(e => e.join(";")).join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeName = snapshot.name.toLowerCase().replace(/[^a-z0-9]/g, "-");
      link.href = url;
      link.download = `bacalov-videos-export-${safeName}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showMessage(
        lang === "it" ? `Esportato "${snapshot.name}" come CSV!` : `Exported "${snapshot.name}" as CSV!`,
        "success"
      );
    } catch (e) {
      console.error(e);
      showMessage(
        lang === "it" ? "Errore nell'esportazione CSV." : "Failed to generate CSV export.",
        "error"
      );
    }
  };

  const normalizeSnapshot = (target: any): any => {
    let result = { ...target };
    
    // Support files where we only have a list of videos at the root level
    if (!result.job && Array.isArray(result.videos)) {
      result.job = {
        videos: result.videos,
        scannedPages: result.scannedPages || [],
        status: result.status || "completed"
      };
    }

    // Build default job if entirely absent
    if (!result.job) {
      result.job = {
        videos: [],
        scannedPages: [],
        status: "completed"
      };
    }

    if (!Array.isArray(result.job.videos)) {
      result.job.videos = [];
    }
    if (!Array.isArray(result.job.scannedPages)) {
      result.job.scannedPages = [];
    }

    // Autofill metadata and stats if missing or incomplete
    if (result.totalVideos === undefined) {
      result.totalVideos = result.job.videos.length;
    }
    if (result.onlineCount === undefined) {
      result.onlineCount = result.job.videos.filter((v: any) => v.status === "online").length;
    }
    if (result.offlineCount === undefined) {
      result.offlineCount = result.job.videos.filter((v: any) => v.status === "offline" || v.status === "removed").length;
    }
    if (result.pagesScanned === undefined) {
      result.pagesScanned = result.job.scannedPages.length || 1;
    }
    if (result.pageLimit === undefined) {
      result.pageLimit = result.pagesScanned;
    }

    return {
      ...result,
      id: result.id || "snap-imported-" + Math.random().toString(36).substring(2, 11),
      timestamp: result.timestamp || new Date().toISOString(),
      name: result.name || (lang === "it" ? `Scansione Importata (${new Date().toLocaleDateString("it-IT")})` : `Imported Scan (${new Date().toLocaleDateString()})`)
    };
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const reader = new FileReader();
    setIsImporting(true);
    
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);
        
        let normalizedList: any[] = [];
        
        if (Array.isArray(parsed)) {
          normalizedList = parsed.map(item => normalizeSnapshot(item));
        } else {
          normalizedList = [normalizeSnapshot(parsed)];
        }

        const validList = normalizedList.filter(s => s.job && Array.isArray(s.job.videos));
        
        if (validList.length === 0) {
          throw new Error(
            lang === "it" 
              ? "Formato non valido. Il file JSON non sembra contenere video o report validi." 
              : "Invalid format. The JSON does not appear to contain any valid videos or reports."
          );
        }

        await onImport(validList.length === 1 ? validList[0] : validList);
        
        if (validList.length === 1) {
          showMessage(
            lang === "it" ? `Snapshot "${validList[0].name}" importato con successo!` : `Imported snapshot "${validList[0].name}" successfully!`,
            "success"
          );
        } else {
          showMessage(
            lang === "it" ? `Importata cronologia di ${validList.length} snapshot con successo!` : `Successfully imported a history of ${validList.length} snapshots!`,
            "success"
          );
        }
        
        if (fileInputRef.current) fileInputRef.current.value = "";
      } catch (err: any) {
        showMessage(
          lang === "it" ? (err.message || "Errore nell'analisi del file snapshot JSON.") : (err.message || "Failed to parse snapshot JSON file."),
          "error"
        );
      } finally {
        setIsImporting(false);
      }
    };

    reader.readAsText(file);
  };

  const safePages = currentJob?.scannedPages || [];
  const hasScannedData = currentJob && (safePages.length > 0 || currentJob.pagesScanned > 0);

  return (
    <div className="bg-amber-50/15 border border-amber-200/40 rounded-2xl shadow-xs overflow-hidden" id="snapshot-manager-card">
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="px-6 py-4 bg-amber-50/30 border-b border-amber-200/35 flex items-center justify-between cursor-pointer hover:bg-amber-100/20 transition-colors"
      >
        <div>
          <h3 className="text-base font-sans font-semibold tracking-tight text-amber-950">
            {lang === "it" ? "Cronologia Scansioni & Snapshot" : "Scan History & Snapshots"}
          </h3>
        </div>
        <div className="flex items-center space-x-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(!isOpen);
            }}
            className="p-1 text-gray-400 hover:text-gray-600 rounded transition-colors cursor-pointer"
          >
            {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="p-6">
          {message && (
            <div className={`p-3 rounded-xl text-xs mb-4 flex items-start gap-2 border ${message.type === "success" ? "bg-emerald-50 text-emerald-800 border-emerald-150" : "bg-rose-50 text-rose-800 border-rose-150"}`}>
              {message.type === "success" ? <CheckCircle2 size={14} className="mt-0.5" /> : <XCircle size={14} className="mt-0.5" />}
              <span className="font-medium">{message.text}</span>
            </div>
          )}

          {lastImportedCount > 0 && onUndoLastImport && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-3xs animate-in fade-in duration-200">
              <div className="flex items-center gap-2 text-amber-950 font-medium">
                <History size={14} className="text-amber-800 shrink-0" />
                <span>
                  {lang === "it" 
                    ? `Importazione recente rilevata (${lastImportedCount} snapshot).` 
                    : `Recent import active (${lastImportedCount} snapshots).`}
                </span>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await onUndoLastImport();
                      showMessage(
                        lang === "it" ? "Importazione annullata con successo!" : "Import undone successfully!",
                        "success"
                      );
                    } catch (e) {
                      showMessage(
                        lang === "it" ? "Errore durante l'annullamento." : "Failed to undo import.",
                        "error"
                      );
                    }
                  }}
                  className="text-[10px] font-extrabold tracking-tight bg-gray-100 hover:bg-gray-200 border border-gray-300 text-gray-700 rounded px-2.5 py-1 shadow-2xs transition-all cursor-pointer uppercase active:scale-[0.97]"
                >
                  {lang === "it" ? "Annulla" : "Undo"}
                </button>
                {onConfirmLastImport && (
                  <button
                    type="button"
                    onClick={() => {
                      onConfirmLastImport();
                      showMessage(
                        lang === "it" ? "Importazione confermata con successo!" : "Import confirmed successfully!",
                        "success"
                      );
                    }}
                    className="text-[10px] font-extrabold tracking-tight bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-750/10 rounded px-2.5 py-1 shadow-2xs transition-all cursor-pointer uppercase active:scale-[0.97]"
                  >
                    {lang === "it" ? "Conferma importazione" : "Confirm Import"}
                  </button>
                )}
              </div>
            </div>
          )}


          {/* Punto di Confronto & Variazioni */}
          {currentJob && (
            <div className="bg-white border border-[#1a1a1a]/10 rounded-xl p-4 mb-5 shadow-3xs text-left">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <h4 className="text-xs font-sans font-bold tracking-wide uppercase text-amber-950 flex items-center gap-1.5 select-none font-sans">
                  <span>🥞</span>
                  <span>{lang === "it" ? "Punto di Confronto & Variazioni" : "Comparison Point & Variations"}</span>
                </h4>
                
                <div className="w-full sm:w-[280px]">
                  <select
                    id="comparison-baseline-select"
                    value={customBaselineId || ""}
                    onChange={(e) => onChangeCustomBaselineId?.(e.target.value)}
                    className="w-full bg-slate-50 border border-gray-200 text-gray-850 text-xs font-sans font-semibold rounded-lg px-2.5 py-1.5 focus:ring-1 focus:ring-amber-500 focus:outline-none cursor-pointer shadow-3xs transition-all"
                  >
                    <option value="">
                      {lang === "it" ? "Predefinito (Automatico)" : "Default (Auto)"}
                    </option>
                    {snapshots.map(s => {
                      const isDefaultName = !s.name || 
                        s.name.toLowerCase().startsWith("scansione ") || 
                        s.name.toLowerCase().startsWith("scan ") || 
                        s.name.toLowerCase().startsWith("scan on");

                      const dateStr = s.isTemporary ? "" : new Date(s.timestamp).toLocaleString(lang === "it" ? "it-IT" : undefined, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: lang !== "it"
                      });
                      
                      let optionLabel = "";
                      if (s.isTemporary) {
                        optionLabel = lang === "it" ? `📎 [Baseline Temporanea] ${s.name}` : `📎 [Temp Baseline] ${s.name}`;
                      } else if (isDefaultName) {
                        optionLabel = `${dateStr}`;
                      } else {
                        optionLabel = `${s.name} (${dateStr})`;
                      }

                      return (
                        <option key={s.id} value={s.id}>
                          {optionLabel}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            </div>
          )}


          {/* Snapshots list */}
          <div className="space-y-3 select-none">
            <h5 className="text-[10.5px] font-sans font-semibold tracking-wide text-gray-500 uppercase flex-wrap items-center gap-1">
              <span>{lang === "it" ? "Snapshot Salvati" : "Saved Snapshot Points"}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
              <span>({snapshots.length})</span>
            </h5>

            {snapshots.length === 0 ? (
              <div className="border border-dashed border-gray-150 rounded-xl p-6 text-center text-gray-400">
                <FileJson className="mx-auto w-6 h-6 text-gray-300 mb-1.5 animate-pulse" />
                <p className="text-xs font-medium">{lang === "it" ? "Ancora nessun salvataggio presente" : "No saved scan reports yet"}</p>
                <p className="text-[10px] text-gray-400 mt-0.5">
                  {lang === "it" 
                    ? "Avvia una nuova scansione per registrare uno snapshot in automatico al completamento o importa un file .json."
                    : "Start a new scan campaign to record a snapshot automatically upon completion or import a .json file."}
                </p>
              </div>
            ) : (
              <div className="max-h-[290px] overflow-y-auto pr-1">
                {snapshots.map((snap, idx) => {
                  const isDefaultName = !snap.name || 
                    snap.name.toLowerCase().startsWith("scansione ") || 
                    snap.name.toLowerCase().startsWith("scan ") || 
                    snap.name.toLowerCase().startsWith("scan on");

                  const dateDisplay = new Date(snap.timestamp).toLocaleString(lang === "it" ? "it-IT" : undefined, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: lang !== "it"
                  });

                  const displayName = isDefaultName ? dateDisplay : snap.name;
                  
                  // Highlight if loaded currently
                  const isCurrentlyActiveInSession = currentJob && currentJob.id === `restored-${snap.id}`;

                  const startMs = snap.job?.startTime ? new Date(snap.job.startTime).getTime() : 0;
                  const endMs = snap.job?.endTime ? new Date(snap.job.endTime).getTime() : (snap.timestamp ? new Date(snap.timestamp).getTime() : 0);
                  const durationSecs = startMs > 0 && endMs >= startMs ? Math.max(0, Math.floor((endMs - startMs) / 1000)) : null;

                  const formatSnapDuration = (secs: number) => {
                    const m = Math.floor(secs / 60);
                    const s = secs % 60;
                    if (lang === "it") {
                      if (m > 0) return `${m} min e ${s} s`;
                      return `${s} s`;
                    } else {
                      if (m > 0) return `${m} min ${s} s`;
                      return `${s} s`;
                    }
                  };

                  return (
                    <div 
                      key={snap.id} 
                      className={`flex flex-col justify-between gap-2 transition-all ${
                        isCurrentlyActiveInSession 
                          ? "bg-indigo-50/20 px-3 py-3 border border-indigo-200/70 rounded-xl shadow-2xs translate-x-1 my-1.5" 
                          : `${idx % 2 === 0 ? "bg-white" : "bg-[#fcfbfa]"} px-3 py-2.5 border-b border-gray-100 last:border-b-0 hover:bg-[#f5f4ef]/60`
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center space-x-1.5">
                            <span className="text-xs font-sans font-bold text-gray-900 block truncate max-w-[155px]" title={displayName}>
                              {displayName}
                            </span>
                            {isCurrentlyActiveInSession && (
                              <span className="text-[8px] bg-indigo-100 text-indigo-700 px-1 py-0.2 rounded font-sans uppercase font-bold tracking-tight">
                                {lang === "it" ? "Caricato" : "Loaded"}
                              </span>
                            )}
                          </div>
                          {!isDefaultName ? (
                            <div className="flex items-center space-x-1.5 text-[9px] text-gray-400 mt-0.5">
                              <Calendar size={10} />
                              <span>{dateDisplay}</span>
                              {durationSecs !== null && durationSecs > 0 && (
                                <span className="text-gray-300">|</span>
                              )}
                              {durationSecs !== null && durationSecs > 0 && (
                                <span className="text-gray-500 font-mono tracking-tight" title={lang === "it" ? "Durata scansione" : "Scan duration"}>
                                  ⏱️ {formatSnapDuration(durationSecs)}
                                </span>
                              )}
                            </div>
                          ) : (
                            durationSecs !== null && durationSecs > 0 && (
                              <div className="flex items-center space-x-1.5 text-[9px] text-gray-500 mt-0.5 font-mono tracking-tight" title={lang === "it" ? "Durata scansione" : "Scan duration"}>
                                ⏱️ {formatSnapDuration(durationSecs)}
                              </div>
                            )
                          )}
                        </div>

                        {/* Action buttons */}
                        <div className="flex items-center space-x-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => onLoad(snap.id)}
                            className={`p-1 rounded text-gray-500 hover:text-indigo-600 hover:bg-gray-100 transition-colors cursor-pointer`}
                            title={lang === "it" ? "Carica questo snapshot nella tabella di controllo corrente" : "Load this snapshot into current view inspect table"}
                          >
                            <FolderOpen size={13} />
                          </button>
                          <button
                            onClick={() => handleDownloadCSV(snap)}
                            className="p-1 px-1.5 rounded text-[9px] font-bold text-gray-500 hover:text-emerald-600 hover:bg-gray-100 transition-colors cursor-pointer uppercase tracking-wider"
                            title={lang === "it" ? "Esporta risultati video in CSV" : "Export video results as CSV"}
                          >
                            CSV
                          </button>
                          <button
                            onClick={() => handleDownload(snap)}
                            className="p-1 px-1.5 rounded text-[9px] font-bold text-gray-500 hover:text-emerald-650 hover:bg-gray-100 transition-colors cursor-pointer uppercase tracking-wider"
                            title={lang === "it" ? "Scarica snapshot in formato JSON" : "Download snapshot as a JSON file"}
                          >
                            JSON
                          </button>
                          <button
                            onClick={() => onDelete(snap.id)}
                            className="p-1 rounded text-gray-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title={lang === "it" ? "Elimina record" : "Delete record"}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[9px] font-sans font-semibold text-gray-600 bg-gray-100 px-1.5 py-0.5 rounded-sm">
                          {snap.pagesScanned} pg
                        </span>
                        <span className="text-[9px] font-sans font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-sm" title={lang === "it" ? "Video attivi online" : "Active working videos"}>
                          {snap.onlineCount} {lang === "it" ? "online" : "online"}
                        </span>
                        {snap.offlineCount > 0 && (
                          <span className="text-[9px] font-sans font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded-sm" title={lang === "it" ? "Video offline o rimossi" : "Offline or removed videos"}>
                            {snap.offlineCount} {lang === "it" ? "offline/rimossi" : "offline"}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Session Trash Bin (Undelete List) */}
          {deletedSnapshotsBin && deletedSnapshotsBin.length > 0 && (
            <div className="mt-4 pt-3 border-t border-dashed border-gray-150">
              <div className="flex items-center justify-between mb-2">
                <h5 className="text-[10.5px] font-sans font-bold tracking-wide text-amber-900/75 uppercase flex items-center gap-1.5">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  <span>
                    {(isWinApp || isMacApp)
                      ? (lang === "it" ? "Cestino (Ripristinabili)" : "Trash Bin (Restorable)")
                      : (lang === "it" ? "Cestino della sessione (Ripristinabili)" : "Session Deleted Bin (Restorable)")}
                  </span>
                  <span className="text-[9px] font-mono lowercase text-gray-400 font-normal">({deletedSnapshotsBin.length})</span>
                </h5>
                {onEmptyTrash && (
                  <button
                    type="button"
                    onClick={() => {
                      const confirmMsg = lang === "it" 
                        ? "Sei sicuro di voler svuotare il cestino? Questa azione è irreversibile." 
                        : "Are you sure you want to empty the trash? This action cannot be undone.";
                      if (window.confirm(confirmMsg)) {
                        onEmptyTrash();
                        showMessage(
                          lang === "it" ? "Cestino svuotato." : "Trash emptied.",
                          "success"
                        );
                      }
                    }}
                    className="text-[9px] font-extrabold text-rose-600 hover:text-rose-800 transition-colors flex items-center gap-1 cursor-pointer uppercase tracking-wider bg-rose-50 hover:bg-rose-100/50 border border-rose-200/50 px-2 py-0.5 rounded"
                  >
                    <Trash2 size={10} />
                    <span>{lang === "it" ? "Svuota Cestino" : "Empty Trash"}</span>
                  </button>
                )}
              </div>
              <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
                {deletedSnapshotsBin.map((binSnap) => (
                  <div 
                    key={binSnap.id} 
                    className="flex items-center justify-between text-[11px] bg-amber-50/40 border border-amber-100 rounded-lg px-3 py-1.5 hover:bg-amber-100/10 transition-all duration-200"
                  >
                    <div className="truncate max-w-[200px] md:max-w-[400px]">
                      <span className="font-semibold text-gray-800" title={binSnap.name}>{binSnap.name}</span>
                      <span className="text-[9px] text-gray-400 block tracking-tight">
                        {new Date(binSnap.timestamp).toLocaleDateString(lang === "it" ? "it-IT" : undefined, {
                          month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (onRestoreSnapshot) {
                          try {
                            await onRestoreSnapshot(binSnap);
                            showMessage(
                              lang === "it" 
                                ? `Snapshot "${binSnap.name}" ripristinato con successo!` 
                                : `Snapshot "${binSnap.name}" restored successfully!`, 
                              "success"
                            );
                          } catch (e) {
                            showMessage(
                              lang === "it" ? "Impossibile ripristinare lo snapshot." : "Restore failed.", 
                              "error"
                            );
                          }
                        }
                      }}
                      className="text-[9px] font-extrabold tracking-tight bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1 rounded transition-colors cursor-pointer flex items-center gap-1 uppercase"
                    >
                      <span>Undo</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Import option aligned to the right inside the expanded section */}
          <div className="mt-4 pt-3 border-t border-gray-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <input 
              type="file" 
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".json"
              className="hidden" 
            />

            {(isMacApp || isWinApp) && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiClient.system.openFolder("snapshots");
                    if (!res.success) {
                      showMessage(
                        lang === "it" 
                          ? `Impossibile aprire la cartella.` 
                          : `Failed to open folder.`,
                        "error"
                      );
                    }
                  } catch (e: any) {
                    showMessage(
                      lang === "it" 
                        ? `Errore di rete nell'apertura della cartella.` 
                        : `Network error opening folder.`,
                      "error"
                    );
                  }
                }}
                className="text-[10.5px] font-sans font-bold tracking-tight bg-white text-gray-700 h-8 border border-gray-200 px-3 py-1.5 rounded-lg flex items-center justify-center sm:justify-start gap-1.5 hover:bg-gray-50 hover:border-gray-300 active:bg-gray-100 cursor-pointer transition-all shadow-3xs w-full sm:w-auto sm:mr-auto"
                title={lang === "it" ? "Apri la cartella che sul computer contiene gli snapshot" : "Open the computer directory containing the snapshots"}
              >
                <FolderOpen size={12} className="text-gray-500" />
                <span>
                  {lang === "it" ? "Mostra nella cartella" : "Show in folder"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="text-[10.5px] font-sans font-bold tracking-tight bg-white text-gray-700 h-8 border border-gray-200 px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:bg-gray-50 hover:border-gray-300 active:bg-gray-100 cursor-pointer disabled:opacity-50 transition-all shadow-3xs w-full sm:w-auto"
              title={lang === "it" ? "Importa un file JSON di snapshot precedentemente salvato (.json)" : "Import a previously saved JSON snapshot file (.json)"}
            >
              <Upload size={12} className="text-gray-500" />
              <span>
                {lang === "it" ? "Importa Scansione da File (.json)" : "Import Scan from File (.json)"}
              </span>
            </button>

            {snapshots.length > 0 && onDeleteAll && (
              <button
                type="button"
                onClick={() => setIsConfirmingDeleteAll(true)}
                className="text-[10.5px] font-sans font-bold text-rose-750 bg-white border border-rose-200/50 h-8 px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 hover:bg-rose-50/50 hover:border-rose-300 cursor-pointer disabled:opacity-50 transition-all shadow-3xs w-full sm:w-auto"
                title={lang === "it" ? "Cancella tutti gli snapshot dall'elenco attivo" : "Delete all snapshot entries from active list"}
              >
                <Trash2 size={12} className="text-rose-500 animate-pulse" />
                <span>
                  {lang === "it" ? "Cancella tutto" : "Delete All"}
                </span>
              </button>
            )}
          </div>

          {/* Local storage saving configuration (Mac / Win App desktop mode only) */}
          {(isMacApp || isWinApp) && (
            <div className="border border-amber-200/50 rounded-xl p-3 mt-4 bg-amber-50/10 shadow-3xs text-left">
              <div className="flex items-center justify-between mb-2 select-none">
                <span className="text-[10.5px] font-sans font-semibold tracking-wide text-amber-900/90 uppercase flex items-center gap-1">
                  <span>📁</span>
                  <span>{lang === "it" ? "Cartella di salvataggio snapshots" : "Snapshots Folder"}</span>
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <p className="text-[10px] text-gray-500 mb-1 leading-normal">
                    {lang === "it" 
                      ? "I file dello storico delle scansioni (snapshots-history.json) vengono salvati in questa cartella:"
                      : "Your scan history files (snapshots-history.json) are saved in this folder:"}
                  </p>
                  <div className="font-mono text-[9.5px] break-all bg-white border border-gray-150 px-2 py-1.5 rounded-md text-gray-700 select-all leading-normal max-h-16 overflow-y-auto">
                    {snapshotsDirInfo ? snapshotsDirInfo.customDir : (lang === "it" ? "Caricamento percorso..." : "Loading path...")}
                  </div>
                </div>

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
              </div>
            </div>
          )}


        </div>
      )}

      {/* MODAL PER IL DOWNLOAD DI WINDOWS APP CHUNKED (EVITA ERRORE 500 SUI PROXY) */}
      {showDownloadModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-250 cursor-pointer"
          onClick={() => setShowDownloadModal(false)}
        >
          <div 
            className="bg-white border border-gray-200 rounded-2xl w-full max-w-xl shadow-2xl p-6 flex flex-col max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-250 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-150 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center text-amber-600">
                  <Download size={18} />
                </div>
                <div className="text-left">
                  <h3 className="text-base font-sans font-extrabold tracking-tight text-gray-900 leading-tight">
                    {lang === "it" ? "Download App Portatile Windows" : "Download Portable Windows App"}
                  </h3>
                  <p className="text-[10px] text-gray-400 font-sans">
                    {lang === "it" ? "Risoluzione del limite di download della piattaforma cloud" : "Bypass platform cloud file limit"}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setShowDownloadModal(false)}
                className="w-7 h-7 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-600 transition-colors cursor-pointer text-sm font-sans"
              >
                ✕
              </button>
            </div>

            {/* Note explanatory */}
            <div className="bg-amber-50/70 border border-amber-200/50 rounded-xl p-3 text-left leading-relaxed mb-4">
              <strong className="block font-sans font-bold text-xs mb-0.5 text-amber-950">
                {lang === "it" ? "ℹ️ Perché questa modalità?" : "ℹ️ Why this method?"}
              </strong>
              <p className="text-[11px] text-amber-900 font-sans">
                {lang === "it" ? (
                  <span>
                    L'applicazione originale per Windows pesa <strong>246 MB</strong>. I server cloud pongono un limite di sicurezza sul download dei file di grandi dimensioni, bloccando il file intero con un Errore 500. Abbiamo risolto dividendo l'app in segmenti leggeri da <strong>12 MB</strong> che si scaricano all'istante senza interruzioni!
                  </span>
                ) : (
                  <span>
                    The original Windows package is <strong>246 MB</strong>. The cloud platform sets a strict single-file size download limit, raising a 500 error for large files. We bypassed this by splitting it into small <strong>12 MB</strong> segments that download instantly without interruption!
                  </span>
                )}
              </p>
            </div>

            {/* Steps indicator */}
            <div className="space-y-4 text-left">
              {/* Step 1 */}
              <div className="border border-gray-150 rounded-xl p-3 bg-gray-50/50">
                <span className="inline-flex items-center justify-center bg-gray-900 text-white font-mono text-[9px] font-bold w-4 h-4 rounded-full mr-1.5 align-middle">
                  1
                </span>
                <span className="font-sans font-semibold text-xs text-gray-800 align-middle">
                  {lang === "it" ? "Scarica lo script per unire i file:" : "Download the merge script:"}
                </span>
                <div className="mt-2 text-left">
                  <a 
                    href="/api/download-windows/combiner-script"
                    download="Unisci_App_Windows.bat"
                    className="inline-flex items-center gap-1 bg-gray-900 hover:bg-black text-white text-[10px] font-sans font-extrabold px-3 py-1.5 rounded-lg cursor-pointer transition-colors shadow-2xs"
                  >
                    <span>➔ {lang === "it" ? "Scarica: Unisci_App_Windows.bat" : "Download: Unisci_App_Windows.bat"}</span>
                  </a>
                </div>
              </div>

              {/* Step 2 */}
              <div className="border border-gray-150 rounded-xl p-3 bg-gray-50/50">
                <div className="mb-1.5">
                  <span className="inline-flex items-center justify-center bg-gray-900 text-white font-mono text-[9px] font-bold w-4 h-4 rounded-full mr-1.5 align-middle">
                    2
                  </span>
                  <span className="font-sans font-semibold text-xs text-gray-800 align-middle">
                    {lang === "it" ? "Scarica i segmenti dell'applicazione (fai clic su ognuno):" : "Download the application segments (click each one):"}
                  </span>
                </div>
                <p className="text-[10px] text-gray-400 font-sans mb-2">
                  {lang === "it" ? "Salvali tutti nella stessa cartella insieme allo script scaricato al punto 1." : "Save them all in the same folder where you downloaded 'Unisci_App_Windows.bat'."}
                </p>

                {isLoadingDownloadInfo ? (
                  <div className="flex items-center justify-center py-4 gap-2 text-xs text-gray-400 font-sans">
                    <span className="w-4 h-4 border-2 border-amber-600 border-t-transparent rounded-full animate-spin"></span>
                    <span>{lang === "it" ? "Lettura configurazione segmenti..." : "Retrieving segment configurations..."}</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 max-h-48 overflow-y-auto p-0.5">
                    {Array.from({ length: downloadInfo?.totalChunks || 21 }).map((_, i) => {
                      const isLast = downloadInfo ? i === downloadInfo.totalChunks - 1 : false;
                      const sizeLabel = downloadInfo 
                        ? isLast 
                          ? `${((downloadInfo.totalSize - (downloadInfo.totalChunks - 1) * downloadInfo.chunkSize) / 1024 / 1024).toFixed(1)} MB`
                          : `${(downloadInfo.chunkSize / 1024 / 1024).toFixed(0)} MB`
                        : "12 MB";
                      return (
                        <a
                          key={i}
                          href={`/api/download-windows/part/${i}`}
                          download={`Luis_Bacalov_Tracker_Windows_Portable.part${i}`}
                          className="flex flex-col items-center justify-center gap-0.5 bg-white hover:bg-amber-50 border border-gray-200 hover:border-amber-200 py-1.5 px-1 rounded-lg text-center cursor-pointer transition-all shadow-3xs"
                        >
                          <span className="text-[8px] font-mono leading-none text-gray-400">PART</span>
                          <span className="text-[11px] font-mono font-bold leading-none text-gray-800">{i}</span>
                          <span className="text-[8px] font-mono leading-none text-gray-500">{sizeLabel}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Step 3 */}
              <div className="border border-gray-150 rounded-xl p-3 bg-gray-50/50">
                <span className="inline-flex items-center justify-center bg-gray-900 text-white font-mono text-[9px] font-bold w-4 h-4 rounded-full mr-1.5 align-middle">
                  3
                </span>
                <span className="font-sans font-semibold text-xs text-gray-800 align-middle">
                  {lang === "it" ? "Riassembla ed avvia:" : "Reassemble and launch:"}
                </span>
                <p className="text-[11px] text-gray-500 font-sans mt-1.5 leading-relaxed">
                  {lang === "it" ? (
                    <span>
                      Fai <strong>doppio clic</strong> sul file <code>Unisci_App_Windows.bat</code> sul tuo PC. <br />
                      Si aprirà una finestra che unirà istantaneamente i pezzi ricreando il file <strong><code>LB_com_Tracker_Windows_Portable.zip</code></strong> completo.<br />
                      Estrailo normalmente sul tuo computer ed avvia il file <code>LB.com Tracker.exe</code>!
                    </span>
                  ) : (
                    <span>
                      Simply <strong>double-click</strong> the <code>Unisci_App_Windows.bat</code> script. <br />
                      It will instantly merge the pieces into the complete <strong><code>LB_com_Tracker_Windows_Portable.zip</code></strong>.<br />
                      Extract it on your computer and run <code>LB.com Tracker.exe</code>!
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="mt-4 pt-3 border-t border-gray-150 flex justify-end">
              <button
                type="button"
                onClick={() => setShowDownloadModal(false)}
                className="bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-sans font-semibold px-4 py-1.5 rounded-xl cursor-pointer transition-colors"
              >
                {lang === "it" ? "Chiudi" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation modal for Delete All snapshots, styled elegantly as requested */}
      {isConfirmingDeleteAll && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-gray-100 text-center animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-rose-100">
              <Trash2 className="w-5 h-5 text-rose-600 animate-pulse" />
            </div>
            <h4 className="text-sm font-sans font-extrabold text-gray-900 mb-2 uppercase tracking-wider">
              {lang === "it" ? "Cancella tutti gli snapshot dello storico?" : "Clear all snapshots from history?"}
            </h4>
            <p className="text-[11.5px] font-sans text-gray-500 mb-6 leading-relaxed">
              {lang === "it"
                ? "Tutti gli snapshot verranno spostati nel Cestino."
                : "All snapshots will be moved to the Trash bin."}
            </p>
            <div className="flex items-center gap-3 justify-center">
              <button
                type="button"
                onClick={async () => {
                  if (onDeleteAll) {
                    try {
                      await onDeleteAll();
                      showMessage(
                        lang === "it"
                          ? "Tutti gli snapshot sono stati spostati nel Cestino."
                          : "All snapshots have been moved to the Trash bin.",
                        "success"
                      );
                    } catch (err) {
                      showMessage(
                        lang === "it" ? "Impossibile cancellare tutto." : "Failed to delete all.",
                        "error"
                      );
                    }
                  }
                  setIsConfirmingDeleteAll(false);
                }}
                className="flex-1 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white text-xs font-sans font-bold py-2 px-4 rounded-xl cursor-pointer transition-colors shadow-2xs"
              >
                {lang === "it" ? "Sì, cancella" : "Yes, delete"}
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmingDeleteAll(false)}
                className="flex-1 bg-gray-150 hover:bg-gray-200 active:bg-gray-300 text-gray-700 text-xs font-sans font-bold py-2 px-4 rounded-xl cursor-pointer transition-colors"
              >
                {lang === "it" ? "Annulla" : "Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
