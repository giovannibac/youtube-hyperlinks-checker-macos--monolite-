import { useState, ChangeEvent, useMemo, useEffect } from "react";
import { Search, Filter, Play, ExternalLink, ChevronDown, ChevronUp, AlertTriangle, CheckCircle, HelpCircle, AlertCircle, X, Link2Off } from "lucide-react";
import { YouTubeVideo } from "../types";
import { translations } from "../lib/translations";
import { getChronoSortKey, getSlugFromUrl, normalizeString, decodeHtmlEntities } from "../lib/chronology";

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

const BrokenLinkIcon = ({ className = "w-6 h-6" }: { className?: string }) => (
  <svg 
    viewBox="0 0 100 100" 
    className={className} 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="6.5" 
    strokeLinecap="round" 
    strokeLinejoin="round"
  >
    {/* Upper-right link */}
    <path d="M 52 32 L 72 12 A 11 11 0 0 1 88 28 L 68 48" />
    {/* Lower-left link */}
    <path d="M 32 52 L 12 72 A 11 11 0 0 0 28 88 L 48 68" />
    
    {/* Distress lines - top-left */}
    <path d="M 32 36 L 20 24" strokeWidth="4.5" />
    <path d="M 44 24 L 38 10" strokeWidth="4.5" />
    <path d="M 24 44 L 10 38" strokeWidth="4.5" />
    
    {/* Distress lines - bottom-right */}
    <path d="M 68 64 L 80 76" strokeWidth="4.5" />
    <path d="M 56 76 L 62 90" strokeWidth="4.5" />
    <path d="M 76 56 L 90 62" strokeWidth="4.5" />
  </svg>
);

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

function getBestPageForVideo(video: YouTubeVideo): string {
  if (!video.foundOnPages || video.foundOnPages.length === 0) {
    return "";
  }
  
  const videoTitleNorm = normalizeString(video.status.title || "");
  const videoWords = videoTitleNorm.split(/\s+/).filter(w => w.length > 3);
  
  const scoredPages = video.foundOnPages.map((pageUrl) => {
    const mappedUrl = getMappedUrl(pageUrl);
    const key = getChronoSortKey(mappedUrl);
    const pos = video.positions && typeof video.positions[pageUrl] === "number" ? video.positions[pageUrl] : 99999;
    
    // Group preference: we want Group 1 (Artistic Production Catalog) first.
    // Group 0 (Index/Home) next, then Group 2 (Galleries), then Group 3 (Others)
    let groupScore = 4;
    if (key.group === 1) groupScore = 1;
    else if (key.group === 0) groupScore = 2;
    else if (key.group === 2) groupScore = 3;
    
    const isItalian = !pageUrl.toLowerCase().includes("/en/") && !pageUrl.toLowerCase().includes("/es/");
    
    // Semantic match / keyword overlap
    const slugNorm = normalizeString(getSlugFromUrl(pageUrl));
    const slugWords = slugNorm.split(/\s+/).filter(w => w.length > 3);
    const workTitleNorm = key.isMatched ? normalizeString(key.title) : "";
    const workWords = workTitleNorm.split(/\s+/).filter(w => w.length > 3);
    
    let slugOverlap = 0;
    for (const w of videoWords) {
      if (slugWords.includes(w)) slugOverlap++;
    }
    
    let workOverlap = 0;
    for (const w of videoWords) {
      if (workWords.includes(w)) workOverlap++;
    }
    
    const overlapScore = slugOverlap * 2 + workOverlap;
    
    return {
      url: pageUrl,
      isMatched: key.isMatched,
      groupScore,
      overlapScore,
      numberVal: key.numberVal,
      position: pos,
      isItalian
    };
  });
  
  // Sort candidates to find the best one
  scoredPages.sort((a, b) => {
    // 1. Matched to catalog is top priority
    if (a.isMatched !== b.isMatched) {
      return a.isMatched ? -1 : 1;
    }
    
    // 2. Group score (smaller is better: Group 1 first)
    if (a.groupScore !== b.groupScore) {
      return a.groupScore - b.groupScore;
    }
    
    // 3. Perfect or strong name overlap (higher overlapScore is better!)
    if (a.overlapScore !== b.overlapScore) {
      return b.overlapScore - a.overlapScore;
    }
    
    // 4. Earliest chronological work (smaller numberVal is earlier!)
    if (a.numberVal !== b.numberVal) {
      return a.numberVal - b.numberVal;
    }
    
    // 5. Earlier position on that page
    if (a.position !== b.position) {
      return a.position - b.position;
    }
    
    // 6. Prefer Italian language version
    if (a.isItalian !== b.isItalian) {
      return a.isItalian ? -1 : 1;
    }
    
    return a.url.localeCompare(b.url);
  });
  
  return scoredPages[0].url;
}

function getVideoSortKey(video: YouTubeVideo) {
  const mainPageUrl = getBestPageForVideo(video);
  const mappedMainUrl = getMappedUrl(mainPageUrl);
  const mainKey = getChronoSortKey(mappedMainUrl);
  const mainPos = video.positions && typeof video.positions[mainPageUrl] === "number" ? video.positions[mainPageUrl] : 99999;

  return { 
    group: mainKey.group, 
    numberVal: mainKey.numberVal, 
    langIndex: mainKey.langIndex,
    title: video.status.title || mainKey.title || "", 
    position: mainPos,
    canonicalPage: mainPageUrl
  };
}

interface VideoListProps {
  videos: YouTubeVideo[];
  lang: "en" | "it";
  search?: string;
  onSearchChange?: (val: string) => void;
  filter?: "all" | "online" | "offline" | "checking";
  onFilterChange?: (val: "all" | "online" | "offline" | "checking") => void;
  isOpen?: boolean;
  onIsOpenChange?: (val: boolean) => void;
  targetedIds?: string[] | null;
  onClearTargeted?: () => void;
  filterLabel?: string | null;
}

export default function VideoList({
  videos,
  lang,
  search: externalSearch,
  onSearchChange,
  filter: externalFilter,
  onFilterChange,
  isOpen: externalIsOpen,
  onIsOpenChange,
  targetedIds = null,
  onClearTargeted,
  filterLabel = null,
}: VideoListProps) {
  const [localSearch, setLocalSearch] = useState("");
  const [localFilter, setLocalFilter] = useState<"all" | "online" | "offline" | "checking">("all");
  const [localIsOpen, setLocalIsOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const search = typeof externalSearch === "string" ? externalSearch : localSearch;
  const filter = typeof externalFilter === "string" ? externalFilter : localFilter;
  const isOpen = typeof externalIsOpen === "boolean" ? externalIsOpen : localIsOpen;

  // Collapse any expanded video details when the filter or search term changes
  useEffect(() => {
    setExpandedId(null);
  }, [search, filter]);

  const setSearch = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    else setLocalSearch(val);
  };
  const setFilter = (val: "all" | "online" | "offline" | "checking") => {
    if (onFilterChange) onFilterChange(val);
    else setLocalFilter(val);
  };
  const setIsOpen = (val: boolean) => {
    if (onIsOpenChange) onIsOpenChange(val);
    else setLocalIsOpen(val);
  };
  
  const t = translations[lang];

  const toggleExpand = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
  };

  // Filter & Search computation with Custom Visual Sorting logic
  const filteredVideos = useMemo(() => {
    return videos
      .filter((v) => {
        if (targetedIds && targetedIds.length > 0) {
          if (!targetedIds.includes(v.id)) return false;
        }

        if (!search.trim()) {
          // Status filter match if no search
          if (filter === "all") return true;
          if (filter === "online") return v.status?.online === true;
          if (filter === "offline") return v.status?.online === false;
          if (filter === "checking") return v.status?.checking || v.status?.online === null;
          return true;
        }

        // Check multi-term search
        const searchTerms = search.toLowerCase().split(/\s+/).filter(Boolean);
        const matchesSearch = searchTerms.every((term) => {
          const titleMatch = v.status?.title?.toLowerCase().includes(term) || false;
          const authorMatch = v.status?.author?.toLowerCase().includes(term) || false;
          const idMatch = v.id.toLowerCase().includes(term);
          // Normalize page URL by replacing symbols like hyphen, underscore, or slash with spaces so words match
          const pageMatch = v.foundOnPages.some((p) => p.toLowerCase().replace(/[-_/]/g, " ").includes(term));
          return titleMatch || authorMatch || idMatch || pageMatch;
        });

        if (!matchesSearch) return false;

        // Status filter match
        if (filter === "all") return true;
        if (filter === "online") return v.status?.online === true;
        if (filter === "offline") return v.status?.online === false;
        if (filter === "checking") return v.status?.checking || v.status?.online === null;
        return true;
      })
      .sort((a, b) => {
        const keyA = getVideoSortKey(a);
        const keyB = getVideoSortKey(b);

        if (keyA.group !== keyB.group) {
          return keyA.group - keyB.group;
        }
        if (keyA.numberVal !== keyB.numberVal) {
          return keyA.numberVal - keyB.numberVal;
        }
        if (keyA.position !== keyB.position) {
          return keyA.position - keyB.position;
        }
        // Prioritize keeping videos of the same canonical page together
        if (keyA.canonicalPage !== keyB.canonicalPage) {
          return keyA.canonicalPage.localeCompare(keyB.canonicalPage);
        }
        if (keyA.langIndex !== keyB.langIndex) {
          return keyA.langIndex - keyB.langIndex;
        }
        return keyA.title.localeCompare(keyB.title);
      });
  }, [videos, search, filter, targetedIds]);

  return (
    <div className="bg-slate-100/20 border border-slate-300/60 rounded-2xl shadow-xs overflow-hidden" id="video-catalog-card">
      {/* Clickable Header */}
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="px-6 py-4 bg-slate-100/50 border-b border-slate-300/40 flex items-center justify-between cursor-pointer hover:bg-slate-100/80 transition-colors"
      >
        <div>
          <h3 className="text-base font-sans font-semibold tracking-tight text-gray-900">
            {t.uniqueVideosTitle}
          </h3>
        </div>
        <div className="flex items-center" onClick={(e) => e.stopPropagation()}>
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
        <>
          {/* Controls Bar inside collapsible block */}
          <div className="p-6 border-b border-slate-200 bg-white">
            {targetedIds && targetedIds.length > 0 && (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border border-blue-200 bg-blue-50/50 rounded-xl text-blue-900 text-xs font-sans mb-4 animate-in fade-in duration-200">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{lang === "it" ? "Filtro Attivo:" : "Active Filter:"}</span>
                  <span className="bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-lg border border-blue-200/80 font-sans max-w-xs truncate" title={filterLabel || ""}>
                    {filterLabel || (lang === "it" ? "Selezione Evidenziata" : "Highlighted Selection")}
                  </span>
                  <span className="text-[10.5px] text-blue-700/90 font-medium">
                    ({filteredVideos.length} {lang === "it" ? "video correlati trovati" : "related videos found"})
                  </span>
                </div>
                <button
                  onClick={onClearTargeted}
                  className="text-blue-700 hover:text-blue-950 font-extrabold hover:underline cursor-pointer select-none text-[10.5px] uppercase tracking-wider shrink-0"
                >
                  {lang === "it" ? "Azzera Filtro ✕" : "Clear Filter ✕"}
                </button>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 flex-1">
                <div>
                  <span className="text-[10.5px] font-sans font-semibold tracking-wide text-gray-500 uppercase select-none">
                    {lang === "it" ? "Filtro e Ricerca Risorse" : "Search & Filter Resources"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {/* Search Input */}
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Search className="h-3.5 w-3.5 text-gray-400" />
                    </span>
                    <input
                      type="text"
                      placeholder={lang === "it" ? "Cerca per titolo, ID..." : "Search by title, ID..."}
                      className="block w-full sm:w-56 pl-9 pr-8 py-1.5 text-xs bg-white border border-gray-200 rounded-md text-gray-950 focus:outline-none focus:ring-1 focus:ring-gray-300 focus:border-gray-300 shadow-2xs placeholder-gray-400 animate-fade-in"
                      value={search}
                      onChange={handleSearchChange}
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch("")}
                        className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-700 transition-colors cursor-pointer select-none"
                        title={lang === "it" ? "Azzera ricerca" : "Clear search"}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Filter controls */}
                  <div className="flex items-center space-x-0.5 bg-gray-100/60 border border-gray-200 p-0.5 rounded-lg shadow-2xs">
                    <button
                      type="button"
                      onClick={() => setFilter("all")}
                      className={`px-3 py-1 text-[10px] font-sans font-semibold rounded-md transition-all cursor-pointer ${filter === "all" ? "bg-white text-gray-900 shadow-2xs border border-gray-200/80 font-bold" : "border border-transparent text-gray-500 hover:text-gray-950"}`}
                    >
                      {lang === "it" ? "Tutti" : "All"} ({videos.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilter("online")}
                      className={`px-3 py-1 text-[10px] font-sans font-semibold rounded-md transition-all cursor-pointer ${filter === "online" ? "bg-white text-emerald-700 shadow-2xs border border-emerald-100 font-bold" : "border border-transparent text-gray-500 hover:text-emerald-700"}`}
                    >
                      Online ({videos.filter((v) => v.status?.online === true).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilter("offline")}
                      className={`px-3 py-1 text-[10px] font-sans font-semibold rounded-md transition-all cursor-pointer ${filter === "offline" ? "bg-white text-red-700 shadow-2xs border border-red-100 font-bold" : "border border-transparent text-gray-500 hover:text-red-700"}`}
                    >
                      {lang === "it" ? "Offline" : "Removed"} ({videos.filter((v) => v.status?.online === false).length})
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center self-start sm:self-center">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const csvRows = [
                      ["ID", lang === "it" ? "Titolo video" : "Video Title", lang === "it" ? "Stato" : "Status", lang === "it" ? "Occorrenze (n. pagine)" : "Occurrences"]
                    ];
                    videos.forEach(v => {
                      const title = (v.status?.title || "").replace(/"/g, '""');
                      const state = v.status?.online ? "Online" : v.status?.online === false ? "Offline" : "Checking";
                      csvRows.push([v.id, `"${title}"`, state, v.foundOnPages.length.toString()]);
                    });
                    const csvContent = "\uFEFF" + csvRows.map(e => e.join(";")).join("\n");
                    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `bacalov-videos-export-${new Date().toISOString().split("T")[0]}.csv`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    URL.revokeObjectURL(url);
                  }}
                  className="px-3 py-1 text-[10px] font-sans font-semibold rounded-md border border-gray-200 text-gray-700 bg-white hover:bg-gray-50 transition-all shadow-2xs cursor-pointer shrink-0"
                  title={lang === "it" ? "Esporta come CSV" : "Export as CSV"}
                >
                  CSV ↓
                </button>
              </div>
            </div>
          </div>

          {/* Embedded listings UI */}
          {filteredVideos.length === 0 ? (
            <div className="p-12 text-center text-gray-400">
              <HelpCircle className="mx-auto w-8 h-8 text-gray-300 mb-3" />
              <p className="text-sm font-medium">
                {lang === "it" ? "Nessun video incorporato corrisponde ai parametri di ricerca" : "No embedded video records match search parameters"}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {lang === "it" ? "Prova a modificare i filtri di ricerca" : "Try adjusting your filter settings"}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-300">
              {filteredVideos.map((video, idx) => {
                const isExpanded = expandedId === video.id;
                const status = video.status;
                const isEven = idx % 2 === 0;

                return (
                  <div 
                    key={video.id} 
                    className={`group ${
                      status.online === false 
                        ? (isEven ? "bg-white" : "bg-red-50/25") 
                        : (isEven ? "bg-white" : "bg-amber-50/25")
                    }`}
                  >
                    {/* Main Video Summary Row */}
                    <div 
                      className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cursor-pointer"
                      onClick={() => toggleExpand(video.id)}
                    >
                      <div className="flex items-center space-x-4 min-w-0 flex-1">
                        {/* Compact Image Video Thumbnail - passive visual layout only */}
                        <div 
                          className="relative w-20 h-12 rounded-sm overflow-hidden flex-shrink-0 border border-[#1a1a1a]/10 bg-gray-100 flex items-center justify-center"
                        >
                          {status.online === false ? (
                            <div className="absolute inset-0 bg-[#f5f5f5] flex items-center justify-center select-none" id="offline-thumb-container">
                              {/* Crisp, simple, light-grey TV-like rectangle shape */}
                              <div className="w-12 h-7 bg-[#dcdcdc] rounded-[6px] flex items-center justify-center relative" id="youtube-tv-rect">
                                {/* Clear vibrant red broken link icon centered nicely */}
                                <BrokenLinkIcon className="w-5 h-5 text-red-600" />
                              </div>
                            </div>
                          ) : (
                            <img 
                              src={`https://img.youtube.com/vi/${video.id}/mqdefault.jpg`} 
                              alt="Thumbnail" 
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover relative z-10"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <h4 className="text-[10px] font-mono font-bold text-gray-400 break-all truncate max-w-[140px] xs:max-w-none">
                              ID: {video.id}
                            </h4>
                            <span className="text-[10px] text-gray-300">•</span>
                            <span className="text-[10px] font-sans font-extrabold uppercase tracking-wider text-[#b49e7a] whitespace-nowrap flex-shrink-0">
                              {video.foundOnPages.length} {video.foundOnPages.length === 1 ? (lang === "it" ? "incorporamento" : "embed") : (lang === "it" ? "incorporamenti" : "embeds")}
                            </span>
                          </div>

                          <h3 
                            className={`text-sm font-sans font-bold mt-0.5 whitespace-normal break-words transition-all ${status.online === false ? "text-red-700" : "text-gray-900 group-hover:text-[#b49e7a]"}`} 
                            title={status.online === false ? (status.reason ? `Video Offline: ${status.reason}` : (lang === "it" ? "Video Offline - Dettagli non disponibili (HTTP 403)" : "Offline Video - Details not available (HTTP 403)")) : (decodeHtmlEntities(status.title) || (lang === "it" ? "Verifica stato YouTube..." : "Checking YouTube oembed status..."))}
                          >
                            {status.online === false ? (
                              lang === "it" ? (
                                status.reason 
                                  ? `Video Offline Errore: ${status.reason}`
                                  : "Video Offline - Dettagli non disponibili (HTTP 403)"
                              ) : (
                                status.reason
                                  ? `Offline Video Error: ${status.reason}`
                                  : "Offline Video - Details not available (HTTP 403)"
                              )
                            ) : (
                              decodeHtmlEntities(status.title) || (lang === "it" ? "Caricamento dettagli video..." : "Loading video details...")
                            )}
                          </h3>
                          {status.author && (
                            <p className="text-xs text-gray-500 mt-0.5 font-sans">{lang === "it" ? "Canale YouTube" : "YouTube Channel"}: <span className="font-medium text-[#1a1a1a]">{status.author}</span></p>
                          )}
                        </div>
                      </div>

                      {/* Status Indicator Badges and Action Buttons */}
                      <div className="flex items-center space-x-4 self-end sm:self-center">
                        <div>
                          {video.isRemovedFromSites ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-sans font-semibold bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs select-none">
                              <AlertCircle size={11} className="text-slate-500" />
                              <span>{lang === "it" ? "Rimosso" : "Removed"}</span>
                            </span>
                          ) : status.checking || status.online === null ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-sans font-semibold bg-[#FCF2E6] text-[#A05E03] border border-[#F3DFCA] shadow-2xs select-none">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#EA580C] animate-pulse" />
                              <span>{lang === "it" ? "In verifica" : "Pending"}</span>
                            </span>
                          ) : status.online ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-sans font-semibold bg-[#EAFDF5] text-[#047857] border border-[#BDF7E1] shadow-2xs select-none">
                              <CheckCircle size={11} className="text-[#047857]" />
                              <span>{lang === "it" ? "Attivo" : "Active"}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-sans font-semibold bg-[#FDF2F2] text-[#B91C1C] border border-[#FBD5D5] shadow-2xs select-none">
                              <AlertTriangle size={11} className="text-[#B91C1C]" />
                              <span>{lang === "it" ? "Offline" : "Offline"}</span>
                            </span>
                          )}
                        </div>

                        <div className="text-gray-400 transition-colors group-hover:text-gray-600 font-bold">
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </div>
                      </div>
                    </div>

                    {/* Micro expandable Details view */}
                    {isExpanded && (
                      <div className="px-5 pb-5 pt-1 border-t border-[#1a1a1a]/5 bg-[#fcfaf7]/50 space-y-4">
                        {video.isRemovedFromSites && (
                          <div className="flex items-start space-x-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs font-sans">
                            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-slate-500" />
                            <div>
                              <p className="font-bold uppercase tracking-wider text-[10px] text-slate-700">{lang === "it" ? "Incorporatore non più presente sul sito" : "Embed no longer on website"}</p>
                              <p className="mt-1 text-slate-600 text-xs leading-relaxed">
                                {lang === "it" ? (
                                  `Questo video era presente nella scansione di riferimento, ma l'incorporamento (iframe/code) è stato rimosso dalle pagine nelle scansioni successive.`
                                ) : (
                                  `This video was present in the baseline scan, but its iframe/code embed has been removed from pages in subsequent scans.`
                                )}
                              </p>
                            </div>
                          </div>
                        )}

                        <div>
                          <span className="block text-[10px] font-mono font-bold uppercase tracking-[0.15em] text-[#b49e7a] mb-2">
                            {lang === "it" ? "Incluso Nelle Pagine Scansionate" : "Embedded On Scanned Pages"}
                          </span>
                          <div className="space-y-1.5">
                            {video.foundOnPages.map((pageUrl) => (
                              <div key={pageUrl} className="flex flex-col sm:flex-row sm:items-center justify-between text-xs p-2.5 bg-white border border-[#1a1a1a]/10 rounded-sm hover:border-[#b49e7a] transition-all gap-2 min-w-0">
                                <span className="font-mono text-gray-700 truncate max-w-full" title={pageUrl}>
                                  {pageUrl}
                                </span>
                                <a
                                  href={pageUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[#b49e7a] hover:text-[#1a1a1a] flex items-center space-x-1 hover:underline text-xs font-sans font-bold self-start sm:self-auto shrink-0"
                                >
                                  <span>{lang === "it" ? "Ispeziona Pagina" : "Inspect Source"}</span>
                                  <ExternalLink size={11} />
                                </a>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center space-x-2 pt-1.5">
                          <a
                            href={`https://www.youtube.com/watch?v=${video.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center space-x-1 border border-gray-300 hover:border-[#b49e7a] text-[#1a1a1a] hover:text-white bg-white hover:bg-[#b49e7a] px-2.5 py-1 rounded-sm text-[10px] font-sans uppercase tracking-[0.08em] transition-all font-extrabold cursor-pointer"
                          >
                            <span>
                              {status.online === true
                                ? (lang === "it" ? "Guarda su YouTube" : "Watch on YouTube")
                                : (lang === "it" ? "Controlla su YouTube" : "Check on YouTube")
                              }
                            </span>
                            <ExternalLink size={10} />
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

    </div>
  );
}
