import { useState, useMemo } from "react";
import { Compass, CheckCircle, Clock, XCircle, Film, RefreshCw, ChevronUp, ChevronDown, Search, ExternalLink, Filter, X, AlertTriangle, Info } from "lucide-react";
import { ScannedPage } from "../types";
import { translations } from "../lib/translations";
import { getChronoSortKey, getSlugFromUrl, decodeHtmlEntities } from "../lib/chronology";

const NUMERIC_ID_MAP: Record<string, string> = {
  "3381": "nuove-canzoni-damore",
  "3384": "angiolina-la-prima-compagnia",
  "3372": "nuove-canzoni-damore",
  "3518": "roberta",
  "3526": "roberta",
  "3529": "roberta",
  "3532": "notte-di-ferragosto",
  "3542": "notte-di-ferragosto",
  "3544": "notte-di-ferragosto",
  "3593": "la-valigia-blu",
  "3633": "la-valigia-blu",
  "3635": "la-valigia-blu",
  "3806": "la-meravigliosa-avventura-di-carlos-gardel",
  "3799": "la-meravigliosa-avventura-di-carlos-gardel",
  "3814": "la-meravigliosa-avventura-di-carlos-gardel",
  "3895": "tango-e-dintorni",
  "3906": "tango-e-dintorni",
  "3888": "tango-e-dintorni",
  "3909": "desbandes",
  "3913": "desbandes",
  "3915": "desbandes",
  "3992": "trio-per-archi",
  "3994": "trio-per-archi",
  "3996": "trio-per-archi",
  "4026": "xena-tango",
  "4033": "xena-tango",
  "4035": "xena-tango",
  "4281": "auguri-a-te",
  "4287": "auguri-a-te",
  "4289": "auguri-a-te",
  "4391": "la-terza-luna",
  "4399": "la-terza-luna",
  "4401": "la-terza-luna",
  "4403": "electronia",
  "4413": "electronia",
  "4416": "electronia",
  "3274": "come-un-pierrot",
  "3283": "come-un-pierrot",
  "3285": "come-un-pierrot",
  "3306": "meglio-il-madison",
  "3311": "meglio-il-madison",
  "3316": "meglio-il-madison",
  "3433": "lultimo-appuntamento",
  "3438": "lultimo-appuntamento",
  "3440": "lultimo-appuntamento",
  "3442": "san-francesco",
  "3452": "san-francesco",
  "3456": "san-francesco",
  "3458": "un-ricordo-per-te",
  "3464": "un-ricordo-per-te",
  "3468": "un-ricordo-per-te",
  "3651": "anche-tu",
  "3658": "anche-tu",
  "3661": "anche-tu",
  "3760": "una-storia-cosi",
  "3766": "una-storia-cosi",
  "3768": "una-storia-cosi",
  "3843": "tu-mi-hai-baciato-laltra-sera",
  "3850": "tu-mi-hai-baciato-laltra-sera",
  "3852": "tu-mi-hai-baciato-laltra-sera",
  "3959": "incanto-del-circeo",
  "3961": "incanto-del-circeo",
  "1883": "master-discografia",
  "4066": "sotto-il-francobollo",
  "4068": "sotto-il-francobollo",
  "4104": "se-ti-senti-sola",
  "4108": "se-ti-senti-sola",
  "4111": "se-ti-senti-sola",
  "4198": "autobus",
  "4204": "autobus",
  "4206": "autobus",
  "4208": "non-serve-a-niente",
  "4213": "non-serve-a-niente",
  "4215": "non-serve-a-niente",
  "4224": "la-colomba",
  "4230": "la-colomba",
  "4232": "la-colomba",
  "4332": "i-tuoi-capricci",
  "4341": "i-tuoi-capricci",
  "4344": "i-tuoi-capricci",
  "4440": "ricordati-ancora",
  "4445": "ricordati-ancora",
  "4447": "ricordati-ancora",
  "3423": "sono-sempre-qui",
  "3429": "sono-sempre-qui",
  "3431": "sono-sempre-qui",
  "1797": "il-vangelo-secondo-matteo",
  "1821": "il-vangelo-secondo-matteo",
  "1823": "il-vangelo-secondo-matteo",
  "2697": "hotel-meina",
  "2706": "hotel-meina",
  "2709": "hotel-meina",
  "1910": "la-tregua",
  "1921": "la-tregua",
  "1926": "la-tregua",
  "2367": "i-figli-del-secolo",
  "2374": "i-figli-del-secolo",
  "2377": "i-figli-del-secolo",
  "2742": "caravaggio",
  "2751": "caravaggio",
  "2753": "caravaggio"
};

function getMappedUrl(url: string): string {
  let slug = getSlugFromUrl(url);

  // 1. Check if there's a ?p=XXXX parameter or ?post=XXXX
  try {
    const parsed = new URL(url);
    const pParam = parsed.searchParams.get("p") || parsed.searchParams.get("post");
    if (pParam && NUMERIC_ID_MAP[pParam]) {
      return `https://luisbacalov.com/produzione-artistica/${NUMERIC_ID_MAP[pParam]}/`;
    }
  } catch (e) {}

  // 2. If the slug itself is numeric, map it
  if (/^\d+$/.test(slug) && NUMERIC_ID_MAP[slug]) {
    return `https://luisbacalov.com/produzione-artistica/${NUMERIC_ID_MAP[slug]}/`;
  }

  return url;
}

interface PageListProps {
  pages: ScannedPage[];
  onRetryFailed?: () => void;
  isRetryingOrRunning?: boolean;
  lang: "en" | "it";
  isOpen?: boolean;
  onIsOpenChange?: (val: boolean) => void;
  statusFilter?: "all" | "scanned" | "failed";
  onStatusFilterChange?: (val: "all" | "scanned" | "failed") => void;
  search?: string;
  onSearchChange?: (val: string) => void;
  offlinePages?: any[];
}

export default function PageList({
  pages,
  onRetryFailed,
  isRetryingOrRunning,
  lang,
  isOpen: externalIsOpen,
  onIsOpenChange,
  statusFilter: externalStatusFilter,
  onStatusFilterChange,
  search: externalSearch,
  onSearchChange,
  offlinePages
}: PageListProps) {
  const [localIsOpen, setLocalIsOpen] = useState(false);
  const [localSearchQuery, setLocalSearchQuery] = useState("");
  const [localStatusFilter, setLocalStatusFilter] = useState<"all" | "scanned" | "failed">("all");
  const [selectedErrorPage, setSelectedErrorPage] = useState<ScannedPage | null>(null);

  const isOpen = typeof externalIsOpen === "boolean" ? externalIsOpen : localIsOpen;
  const statusFilter = typeof externalStatusFilter === "string" ? externalStatusFilter : localStatusFilter;
  const searchQuery = typeof externalSearch === "string" ? externalSearch : localSearchQuery;

  const setSearchQuery = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    else setLocalSearchQuery(val);
  };

  const setIsOpen = (val: boolean) => {
    if (onIsOpenChange) onIsOpenChange(val);
    else setLocalIsOpen(val);
  };

  const setStatusFilter = (val: "all" | "scanned" | "failed") => {
    if (onStatusFilterChange) onStatusFilterChange(val);
    else setLocalStatusFilter(val);
  };

  const t = translations[lang];

  // Sort pages so that Artistic Production shows at the top, matching visual order
  const sortedPages = useMemo(() => {
    const safePages = Array.isArray(pages) ? pages : [];
    return [...safePages].sort((a, b) => {
      const mappedUrlA = getMappedUrl(a.url);
      const mappedUrlB = getMappedUrl(b.url);
      
      const keyA = getChronoSortKey(mappedUrlA, a.title);
      const keyB = getChronoSortKey(mappedUrlB, b.title);

      if (keyA.group !== keyB.group) {
        return keyA.group - keyB.group;
      }
      if (keyA.numberVal !== keyB.numberVal) {
        return keyA.numberVal - keyB.numberVal;
      }
      if (keyA.langIndex !== keyB.langIndex) {
        return keyA.langIndex - keyB.langIndex;
      }
      return (a.title || a.url).localeCompare(b.title || b.url);
    });
  }, [pages]);

  const failedPagesCount = useMemo(() => {
    return sortedPages.filter((p) => p.status === "failed").length;
  }, [sortedPages]);

  const filteredPages = useMemo(() => {
    return sortedPages.filter(p => {
      const searchStr = searchQuery.toLowerCase();
      if (searchStr && !p.url.toLowerCase().includes(searchStr) && !(p.title && p.title.toLowerCase().includes(searchStr))) {
        return false;
      }
      if (statusFilter === "scanned" && p.status !== "scanned") return false;
      if (statusFilter === "failed" && p.status !== "failed") return false;
      return true;
    });
  }, [sortedPages, searchQuery, statusFilter]);

  return (
    <div className="bg-emerald-50/10 border border-emerald-200/35 rounded-2xl shadow-xs overflow-hidden" id="internal-scanned-pages-wrapper">
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="px-6 py-4 border-b border-emerald-200/30 bg-emerald-50/25 flex items-center justify-between cursor-pointer hover:bg-emerald-50/45 transition-colors"
      >
        <div>
          <h3 className="text-base font-sans font-semibold tracking-tight text-emerald-950">
            {t.scannedPagesTitle}
          </h3>
        </div>

        <div className="flex items-center space-x-3" onClick={(e) => e.stopPropagation()}>
          {failedPagesCount > 0 && onRetryFailed && (
            <button
              type="button"
              onClick={onRetryFailed}
              disabled={isRetryingOrRunning}
              className="flex items-center gap-2 px-2.5 h-8 bg-rose-50 hover:bg-rose-100 text-rose-700 disabled:opacity-60 border border-rose-200 rounded-lg text-[11px] font-bold transition-all cursor-pointer shadow-3xs"
              id="retry-failed-pages-btn"
              title={lang === "it" ? "Prova a scansionare nuovamente le pagine fallite per completare l'audit" : "Try to scan the failed pages again to complete the audit"}
            >
              <RefreshCw size={12} className={isRetryingOrRunning ? "animate-spin" : ""} />
              <span className="hidden sm:inline">{t.forceRetryBtn} ({failedPagesCount})</span>
              <span className="sm:hidden">Retry ({failedPagesCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="p-1.5 text-gray-400 hover:text-gray-600 rounded transition-colors cursor-pointer"
            title={isOpen ? (lang === "it" ? "Comprimi sezione" : "Collapse Section") : (lang === "it" ? "Espandi sezione" : "Expand Section")}
          >
            {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      {isOpen && (
        <>
          {/* Missing or Unreachable Pages Section */}
          {offlinePages && offlinePages.length > 0 && (
            <div className="mx-6 my-4 p-4.5 bg-rose-50/50 border border-rose-250/25 rounded-xl text-rose-950 font-sans">
              <div className="flex items-start gap-3">
                <div className="text-xl leading-none">⚠️</div>
                <div className="space-y-1 flex-1">
                  <h4 className="text-sm font-bold tracking-tight text-rose-900 uppercase">
                    {lang === "it" ? "Pagine Mancanti o Irraggiungibili" : "Missing or Unreachable Pages"} ({offlinePages.length})
                  </h4>
                  <p className="text-xs text-rose-750/90 leading-relaxed">
                    {lang === "it" 
                      ? "Queste pagine erano presenti e scansionate correttamente nel punto di confronto, ma ora risultano mancanti dall'albero del sito o hanno fallito il caricamento."
                      : "These pages were present and successfully audited in the baseline snapshot, but are now missing from the site tree or failed to load."}
                  </p>
                  
                  <div className="mt-3.5 divide-y divide-rose-100/60 max-h-48 overflow-y-auto border border-rose-200/40 rounded-lg bg-white/60">
                    {offlinePages.map((page, idx) => {
                      let displayPath = page.url;
                      try {
                        const parsed = new URL(page.url);
                        displayPath = parsed.pathname + parsed.search + parsed.hash;
                        if (displayPath === "") displayPath = "/";
                      } catch (e) {}
                      return (
                        <div key={page.url} className="py-2.5 px-3 flex items-center justify-between gap-4 hover:bg-white/80 transition-colors">
                          <div className="min-w-0 flex-1 text-left">
                            <div className="text-xs font-semibold text-rose-950 break-words whitespace-normal break-all" title={page.title || page.url}>
                              {decodeHtmlEntities(page.title) || (lang === "it" ? "Documento Senza Titolo" : "Untitled Document")}
                            </div>
                            <div className="text-[10px] font-mono text-rose-600/85 break-all whitespace-normal mt-0.5" title={page.url}>
                              {displayPath}
                            </div>
                          </div>
                          <a
                            href={page.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 text-rose-500 hover:text-rose-800 hover:bg-rose-100/60 rounded-md transition-colors"
                            title={lang === "it" ? "Apri nel browser" : "Open in browser"}
                          >
                            <ExternalLink size={13} />
                          </a>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="p-4 bg-white border-b border-gray-150 flex flex-col sm:flex-row gap-3 items-center justify-between">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
            <input 
              type="text" 
              placeholder={lang === "it" ? "Cerca per ID, URL o Titolo..." : "Search by ID, URL or Title..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-1.5 bg-white border border-gray-200 rounded-md text-xs text-gray-950 focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 shadow-2xs transition-all placeholder:text-gray-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-700 transition-colors cursor-pointer select-none"
                title={lang === "it" ? "Azzera ricerca" : "Clear search"}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center space-x-0.5 bg-gray-100/60 border border-gray-200 p-0.5 rounded-lg shadow-2xs">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`px-3 py-1 text-[10px] font-sans font-semibold rounded-md transition-all cursor-pointer ${
                statusFilter === "all" ? "bg-white text-gray-900 shadow-2xs border border-gray-200/80 font-bold" : "border border-transparent text-gray-500 hover:text-gray-950"
              }`}
            >
              {lang === "it" ? "Tutte" : "All"} ({sortedPages.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("scanned")}
              className={`px-3 py-1 text-[10px] font-sans font-semibold rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                statusFilter === "scanned" ? "bg-white text-emerald-700 shadow-2xs border border-emerald-100 font-bold" : "border border-transparent text-gray-500 hover:text-emerald-700"
              }`}
            >
              <CheckCircle size={12} />
              {lang === "it" ? "Online" : "Scanned"} ({sortedPages.filter((p) => p.status === "scanned").length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("failed")}
              className={`px-3 py-1 text-[10px] font-sans font-semibold rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                statusFilter === "failed" ? "bg-white text-rose-700 shadow-2xs border border-rose-100 font-bold" : "border border-transparent text-gray-500 hover:text-rose-700"
              }`}
            >
              <XCircle size={12} />
              {lang === "it" ? "Fallite" : "Failed"} ({sortedPages.filter((p) => p.status === "failed").length})
            </button>
          </div>
        </div>
      </>)}

      {isOpen && (
        sortedPages.length === 0 ? (
          <div className="p-12 text-center text-gray-400">
            <Compass className="mx-auto w-8 h-8 text-gray-300 mb-2 animate-pulse" />
            <p className="text-sm">{lang === "it" ? "Nessuna pagina ancora scansionata" : "No page scanned yet"}</p>
            <p className="text-xs text-gray-400 mt-1">{lang === "it" ? "Inizia una campagna di scansione per raccogliere dati" : "Start a crawl campaign to gather data"}</p>
          </div>
        ) : (
          <div>
            {/* VISTA DESKTOP / TABLET (Tavola Classica) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-150 text-[10px] font-sans font-medium uppercase tracking-wider text-gray-400 select-none bg-gray-50/30">
                    <th className="py-2.5 px-5 font-medium">{lang === "it" ? "Pagine Analizzate" : "Pages Audited"}</th>
                    <th className="py-2.5 px-5 font-medium">{t.colStatus}</th>
                    <th className="py-2.5 px-5 text-right font-medium">YouTube Embeds</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-300">
                  {filteredPages.map((p, idx) => {
                    let displayPath = p.url;
                    try {
                      const urlObj = new URL(p.url);
                      displayPath = urlObj.pathname + urlObj.search;
                      if (displayPath === "") displayPath = "/";
                    } catch {
                      // Fallback
                    }

                    const isEven = idx % 2 === 0;

                    return (
                      <tr 
                        key={p.url} 
                        className={`text-xs group ${
                          isEven 
                            ? "bg-white" 
                            : "bg-emerald-50/10"
                        }`}
                      >
                        <td className="py-2.5 px-5 w-full max-w-0">
                          <div className="flex items-center gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="font-sans font-semibold text-gray-900 break-words whitespace-normal break-all" title={decodeHtmlEntities(p.title) || p.url}>
                                {decodeHtmlEntities(p.title) || (lang === "it" ? "Documento Senza Titolo" : "Untitled Document")}
                              </div>
                              <div className="font-mono text-[10px] text-gray-400 mt-0.5 break-all whitespace-normal" title={p.url}>
                                {displayPath}
                              </div>
                            </div>
                            <a 
                              href={p.url} 
                              target="_blank" 
                              rel="noreferrer"
                              className="p-1.5 text-gray-400 hover:bg-emerald-50 hover:text-emerald-700 rounded-md transition-all cursor-pointer shrink-0 opacity-0 group-hover:opacity-100 focus:opacity-100"
                              title={lang === "it" ? "Apri nel browser" : "Open in browser"}
                            >
                              <ExternalLink size={13.5} />
                            </a>
                          </div>
                        </td>
                        <td className="py-2.5 px-5">
                          {p.status === "scanned" && (
                            <span className="inline-flex items-center space-x-1.5 text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md font-medium">
                              <CheckCircle size={12} />
                              <span>{lang === "it" ? "Scansionato" : "Scanned"}</span>
                            </span>
                          )}
                          {p.status === "scanning" && (
                            <span className="inline-flex items-center space-x-1.5 text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md font-medium animate-pulse">
                              <Clock size={12} />
                              <span>{lang === "it" ? "Scansione in corso" : "Scanning"}</span>
                            </span>
                          )}
                          {p.status === "pending" && (
                            <span className="inline-flex items-center space-x-1.5 text-gray-500 bg-gray-50 px-2 py-0.5 rounded-md font-medium">
                              <Clock size={12} />
                              <span>{lang === "it" ? "In coda" : "Pending"}</span>
                            </span>
                          )}
                          {p.status === "failed" && (
                            <button 
                              type="button"
                              onClick={() => setSelectedErrorPage(p)}
                              className="inline-flex items-center space-x-1 border border-rose-200/60 bg-rose-50 hover:bg-rose-100 hover:border-rose-300 text-rose-600 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all active:scale-95 shadow-xs"
                              title={lang === "it" ? "Mostra log di errore dettagliato" : "Show detailed error log"}
                            >
                              <XCircle size={12} className="shrink-0 text-rose-500 animate-pulse" />
                              <span>{lang === "it" ? "Fallito" : "Failed"}</span>
                              <span className="text-[10px] text-rose-400 font-normal bg-rose-100/60 px-1 rounded-sm ml-0.5 border border-rose-200/20">Log</span>
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono text-gray-950 font-semibold">
                          {p.status === "scanned" ? (
                            <div className="flex items-center justify-end space-x-1.5">
                              <span>{p.videosCount}</span>
                              <Film size={12} className="text-gray-400" />
                            </div>
                          ) : (
                            <span className="text-gray-300">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* VISTA MOBILE (Card Stream ad alta leggibilità, no stririzzamento) */}
            <div className="block sm:hidden divide-y divide-gray-300 bg-white">
              {filteredPages.map((p, idx) => {
                let displayPath = p.url;
                try {
                  const urlObj = new URL(p.url);
                  displayPath = urlObj.pathname + urlObj.search;
                  if (displayPath === "") displayPath = "/";
                } catch {
                  // Fallback
                }

                const isEven = idx % 2 === 0;

                return (
                  <div 
                    key={p.url} 
                    className={`p-4 space-y-2.5 ${
                      isEven 
                        ? "bg-white" 
                        : "bg-emerald-50/10"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-sans font-semibold text-xs text-gray-900 leading-snug break-words break-all" title={decodeHtmlEntities(p.title) || p.url}>
                          {decodeHtmlEntities(p.title) || (lang === "it" ? "Documento Senza Titolo" : "Untitled Document")}
                        </div>
                        <div className="font-mono text-[9.5px] text-gray-400 break-all tracking-tight leading-normal" title={p.url}>
                          {displayPath}
                        </div>
                      </div>
                      <a 
                        href={p.url} 
                        target="_blank" 
                        rel="noreferrer"
                        className="p-1 px-1.5 text-gray-400 hover:bg-gray-100 hover:text-emerald-700 border border-gray-200/60 rounded-md transition-colors cursor-pointer shrink-0 mt-0.5 shadow-3xs"
                        title={lang === "it" ? "Apri nel browser" : "Open in browser"}
                      >
                        <ExternalLink size={13} />
                      </a>
                    </div>

                    <div className="flex items-center justify-between pt-1 select-none text-[10.5px]">
                      <div>
                        {p.status === "scanned" && (
                          <span className="inline-flex items-center space-x-1.5 text-emerald-600 bg-emerald-50 px-2 py-0.5 border border-emerald-100/50 rounded-md font-medium">
                            <CheckCircle size={11} />
                            <span>{lang === "it" ? "Scansionato" : "Scanned"}</span>
                          </span>
                        )}
                        {p.status === "scanning" && (
                          <span className="inline-flex items-center space-x-1.5 text-blue-600 bg-blue-50 px-2 py-0.5 border border-blue-100/50 rounded-md font-medium animate-pulse">
                            <Clock size={11} />
                            <span>{lang === "it" ? "In corso" : "Scanning"}</span>
                          </span>
                        )}
                        {p.status === "pending" && (
                          <span className="inline-flex items-center space-x-1.5 text-gray-500 bg-gray-50 px-2 py-0.5 rounded-md font-medium">
                            <Clock size={11} />
                            <span>{lang === "it" ? "In coda" : "Pending"}</span>
                          </span>
                        )}
                        {p.status === "failed" && (
                          <button 
                            type="button"
                            onClick={() => setSelectedErrorPage(p)}
                            className="inline-flex items-center space-x-1 border border-rose-200/50 bg-rose-50 hover:bg-rose-100 text-rose-600 px-2 py-0.5 rounded-md font-semibold cursor-pointer transition-all text-[11px] shadow-xs"
                            title={lang === "it" ? "Mostra log di errore dettagliato" : "Show detailed error log"}
                          >
                            <XCircle size={11} className="shrink-0 text-rose-500 animate-pulse" />
                            <span>{lang === "it" ? "Fallito" : "Failed"}</span>
                            <span className="text-[9px] text-rose-400 font-normal bg-rose-100/60 px-1 rounded-sm ml-0.5 border border-rose-200/20">Log</span>
                          </button>
                        )}
                      </div>

                      <div className="font-mono text-gray-900 font-semibold flex items-center space-x-1 bg-gray-50 border border-gray-150 rounded-md px-2 py-0.5 text-[10px]">
                        {p.status === "scanned" ? (
                          <>
                            <span>{p.videosCount} videos</span>
                            <Film size={10} className="text-gray-400" />
                          </>
                        ) : (
                          <span className="text-gray-300">-</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}

      {/* DETAILED ERROR DIAGNOSTIC MODAL */}
      {selectedErrorPage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200 cursor-pointer text-left"
          onClick={() => setSelectedErrorPage(null)}
        >
          <div 
            className="bg-white border border-rose-100 rounded-2xl w-full max-w-xl shadow-2xl p-6 flex flex-col max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-rose-50 flex items-center justify-center text-rose-600">
                  <AlertTriangle size={15} />
                </div>
                <div className="text-left">
                  <h3 className="text-base font-sans font-extrabold tracking-tight text-gray-900 leading-tight">
                    {lang === "it" ? "Log Dettagliato di Errore" : "Detailed Error Log"}
                  </h3>
                  <p className="text-[10px] text-gray-400 font-sans">
                    {lang === "it" ? "Diagnostica di rete e sottomissione richiesta" : "Network and request submission diagnostics"}
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setSelectedErrorPage(null)}
                className="w-7 h-7 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-450 hover:text-gray-600 transition-colors cursor-pointer text-xs font-sans"
              >
                ✕
              </button>
            </div>

            {/* Content */}
            <div className="space-y-4 text-left font-sans">
              <div>
                <span className="text-[10px] uppercase tracking-wider font-extrabold text-gray-400 block mb-1">
                  {lang === "it" ? "Pagina Richiesta" : "Requested Page"}
                </span>
                <div className="flex items-center justify-between bg-gray-50 p-2.5 rounded-lg border border-gray-150 break-all text-xs font-mono text-gray-800">
                  <span className="select-text">{selectedErrorPage.url}</span>
                  <a 
                    href={selectedErrorPage.url} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="ml-2 text-rose-600 hover:text-rose-700 transition-colors inline-flex p-1 hover:bg-rose-50 rounded shrink-0"
                    title={lang === "it" ? "Apri link in nuova scheda" : "Open link in new tab"}
                  >
                    <ExternalLink size={13} />
                  </a>
                </div>
              </div>

              <div>
                <span className="text-[10px] uppercase tracking-wider font-extrabold text-gray-400 block mb-1">
                  {lang === "it" ? "Messaggio di Errore Registrato" : "Recorded Error Message"}
                </span>
                <div className="bg-rose-50/60 p-3 rounded-lg border border-rose-100/60 text-xs font-mono text-rose-750 font-bold select-text leading-relaxed">
                  {selectedErrorPage.error || (lang === "it" ? "Nessun messaggio d'errore aggiuntivo" : "No additional error message available")}
                </div>
              </div>

              <div className="bg-gray-50/80 p-4 rounded-xl border border-gray-150 space-y-2.5 text-xs text-gray-600 leading-relaxed max-h-[40vh] overflow-y-auto shadow-3xs">
                <div className="flex items-start gap-2">
                  <Info size={14} className="text-gray-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-extrabold text-gray-800 mb-0.5">
                      {lang === "it" ? "Come interpretare questo errore?" : "How to interpret this error?"}
                    </h4>
                    <p>
                      {selectedErrorPage.error?.includes("403") ? (
                        lang === "it" ? (
                          "Il codice HTTP 403 indica un blocco d'accesso (Forbidden). Il server di destinazione ha riconosciuto la richiesta ma l'ha rifiutata attivamente. Molti siti web e sistemi di protezione (come Cloudflare, Wordfence o firewall hosting) considerano sospette le piattaforme cloud condivise (es. Render, Fly.io, Vercel) a causa dell'altissimo volume di bot e malware ospitati, bloccando preventivamente i loro IP fissi."
                        ) : (
                          "HTTP code 403 indicates access forbidden. The destination server recognized the request but actively rejected it. Many websites and security systems (such as Cloudflare, Wordfence, or hosting firewalls) consider shared cloud platforms (e.g., Render, Fly.io, Vercel) suspicious due to high volumes of bots, blocking their static IP ranges proactively."
                        )
                      ) : selectedErrorPage.error?.toLowerCase().includes("timeout") || selectedErrorPage.error?.toLowerCase().includes("failed") ? (
                        lang === "it" ? (
                          "Il timeout o l'errore di fetch indica che la connessione di rete verso il server d'origine è scaduta o è stata interrotta a metà. Questo si verifica se il server rallenta volontariamente le richieste concorrenti (rate limit) per difendersi da scansioni aggressive svolte da nodi cloud, oppure se c'è un filtro che taglia la connessione prima che termini l'audit."
                        ) : (
                          "A connection timeout or fetch failure indicates that the network connection to the origin server expired or was interrupted midway. This occurs if the origin server intentionally throttles concurrent requests (rate limiting) to protect itself from aggressive scans, or if a firewall cuts off the connection entirely before the audit finishes."
                        )
                      ) : (
                        lang === "it" ? (
                          "Questo errore si verifica quando il server d'origine nega l'accesso o cade in timeout a causa delle restrizioni di sicurezza del server della sorgente che blocca le chiamate provenienti da hosting terzi."
                        ) : (
                          "This error occurs when the origin server denies access or times out due to origin server security policies blocking calls from third-party hosting companies."
                        )
                      )}
                    </p>
                  </div>
                </div>

                <div className="border-t border-gray-200/60 pt-2.5">
                  <p className="font-extrabold text-gray-705 mb-1">
                    {lang === "it" ? "💡 Perché altrove funziona correttamente?" : "💡 Why does it work correctly elsewhere?"}
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-gray-500">
                    <li>
                      <strong>{lang === "it" ? "App macOS Locale" : "Local macOS App"}:</strong>{" "}
                      {lang === "it" ? (
                        "Usa la tua connessione e il tuo indirizzo IP di casa. Non è un IP cloud/hosting, quindi i firewall lo identificano come traffico umano sicuro e legittimo."
                      ) : (
                        "Uses your local connection and home IP address. Since it is not a cloud/hosting IP, firewalls identify it as safe, legitimate human traffic."
                      )}
                    </li>
                    <li>
                      <strong>{lang === "it" ? "Google AI Studio Container" : "Google AI Studio Container"}:</strong>{" "}
                      {lang === "it" ? (
                        "Effettua le richieste attraverso l'infrastruttura di rete globale di Google Enterprise, che gode di un'altissima reputazione e raramente viene inclusa nelle blacklist automatiche anti-bot."
                      ) : (
                        "Makes requests through Google Enterprise global network infrastructure, which has an extremely high reputation and is rarely blacklisted by automatic anti-bot filters."
                      )}
                    </li>
                    <li>
                      <strong>{lang === "it" ? "PWA su Render / Cloud Co-divisi" : "PWA on Render"}:</strong>{" "}
                      {lang === "it" ? (
                        "I server Render passano tutti per un piccolo cluster di IP noti e classificati come hosting di software. I firewall del sito d'origine li bloccano istantaneamente a livelli diversi (es. 403 o timeout silenti)."
                      ) : (
                        "Render servers traffic flows through a small, active cluster of heavily flagged hosting IPs. Destination firewalls block them immediately (either with 403 responses or silent network drops/timeouts)."
                      )}
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end mt-5 pt-3 border-t border-gray-100 gap-2">
              <button 
                type="button"
                onClick={() => setSelectedErrorPage(null)}
                className="px-4 py-2 text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition-colors cursor-pointer"
              >
                {lang === "it" ? "Chiudi" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
