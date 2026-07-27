import { useState, useEffect, useRef, useMemo, ReactNode } from "react";
import { 
  Search, 
  Settings, 
  Play, 
  Square, 
  RefreshCw, 
  Globe, 
  FileText, 
  Youtube, 
  Database,
  Terminal,
  ArrowRight,
  HelpCircle,
  Sparkles,
  Layers,
  Check,
  ChevronRight
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { CrawlJobState, YouTubeVideo, ScannedPage, CrawlSnapshot } from "../types";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  lang: "en" | "it";
  setLang: (lang: "en" | "it") => void;
  job: CrawlJobState | null;
  videos: YouTubeVideo[];
  snapshots: CrawlSnapshot[];
  onStartCrawl: (url: string, limit: number) => void;
  onStopCrawl: () => void;
  onClearCrawl: () => void;
  onSearchVideo: (searchVal: string) => void;
  onSearchPage: (searchVal: string) => void;
  onToggleAdvancedSettings?: () => void;
  onOpenSnapshotManager?: () => void;
  isMacApp?: boolean;
}

interface PaletteAction {
  id: string;
  category: "actions" | "videos" | "pages";
  title: string;
  subtitle?: string;
  icon: ReactNode;
  handler: () => void;
}

export default function CommandPalette({
  isOpen,
  onClose,
  lang,
  setLang,
  job,
  videos,
  snapshots,
  onStartCrawl,
  onStopCrawl,
  onClearCrawl,
  onSearchVideo,
  onSearchPage,
  onToggleAdvancedSettings,
  onOpenSnapshotManager,
  isMacApp = false
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Reset indices on query or open change
  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      // Let transition play slightly before focusing to ensure smooth layout render
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Build items lists static actions
  const actions: PaletteAction[] = useMemo(() => {
    const isRunning = job?.status === "running";
    const acts: PaletteAction[] = [];

    // Lang toggle action
    acts.push({
      id: "toggle-lang",
      category: "actions",
      title: lang === "it" ? "Switch language to English" : "Cambia lingua in Italiano",
      subtitle: lang === "it" ? "Imposta l'interfaccia in inglese" : "Set interface to Italian",
      icon: <Globe size={16} className="text-amber-600" />,
      handler: () => {
        setLang(lang === "it" ? "en" : "it");
      }
    });

    // Crawl actions
    if (!isRunning) {
      acts.push({
        id: "start-crawl",
        category: "actions",
        title: lang === "it" ? "Avvia Scansione (Start Crawl)" : "Start Crawler Scan",
        subtitle: lang === "it" ? `Avvia scansione su ${job?.targetUrl || "luisbacalov.com"}` : `Scan target domain`,
        icon: <Play size={16} className="text-emerald-600" />,
        handler: () => {
          onStartCrawl(job?.targetUrl || "https://luisbacalov.com", job?.pageLimit || 1800);
        }
      });
    } else {
      acts.push({
        id: "stop-crawl",
        category: "actions",
        title: lang === "it" ? "Interrompi Scansione" : "Stop Crawler Scan",
        subtitle: lang === "it" ? "Ferma immediatamente l'analisi corrente" : "Stop current scanning run",
        icon: <Square size={16} className="text-red-650" />,
        handler: () => {
          onStopCrawl();
        }
      });
    }

    // Toggle advanced settings
    if (onToggleAdvancedSettings) {
      acts.push({
        id: "toggle-advanced",
        category: "actions",
        title: lang === "it" ? "Impostazioni Avanzate Scansione" : "Crawl Configuration",
        subtitle: lang === "it" ? "Mostra/Nascondi parametri di buffer" : "Toggle page limit and custom domains",
        icon: <Settings size={16} className="text-amber-700 hover:rotate-45 transition-transform" />,
        handler: () => {
          onToggleAdvancedSettings();
        }
      });
    }

    // Clear crawler cache
    acts.push({
      id: "clear-crawl",
      category: "actions",
      title: lang === "it" ? "Svuota e Pulisci Risultati" : "Reset Scan Results",
      subtitle: lang === "it" ? "Resetta lo stato della scansione corrente" : "Reset and clear gathered records from grid",
      icon: <RefreshCw size={16} className="text-gray-400" />,
      handler: () => {
        onClearCrawl();
      }
    });

    // Snapshot Manager spotlight trigger
    if (onOpenSnapshotManager) {
      acts.push({
        id: "open-snapshots",
        category: "actions",
        title: lang === "it" ? "Gestione Snapshot & Cronologia" : "Open Local Snapshot History",
        subtitle: lang === "it" ? "Visualizza la cronologia degli archivi salvati" : "Manage snapshots history in database",
        icon: <Layers size={16} className="text-amber-800" />,
        handler: () => {
          onOpenSnapshotManager();
        }
      });
    }

    return acts;
  }, [lang, job, onToggleAdvancedSettings, onOpenSnapshotManager]);

  // Combined searchable actions, videos and pages
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();

    // 1. Match Actions
    const matchedActions = actions.filter(act => 
      act.title.toLowerCase().includes(q) || 
      (act.subtitle && act.subtitle.toLowerCase().includes(q))
    );

    // 2. Match YouTube Videos (Max 5 to keep overlay compact)
    const matchedVideos: PaletteAction[] = [];
    if (videos && videos.length > 0) {
      const uniqueHits = videos.filter(video => {
        const titleMatch = video.status?.title?.toLowerCase().includes(q) || false;
        const authorMatch = video.status?.author?.toLowerCase().includes(q) || false;
        const idMatch = video.id.toLowerCase().includes(q);
        return q === "" ? true : (titleMatch || authorMatch || idMatch);
      });

      // Map to PaletteAction
      uniqueHits.slice(0, 5).forEach(video => {
        const title = video.status?.title || `${lang === "it" ? "Video YouTube" : "YouTube Video"} (${video.id})`;
        const subtitle = video.status?.author 
          ? `${lang === "it" ? "Canale" : "Channel"}: ${video.status.author} · ID: ${video.id}` 
          : `ID: ${video.id} · Discovered on ${video.foundOnPages?.length || 0} pages`;
        
        matchedVideos.push({
          id: `video-${video.id}`,
          category: "videos",
          title,
          subtitle,
          icon: <Youtube size={16} className={`${video.status?.online === false ? "text-red-500" : "text-[#EA580C]"}`} />,
          handler: () => {
            onSearchVideo(video.id);
          }
        });
      });
    }

    // 3. Match Pages (Max 5 to keep compact)
    const matchedPages: PaletteAction[] = [];
    if (job?.scannedPages && job.scannedPages.length > 0) {
      const pageHits = job.scannedPages.filter(page => {
        const urlMatch = page.url.toLowerCase().includes(q);
        const titleMatch = page.title?.toLowerCase().includes(q) || false;
        return q === "" ? true : (urlMatch || titleMatch);
      });

      pageHits.slice(0, 5).forEach((page, index) => {
        const title = page.title || page.url.replace(/https?:\/\/(www\.)?/, "");
        const subtitle = `Status: ${page.status} · YouTube links inside: ${page.videosCount}`;
        matchedPages.push({
          id: `page-${index}`,
          category: "pages",
          title,
          subtitle,
          icon: <FileText size={16} className="text-gray-400" />,
          handler: () => {
            onSearchPage(page.url);
          }
        });
      });
    }

    return [...matchedActions, ...matchedVideos, ...matchedPages];
  }, [query, actions, videos, job?.scannedPages, lang, onSearchVideo, onSearchPage]);

  // Adjust Selection limits
  useEffect(() => {
    if (selectedIndex >= filteredItems.length) {
      setSelectedIndex(Math.max(0, filteredItems.length - 1));
    }
  }, [filteredItems, selectedIndex]);

  // Keyboard navigation inside Palette modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex(prev => (prev + 1) % Math.max(1, filteredItems.length));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex(prev => (prev - 1 + filteredItems.length) % Math.max(1, filteredItems.length));
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (filteredItems[selectedIndex]) {
          filteredItems[selectedIndex].handler();
          onClose();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, filteredItems, selectedIndex, onClose]);

  // Handle auto-scroll of selected items into view inside dropdown viewport container
  useEffect(() => {
    const selectedElement = listRef.current?.querySelector(`[data-index="${selectedIndex}"]`);
    if (selectedElement) {
      selectedElement.scrollIntoView({
        block: "nearest",
        behavior: "smooth"
      });
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div 
        id="command-palette-root"
        className="fixed inset-0 z-50 overflow-y-auto flex items-start justify-center pt-[15vh] px-4"
      >
        {/* Transparent backdrop blurring the active application state */}
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 bg-[#000000]/62 backdrop-blur-sm"
        />

        {/* Spotlight-like elegant modal window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -8 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="relative bg-[#18181a] border border-[#ffffff]/10 w-full max-w-xl rounded-xl shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] overflow-hidden font-sans z-10"
        >
          {/* Header search input section */}
          <div className="flex items-center space-x-3 px-4 py-3.5 border-b border-[#ffffff]/10 bg-[#1f1f23]">
            <Search size={18} className="text-gray-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === "it" ? "Digita per cercare comandi, video o pagine..." : "Type to filter features, videos or pages..."}
              className="bg-transparent text-[13.5px] text-gray-100 placeholder-gray-500 w-full focus:outline-none antialiased"
              autoComplete="off"
              spellCheck="false"
            />
            <div className="flex items-center space-x-1 shrink-0">
              <span className="text-[9px] font-mono text-gray-500 border border-white/10 px-1.5 py-0.5 rounded bg-black/30">ESC</span>
            </div>
          </div>

          {/* Core scrollable items list area */}
          <div 
            ref={listRef}
            className="max-h-[380px] overflow-y-auto py-2.5 divide-y divide-white/5"
          >
            {filteredItems.length === 0 ? (
              <div className="py-12 text-center text-gray-500 text-xs font-sans flex flex-col items-center justify-center space-y-2">
                <HelpCircle size={22} className="text-gray-600 animate-pulse" />
                <span>{lang === "it" ? "Nessun risultato corrispondente cercato" : "No matching results found"}</span>
              </div>
            ) : (
              // Structured categorization rendering
              <div className="space-y-3.5">
                {/* Categorized renders: Actions */}
                {filteredItems.some(i => i.category === "actions") && (
                  <div>
                    <div className="px-4 py-1 text-[9px] font-mono font-bold uppercase tracking-[0.2em] text-amber-600/90 select-none">
                      {lang === "it" ? "Azioni & Strumenti" : "Actions & Tools"}
                    </div>
                    <div className="mt-1">
                      {filteredItems
                        .map((item, flatIdx) => ({ item, flatIdx }))
                        .filter(({ item }) => item.category === "actions")
                        .map(({ item, flatIdx }) => {
                          const isSelected = flatIdx === selectedIndex;
                          return (
                            <div
                              key={item.id}
                              data-index={flatIdx}
                              onClick={() => {
                                item.handler();
                                onClose();
                              }}
                              className={`flex items-center justify-between px-4 py-2 cursor-pointer select-none transition-all duration-150 ${
                                isSelected 
                                  ? "bg-amber-600/10 text-white border-l-2 border-[#b49e7a] pl-3.5" 
                                  : "text-gray-300 hover:bg-white/3"
                              }`}
                              onMouseEnter={() => setSelectedIndex(flatIdx)}
                            >
                              <div className="flex items-center space-x-3 min-w-0">
                                <div className="shrink-0">{item.icon}</div>
                                <div className="min-w-0">
                                  <div className="text-[12.5px] font-sans font-medium tracking-tight text-white">
                                    {item.title}
                                  </div>
                                  {item.subtitle && (
                                    <div className="text-[10px] text-gray-500 font-sans truncate mt-0.5">
                                      {item.subtitle}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {isSelected && (
                                <ChevronRight size={14} className="text-[#b49e7a] mr-1 shrink-0" />
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Categorized renders: YouTube Embedded Videos found on site */}
                {filteredItems.some(i => i.category === "videos") && (
                  <div>
                    <div className="px-4 py-1 text-[9px] font-mono font-bold uppercase tracking-[0.2em] text-[#EA580C] select-none">
                      {lang === "it" ? "Video Rilevati" : "YouTube Videos Found"}
                    </div>
                    <div className="mt-1">
                      {filteredItems
                        .map((item, flatIdx) => ({ item, flatIdx }))
                        .filter(({ item }) => item.category === "videos")
                        .map(({ item, flatIdx }) => {
                          const isSelected = flatIdx === selectedIndex;
                          return (
                            <div
                              key={item.id}
                              data-index={flatIdx}
                              onClick={() => {
                                item.handler();
                                onClose();
                              }}
                              className={`flex items-center justify-between px-4 py-2 cursor-pointer select-none transition-all duration-150 ${
                                isSelected 
                                  ? "bg-[#EA580C]/10 text-white border-l-2 border-[#EA580C] pl-3.5" 
                                  : "text-gray-300 hover:bg-white/3"
                              }`}
                              onMouseEnter={() => setSelectedIndex(flatIdx)}
                            >
                              <div className="flex items-center space-x-3 min-w-0">
                                <div className="shrink-0">{item.icon}</div>
                                <div className="min-w-0">
                                  <div className="text-[12px] font-sans font-medium tracking-tight text-white truncate max-w-[420px]">
                                    {item.title}
                                  </div>
                                  {item.subtitle && (
                                    <div className="text-[9.5px] text-gray-500 font-mono truncate mt-0.5">
                                      {item.subtitle}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {isSelected && (
                                <ChevronRight size={14} className="text-[#EA580C] mr-1 shrink-0" />
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Categorized renders: Scanned URL resource pages checklist */}
                {filteredItems.some(i => i.category === "pages") && (
                  <div>
                    <div className="px-4 py-1 text-[9px] font-mono font-bold uppercase tracking-[0.2em] text-teal-600 select-none">
                      {lang === "it" ? "Pagine Analizzate" : "Scanned Pages"}
                    </div>
                    <div className="mt-1">
                      {filteredItems
                        .map((item, flatIdx) => ({ item, flatIdx }))
                        .filter(({ item }) => item.category === "pages")
                        .map(({ item, flatIdx }) => {
                          const isSelected = flatIdx === selectedIndex;
                          return (
                            <div
                              key={item.id}
                              data-index={flatIdx}
                              onClick={() => {
                                item.handler();
                                onClose();
                              }}
                              className={`flex items-center justify-between px-4 py-2 cursor-pointer select-none transition-all duration-150 ${
                                isSelected 
                                  ? "bg-teal-600/10 text-white border-l-2 border-teal-500 pl-3.5" 
                                  : "text-gray-300 hover:bg-white/3"
                              }`}
                              onMouseEnter={() => setSelectedIndex(flatIdx)}
                            >
                              <div className="flex items-center space-x-3 min-w-0">
                                <div className="shrink-0">{item.icon}</div>
                                <div className="min-w-0">
                                  <div className="text-[12px] font-sans font-medium tracking-tight text-white truncate max-w-[420px]">
                                    {item.title}
                                  </div>
                                  {item.subtitle && (
                                    <div className="text-[9.5px] text-gray-500 font-mono truncate mt-0.5">
                                      {item.subtitle}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {isSelected && (
                                <ChevronRight size={14} className="text-teal-500 mr-1 shrink-0" />
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Keyboard shortcut footer bar */}
          <div className="px-4 py-2.5 bg-[#121214] border-t border-[#ffffff]/10 flex items-center justify-between text-[10px] text-gray-500 select-none">
            <div className="flex items-center space-x-3.5">
              <span>
                <kbd className="font-mono text-[9px] border border-white/10 px-1 py-0.5 rounded bg-black/40 mr-1">↑↓</kbd> 
                {lang === "it" ? "Seleziona" : "Navigate"}
              </span>
              <span>
                <kbd className="font-mono text-[9px] border border-white/10 px-1 py-0.5 rounded bg-black/40 mr-1">Enter</kbd> 
                {lang === "it" ? "Conferma" : "Confirm"}
              </span>
            </div>
            <div>
              <span className="font-serif italic text-[#b49e7a] text-[10.5px]">
                Maestro Luis Bacalov Spotlight
              </span>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
