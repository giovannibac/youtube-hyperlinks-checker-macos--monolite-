import express from "express";
import path from "path";
import fs from "fs";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { exec } from "child_process";

dotenv.config();

// Safe variables to prevent crashing on missing global symbols in different runtime environments (ESM vs CJS)
const _filename = typeof __filename !== "undefined" ? __filename : "";
const _dirname = typeof __dirname !== "undefined" ? __dirname : process.cwd();

// Disable TLS rejection to successfully handle expired/invalid SSL certificates on crawled sites
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
// Increase libuv threadpool size to prevent network blocking/dns latency from hanging other OS operations
process.env.UV_THREADPOOL_SIZE = "128";

const app = express();
const PORT = 3000;

// Initialize Google Gen AI lazily to prevent load-time crashes when GEMINI_API_KEY is missing
let aiInstance: GoogleGenAI | null = null;
function getGoogleGenAI(): GoogleGenAI {
  if (!aiInstance) {
    aiInstance = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY || "",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiInstance;
}

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Helper per rilevare se siamo in modalità produzione
const isProdServer = () => {
  const filename = typeof __filename !== "undefined" ? __filename : "";
  return (
    process.env.NODE_ENV === "production" || 
    filename.endsWith("server.cjs") || 
    !process.argv.some(arg => arg.includes("server.ts") || arg.includes("tsx"))
  );
};

// Middleware di sicurezza per proteggere la PWA online da possibili abusi o sovraccarichi del server web
const verifyPasswordMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const url = req.path;
  
  // Verifichiamo se il percorso fa parte di quelli protetti
  const protectedPrefixes = [
    "/api/crawl",
    "/api/hyperlinks",
    "/api/snapshots",
    "/api/trash-snapshots",
    "/api/settings",
    "/api/whitelist",
    "/api/check-single",
    "/api/ai",
    "/api/auth/verify-scan-password"
  ];
  
  const isProtected = protectedPrefixes.some(pref => url.startsWith(pref));
  if (!isProtected) {
    return next();
  }

  // Logica di bypass intelligente
  const host = req.headers.host || "";
  
  // 1. Bypass automatico in locale (localhost, 127.0.0.1, ::1) - controlliamo unicamente il nome dell'host visibile nel browser
  const isLocal = host.includes("localhost") || host.includes("127.0.0.1") || host.includes("[::1]");
  
  // 2. Bypass in anteprima AI Studio (sia anteprima di sviluppo che anteprima condivisa preview)
  const isAIStudio = host.includes("run.app") && (host.includes("ais-dev-") || host.includes("ais-pre-"));

  // La password si attiva in qualsiasi ambiente cloud pubblico (non in locale, non in AI Studio)
  const requiresPassword = !isLocal && !isAIStudio;

  if (requiresPassword) {
    let providedPassword = req.headers["x-scan-password"];
    
    // Supportiamo anche l'invio alternativo nel corpo della richiesta (JSON)
    if (!providedPassword && req.body && req.body.password) {
      providedPassword = req.body.password;
    }
    
    if (providedPassword !== "LB-prod_SecureScan2026#") {
      return res.status(401).json({ error: "Password di sicurezza non valida o mancante." });
    }
  }

  next();
};

app.use(verifyPasswordMiddleware);

// Endpoint semplice per verificare se la password inserita è corretta (o se si è in modalità bypass)
app.post("/api/auth/verify-scan-password", (req, res) => {
  res.json({ success: true });
});

// Custom, direct handler to serve "Il POstino.png" under any requested path variation (space or lowercase)
app.get([
  "/il_postino.png",
  "/Il%20POstino.png",
  "/Il POstino.png",
  "/src/assets/images/il_postino.png",
  "*/il_postino.png",
  "*/Il%20POstino.png"
], (req, res) => {
  const filePath = path.join(process.cwd(), "public", "Il POstino.png");
  if (fs.existsSync(filePath)) {
    res.setHeader("Content-Type", "image/png");
    res.sendFile(filePath);
  } else {
    res.status(404).send("Not found");
  }
});

// In-Memory Database for current crawl job and cache of YouTube video checks
interface CrawlPage {
  url: string;
  title?: string;
  videosCount: number;
  status: "pending" | "scanning" | "scanned" | "failed";
  error?: string;
}

interface YouTubeCheckCache {
  online: boolean | null;
  checking: boolean;
  title?: string;
  author?: string;
  reason?: string;
}

interface WebVideo {
  id: string;
  embedUrls: string[];
  foundOnPages: string[];
  status: YouTubeCheckCache;
  positions: { [pageUrl: string]: number };
}

interface CrawlJob {
  id: string;
  status: "idle" | "running" | "completed" | "failed";
  targetUrl: string;
  depthLimit: number;
  pageLimit: number;
  pagesDiscovered: number;
  pagesScanned: number;
  currentUrl?: string;
  error?: string;
  videos: WebVideo[];
  scannedPages: CrawlPage[];
  startTime?: string;
  endTime?: string;
  userStopped?: boolean;
}

let activeJob: CrawlJob | null = null;
const youtubeCache = new Map<string, YouTubeCheckCache>();

// Helper to decode HTML entities (both named and numeric) robustly
function decodeHTMLEntities(str: string): string {
  if (!str) return "";
  
  const entityMap: Record<string, string> = {
    "amp": "&",
    "quot": '"',
    "apos": "'",
    "lt": "<",
    "gt": ">",
    "nbsp": " ",
    "rsquo": "'",
    "lsquo": "'",
    "ldquo": '"',
    "rdquo": '"',
    "eacute": "é",
    "egrave": "è",
    "agrave": "à",
    "ograve": "ò",
    "ugrave": "ù",
    "igrave": "ì",
    "aacute": "á",
    "iacute": "í",
    "oacute": "ó",
    "uacute": "ú",
    "ntilde": "ñ",
    "Eacute": "É",
    "Egrave": "È",
    "Agrave": "À",
    "Ograve": "Ò",
    "Ugrave": "Ù",
    "Igrave": "Ì",
    "Acirc": "Â",
    "acirc": "â",
    "Ecirc": "Ê",
    "ecirc": "ê",
    "Icirc": "Î",
    "icirc": "î",
    "Ocirc": "Ô",
    "ocirc": "ô",
    "Ucirc": "Û",
    "ucirc": "û",
    "deg": "°",
    "ndash": "–",
    "mdash": "—"
  };

  return str.replace(/&([a-zA-Z0-9#]+);/g, (match, entity) => {
    if (entity.startsWith("#")) {
      try {
        const code = entity.startsWith("#x") 
          ? parseInt(entity.slice(2), 16) 
          : parseInt(entity.slice(1), 10);
        return isNaN(code) ? match : String.fromCharCode(code);
      } catch (e) {
        return match;
      }
    } else {
      return entityMap[entity] || entityMap[entity.toLowerCase()] || match;
    }
  });
}

// Helper to decode HTML entities and robustly clean/sanitize hyperlinks from any nested layouts or backslashes
function cleanAndDecodeHref(href: string): string {
  if (!href) return "";
  let decoded = href.trim();
  
  // Robust nested recursive HTML entities decoding (resolves double/triple encoded entities like &amp;rsquo; to raw apostrophe)
  let prevDecoded = "";
  let iterations = 0;
  while (decoded !== prevDecoded && decoded.includes("&") && iterations < 3) {
    prevDecoded = decoded;
    decoded = decodeHTMLEntities(decoded);
    iterations++;
  }
  
  // Remove any escaping backslashes (frequently from dynamic shortcodes or JSON structures)
  decoded = decoded.replace(/\\/g, "");
  
  // Strip trailing/leading leftovers of quotes or brackets
  decoded = decoded.replace(/^["'\s]+|["'\s]+$/g, "");
  
  return decoded;
}

// Clean up and normalize relative or absolute links to belonging domain
function normalizeUrl(urlStr: string, baseUrl: string): string | null {
  try {
    const baseObj = new URL(baseUrl);
    const resolvedUrl = new URL(urlStr, baseUrl);
    
    // Check same host
    if (resolvedUrl.hostname !== baseObj.hostname && !resolvedUrl.hostname.endsWith(`.${baseObj.hostname}`)) {
      return null;
    }
    
    // Strip hash fragments and trailing slashes for standard page unique identification
    resolvedUrl.hash = "";
    let cleanUrl = resolvedUrl.toString();
    if (cleanUrl.endsWith("/")) {
      cleanUrl = cleanUrl.slice(0, -1);
    }
    return cleanUrl;
  } catch (err) {
    return null;
  }
}

// Extract YouTube video ids from HTML
function extractYouTubeVideoIds(html: string): { id: string; embedUrl: string }[] {
  const matches: { id: string; embedUrl: string }[] = [];
  
  // Patterns for typical embedded links and iframe video players
  // Matches: youtube.com/embed/VIDEO_ID, youtube.com/watch?v=VIDEO_ID, youtu.be/VIDEO_ID
  const patterns = [
    /(?:youtube\.com|youtube-nocookie\.com)\/embed\/([a-zA-Z0-9_-]{11})/gi,
    /youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/gi,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/gi
  ];

  for (const pattern of patterns) {
    let match;
    // Reset regex index because of /g flag
    pattern.lastIndex = 0;
    while ((match = pattern.exec(html)) !== null) {
      if (match[1]) {
        matches.push({
          id: match[1],
          embedUrl: match[0]
        });
      }
    }
  }

  // Deduplicate
  const uniqueMap = new Map<string, string>();
  for (const item of matches) {
    uniqueMap.set(item.id, item.embedUrl);
  }

  return Array.from(uniqueMap.entries()).map(([id, embedUrl]) => ({ id, embedUrl }));
}

// Detect if a URL matches common draft, preview, CMS-specific revision footprints, or internal raw IDs
function isDraftOrPreviewUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const pathLower = parsed.pathname.toLowerCase();
    const searchLower = parsed.search.toLowerCase();

    // Standard draft, preview, or revision keywords + WordPress specific junk paths
    const draftKeywords = [
      "draft", "preview", "revision", "temp-", "-temp", 
      "/wp-json/", "/wp-admin/", "/wp-includes/", 
      "xmlrpc.php", "wp-login.php", "/feed/", "/rss/",
      "/comments/feed/"
    ];
    
    const isKeywordInPath = draftKeywords.some((kw) => pathLower.includes(kw));
    const isKeywordInQuery = draftKeywords.some((kw) => searchLower.includes(kw));

    // Common CMS query parameters (e.g., WordPress "?p=123", "?page_id=123", "?replytocom=123")
    if (
      parsed.searchParams.has("preview") ||
      parsed.searchParams.get("status") === "draft" ||
      parsed.searchParams.has("revision") ||
      parsed.searchParams.has("p") ||
      parsed.searchParams.has("page_id") ||
      parsed.searchParams.has("replytocom") ||
      parsed.searchParams.has("add-to-cart")
    ) {
      return true;
    }

    return isKeywordInPath || isKeywordInQuery;
  } catch (e) {
    return false;
  }
}

// Exclude specific top-level category/section pages with empty videos as requested by user
function isPageExcluded(url: string): boolean {
  try {
    const parsed = new URL(url);
    const pathLower = parsed.pathname.toLowerCase().replace(/\/$/, "");
    
    const excludedPaths = [
      "/en/artistic-production",
      "/es/produccion-artistica",
      "/produzione-artistica"
    ];
    
    return excludedPaths.includes(pathLower);
  } catch (e) {
    return false;
  }
}

// Extract same-site internal anchor link hrefs from HTML
function extractInternalHrefs(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  const regex = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let match;
  
  while ((match = regex.exec(html)) !== null) {
    const rawHref = match[1] || match[2] || "";
    const href = cleanAndDecodeHref(rawHref);
    
    // Skip external triggers
    if (
      href.startsWith("mailto:") ||
      href.startsWith("tel:") ||
      href.startsWith("javascript:") ||
      href.startsWith("#")
    ) {
      continue;
    }

    const normalized = normalizeUrl(href, baseUrl);
    if (normalized) {
      // Exclude obvious non-document attachments
      const invalidExtensions = /\.(jpg|jpeg|png|gif|pdf|zip|mp3|mp4|wav|docx|xlsx|css|js|xml|svg|txt)$/i;
      if (!invalidExtensions.test(normalized)) {
        links.push(normalized);
      }
    }
  }
  return [...new Set(links)];
}

// Check with official YouTube OEmbed API to verify video visibility
async function verifyYouTubeVideo(videoId: string): Promise<YouTubeCheckCache> {
  // Check memory Cache first
  if (youtubeCache.has(videoId)) {
    const cached = youtubeCache.get(videoId)!;
    if (!cached.checking) {
      return cached;
    }
  }

  const resultState: YouTubeCheckCache = { online: null, checking: true };
  youtubeCache.set(videoId, resultState);

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const response = await fetch(oembedUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      }
    });

    if (response.ok) {
      const data = await response.json() as any;
      const updated: YouTubeCheckCache = {
        online: true,
        checking: false,
        title: data.title || "Untitled Video",
        author: data.author_name || "Unknown Creator"
      };
      youtubeCache.set(videoId, updated);
      return updated;
    } else {
      let reason = `HTTP ${response.status}`;
      if (response.status === 404) {
        reason = "Deleted, private or missing";
      } else if (response.status === 400) {
        reason = "Invalid Video ID / Removed";
      } else if (response.status === 401) {
        reason = "Requires authentication / Private";
      }
      const updated: YouTubeCheckCache = {
        online: false,
        checking: false,
        reason
      };
      youtubeCache.set(videoId, updated);
      return updated;
    }
  } catch (err: any) {
    const updated: YouTubeCheckCache = {
      online: false,
      checking: false,
      reason: `Fetch failed: ${err.message}`
    };
    youtubeCache.set(videoId, updated);
    return updated;
  }
}

// Discover URLs from XML Sitemaps to extract full portfolio links bypassing webpage pagination issues
async function discoverUrlsFromSitemaps(hostBase: string): Promise<string[]> {
  const discovered = new Set<string>();
  const potentialSitemaps = [
    new URL("/sitemap_index.xml", hostBase).toString(),
    new URL("/sitemap.xml", hostBase).toString(),
    new URL("/wp-sitemap.xml", hostBase).toString()
  ];

  const sitemapQueue: string[] = [...potentialSitemaps];
  const visitedSitemaps = new Set<string>();

  while (sitemapQueue.length > 0) {
    const sitemapUrl = sitemapQueue.shift()!;
    if (visitedSitemaps.has(sitemapUrl)) continue;
    visitedSitemaps.add(sitemapUrl);

    try {
      const response = await fetchSafe(sitemapUrl, 20000, 3);
      if (!response.ok) continue;
      const text = await response.text();
      
      const locRegex = /<loc>([^<]+)<\/loc>/gi;
      let match;
      while ((match = locRegex.exec(text)) !== null) {
        const urlStr = match[1].trim();
        if (urlStr.endsWith(".xml") || urlStr.includes("/sitemap")) {
          if (!visitedSitemaps.has(urlStr) && !sitemapQueue.includes(urlStr)) {
            sitemapQueue.push(urlStr);
          }
        } else {
          const norm = normalizeUrl(urlStr, hostBase);
          if (norm) {
            discovered.add(norm);
          }
        }
      }
    } catch (e) {
      // Quietly skip errors
    }
  }

  return Array.from(discovered);
}

// Background Crawling Task
async function runBackgroundCrawl(jobId: string, startUrl: string, maxPages: number) {
  const normStart = normalizeUrl(startUrl, startUrl);
  if (!normStart) {
    if (activeJob && activeJob.id === jobId) {
      activeJob.status = "failed";
      activeJob.error = "Invalid starter URL host configuration.";
    }
    return;
  }

  const queue: string[] = [normStart];
  const visited = new Set<string>();
  const checkPromises: Promise<any>[] = [];
  
  // Scanned pages and found videos tracks
  const scannedPagesMap = new Map<string, CrawlPage>();
  const foundVideosMap = new Map<string, WebVideo>();

  // Determine standard sections dynamically from start URL to avoid mixing them up
  const isArtSection = startUrl.includes("/produzione-artistica") || startUrl.includes("/artistic-production") || startUrl.includes("/produccion-artistica");
  const isNewsSection = startUrl.includes("/news") || startUrl.includes("/notizie") || startUrl.includes("/events");
  const isGallerySection = startUrl.includes("/gallery") || startUrl.includes("/galeria");

  let allowedKeywords: string[] = [];

  if (isArtSection) {
    allowedKeywords = ["produzione-artistica", "artistic-production", "produccion-artistica"];
  } else if (isNewsSection) {
    allowedKeywords = ["news", "notizie", "events", "info"];
  } else if (isGallerySection) {
    allowedKeywords = ["gallery", "galeria"];
  } else {
    // Starting from Home allows all keyword matching
    allowedKeywords = [
      "produzione-artistica",
      "artistic-production",
      "produccion-artistica",
      "gallery",
      "galeria",
      "news",
      "notizie",
      "events"
    ];
  }

  // Dynamically include paths related to the starting section if the user specifies a specific section
  try {
    const parsedStart = new URL(normStart);
    const startSegments = parsedStart.pathname.split("/").filter(Boolean);
    for (const segment of startSegments) {
      if (segment && segment.length > 2 && !allowedKeywords.includes(segment)) {
        allowedKeywords.push(segment);
      }
    }
    // Expand corresponding language terms or common sister keywords as well
    if (allowedKeywords.includes("news")) {
      allowedKeywords.push("notizie", "events", "info");
    }
    if (allowedKeywords.includes("notizie") && !allowedKeywords.includes("news")) {
      allowedKeywords.push("news", "events", "info");
    }
  } catch (e) {
    // quiet bypass
  }

  scannedPagesMap.set(normStart, {
    url: normStart,
    videosCount: 0,
    status: "pending"
  });

  // Attempt sitemap auto-discovery for more thorough page detection (bypasses HTML pagination limitations)
  try {
    if (activeJob && activeJob.id === jobId) {
      activeJob.currentUrl = "Discovering paths via sitemap...";
    }
    const sitemapUrls = await discoverUrlsFromSitemaps(normStart);
    
    let matchedFromSitemaps = 0;
    for (const url of sitemapUrls) {
      try {
        if (isDraftOrPreviewUrl(url) || isPageExcluded(url)) {
          continue;
        }
        const pathLower = new URL(url).pathname.toLowerCase();
        const isTargetSection = allowedKeywords.some(keyword => pathLower.includes(keyword));
        const isLanguageRoot = pathLower === "" || pathLower === "/" || pathLower === "/en" || pathLower === "/en/" || pathLower === "/es" || pathLower === "/es/";
        
        if (isTargetSection || isLanguageRoot) {
          const normLink = normalizeUrl(url, normStart);
          if (normLink && !scannedPagesMap.has(normLink)) {
            scannedPagesMap.set(normLink, {
              url: normLink,
              videosCount: 0,
              status: "pending"
            });
            if (!queue.includes(normLink)) {
              queue.push(normLink);
            }
            matchedFromSitemaps++;
          }
        }
      } catch (err) {
        // Safe skip
      }
    }
    if (activeJob && activeJob.id === jobId) {
      activeJob.pagesDiscovered = scannedPagesMap.size;
    }
  } catch (sitemapErr) {
    console.error("Sitemap discovery failed or skipped:", sitemapErr);
  }

  // Active track of running crawler connections
  let activeCrawlsCount = 0;

  async function crawlWorker() {
    while (true) {
      // Exit condition checks
      if (!activeJob || activeJob.id !== jobId || activeJob.status !== "running") {
        break;
      }
      if (visited.size >= maxPages) {
        break;
      }

      // Select next URL from queue
      let currentCleanUrl: string | undefined;
      while (queue.length > 0) {
        const candidate = queue.shift()!;
        if (!visited.has(candidate)) {
          currentCleanUrl = candidate;
          break;
        }
      }

      if (!currentCleanUrl) {
        // If queue is empty, wait briefly in case other active workers discover links
        if (activeCrawlsCount > 0) {
          await new Promise((r) => setTimeout(r, 100));
          continue;
        } else {
          // Truly exhausted
          break;
        }
      }

      // Perform crawling task on currentCleanUrl
      activeCrawlsCount++;
      visited.add(currentCleanUrl);

      // Update active state
      if (activeJob && activeJob.id === jobId) {
        activeJob.currentUrl = currentCleanUrl;
        activeJob.pagesScanned = visited.size;
      }

      let pageObj = scannedPagesMap.get(currentCleanUrl);
      if (!pageObj) {
        pageObj = { url: currentCleanUrl, videosCount: 0, status: "scanning" };
      } else {
        pageObj.status = "scanning";
      }
      scannedPagesMap.set(currentCleanUrl, pageObj);

      // Save intermediate datasets
      if (activeJob && activeJob.id === jobId) {
        activeJob.scannedPages = Array.from(scannedPagesMap.values());
        activeJob.videos = Array.from(foundVideosMap.values());
        activeJob.pagesDiscovered = scannedPagesMap.size;
      }

      try {
        const response = await fetchSafe(currentCleanUrl, 30000, 3);

        if (!response.ok) {
          pageObj.status = "failed";
          pageObj.error = `HTTP response status ${response.status}`;
          scannedPagesMap.set(currentCleanUrl, pageObj);
        } else {
          const contentType = response.headers.get("content-type") || "";
          if (!contentType.includes("text/html")) {
            pageObj.status = "failed";
            pageObj.error = "Not an HTML document";
            scannedPagesMap.set(currentCleanUrl, pageObj);
          } else {
            const html = await response.text();

            // Extract page title
            const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
            if (titleMatch && titleMatch[1]) {
              pageObj.title = titleMatch[1].trim();
            }

            // Extract YouTube embeds
            const videosOnPage = extractYouTubeVideoIds(html);
            pageObj.videosCount = videosOnPage.length;
            pageObj.status = "scanned";
            scannedPagesMap.set(currentCleanUrl, pageObj);

            // Populate unique video maps
            for (let i = 0; i < videosOnPage.length; i++) {
              const yt = videosOnPage[i];
              let vItem = foundVideosMap.get(yt.id);
              if (!vItem) {
                vItem = {
                  id: yt.id,
                  embedUrls: [yt.embedUrl],
                  foundOnPages: [currentCleanUrl],
                  status: { online: null, checking: true },
                  positions: { [currentCleanUrl]: i }
                };
                foundVideosMap.set(yt.id, vItem);

                // Run YouTube validation asynchronously
                const verifyPromise = verifyYouTubeVideo(yt.id).then((verifiedStatus) => {
                  if (activeJob && activeJob.id === jobId) {
                    const currentVideo = foundVideosMap.get(yt.id);
                    if (currentVideo) {
                      currentVideo.status = verifiedStatus;
                      activeJob.videos = Array.from(foundVideosMap.values());
                    }
                  }
                });
                checkPromises.push(verifyPromise);
              } else {
                if (!vItem.foundOnPages.includes(currentCleanUrl)) {
                  vItem.foundOnPages.push(currentCleanUrl);
                }
                if (!vItem.embedUrls.includes(yt.embedUrl)) {
                  vItem.embedUrls.push(yt.embedUrl);
                }
                if (!vItem.positions) {
                  vItem.positions = {};
                }
                vItem.positions[currentCleanUrl] = i;
              }
            }

            // Extract and queue internal links
            const internalLinks = extractInternalHrefs(html, currentCleanUrl);
            for (const link of internalLinks) {
              try {
                if (isDraftOrPreviewUrl(link) || isPageExcluded(link)) {
                  continue;
                }
                const pathLower = new URL(link).pathname.toLowerCase();
                const isTargetSection = allowedKeywords.some(keyword => pathLower.includes(keyword));
                const isLanguageRoot = pathLower === "/" || pathLower === "/en" || pathLower === "/en/" || pathLower === "/es" || pathLower === "/es/";

                if (!isTargetSection && !isLanguageRoot) {
                  continue;
                }
              } catch (e) {
                continue;
              }

              if (!visited.has(link) && !queue.includes(link) && scannedPagesMap.size < maxPages + 50) {
                if (scannedPagesMap.size < maxPages) {
                  queue.push(link);
                  scannedPagesMap.set(link, {
                    url: link,
                    videosCount: 0,
                    status: "pending"
                  });
                }
              }
            }
          }
        }
      } catch (err: any) {
        pageObj.status = "failed";
        pageObj.error = err.message || "Timeout or Network issue";
        scannedPagesMap.set(currentCleanUrl, pageObj);
      }

      activeCrawlsCount--;

      // Synchronize live status after every crawl completes
      if (activeJob && activeJob.id === jobId) {
        activeJob.scannedPages = Array.from(scannedPagesMap.values());
        activeJob.videos = Array.from(foundVideosMap.values());
        activeJob.pagesDiscovered = scannedPagesMap.size;
      }

      // Delay cordiale e dinamico (200ms - 500ms) per velocizzare le scansioni pur evitando blocchi sul server d'hosting
      const randomDelay = Math.floor(Math.random() * 301) + 200; // 200ms - 500ms
      await new Promise((r) => setTimeout(r, randomDelay));
    }
  }

  // Start 3 concurrent crawl workers for faster processing
  const CONCURRENCY = 3;
  const workers: Promise<void>[] = [];
  for (let i = 0; i < CONCURRENCY; i++) {
    workers.push(crawlWorker());
  }
  await Promise.all(workers);

  // Wait for all outstanding video verifications to complete
  try {
    await Promise.all(checkPromises);
  } catch (err) {
    console.error("Error awaiting check promises:", err);
  }

  // Automatic one-time retry campaign for any failed pages before completing the scan
  if (activeJob && activeJob.id === jobId && activeJob.status === "running") {
    const failedPages = activeJob.scannedPages.filter(p => p.status === "failed");
    if (failedPages.length > 0) {
      console.log(`[Auto-Retry] Initiating automatic retry for ${failedPages.length} failed pages...`);
      activeJob.currentUrl = `Retrying ${failedPages.length} failed pages...`;

      // Set failed pages back to pending state for the auto-retry pass
      for (const p of failedPages) {
        p.status = "pending";
        p.error = undefined;
      }

      // Initialize maps for indexing during retry
      const retryScannedPagesMap = new Map<string, CrawlPage>();
      for (const page of activeJob.scannedPages) {
        retryScannedPagesMap.set(page.url, page);
      }

      const retryFoundVideosMap = new Map<string, WebVideo>();
      for (const video of activeJob.videos) {
        retryFoundVideosMap.set(video.id, video);
      }

      const retryQueue = failedPages.map(p => p.url);
      const retryPromises: Promise<any>[] = [];

      async function retryWorker() {
        while (true) {
          if (!activeJob || activeJob.id !== jobId || activeJob.status !== "running") {
            break;
          }

          const currentCleanUrl = retryQueue.shift();
          if (!currentCleanUrl) {
            break;
          }

          activeJob.currentUrl = `Retrying: ${currentCleanUrl}`;
          const pageObj = retryScannedPagesMap.get(currentCleanUrl);
          if (pageObj) {
            pageObj.status = "scanning";
          }

          // Broadcast update
          activeJob.scannedPages = Array.from(retryScannedPagesMap.values());

          try {
            const response = await fetchSafe(currentCleanUrl, 30000, 3);

            if (!response.ok) {
              if (pageObj) {
                pageObj.status = "failed";
                pageObj.error = `HTTP response status ${response.status}`;
              }
            } else {
              const contentType = response.headers.get("content-type") || "";
              if (!contentType.includes("text/html")) {
                if (pageObj) {
                  pageObj.status = "failed";
                  pageObj.error = "Not an HTML document";
                }
              } else {
                const html = await response.text();

                if (pageObj) {
                  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
                  if (titleMatch && titleMatch[1]) {
                    pageObj.title = titleMatch[1].trim();
                  }

                  const videosOnPage = extractYouTubeVideoIds(html);
                  pageObj.videosCount = videosOnPage.length;
                  pageObj.status = "scanned";

                  // Process found videos
                  for (let i = 0; i < videosOnPage.length; i++) {
                    const yt = videosOnPage[i];
                    let vItem = retryFoundVideosMap.get(yt.id);
                    if (!vItem) {
                      vItem = {
                        id: yt.id,
                        embedUrls: [yt.embedUrl],
                        foundOnPages: [currentCleanUrl],
                        status: { online: null, checking: true },
                        positions: { [currentCleanUrl]: i }
                      };
                      retryFoundVideosMap.set(yt.id, vItem);

                      const verifyPromise = verifyYouTubeVideo(yt.id).then((verifiedStatus) => {
                        if (activeJob && activeJob.id === jobId) {
                          const currentVideo = retryFoundVideosMap.get(yt.id);
                          if (currentVideo) {
                            currentVideo.status = verifiedStatus;
                            activeJob.videos = Array.from(retryFoundVideosMap.values());
                          }
                        }
                      });
                      retryPromises.push(verifyPromise);
                    } else {
                      if (!vItem.foundOnPages.includes(currentCleanUrl)) {
                        vItem.foundOnPages.push(currentCleanUrl);
                      }
                      if (!vItem.embedUrls.includes(yt.embedUrl)) {
                        vItem.embedUrls.push(yt.embedUrl);
                      }
                      if (!vItem.positions) {
                        vItem.positions = {};
                      }
                      vItem.positions[currentCleanUrl] = i;
                    }
                  }
                }
              }
            }
          } catch (err: any) {
            if (pageObj) {
              pageObj.status = "failed";
              pageObj.error = err.message || "Timeout or Network issue";
            }
          }

          if (activeJob && activeJob.id === jobId) {
            activeJob.scannedPages = Array.from(retryScannedPagesMap.values());
            activeJob.videos = Array.from(retryFoundVideosMap.values());
          }

          await new Promise((r) => setTimeout(r, 40));
        }
      }

      const retryConcurrency = Math.min(6, failedPages.length);
      const retryWorkers: Promise<void>[] = [];
      for (let i = 0; i < retryConcurrency; i++) {
        retryWorkers.push(retryWorker());
      }
      await Promise.all(retryWorkers);

      try {
        await Promise.all(retryPromises);
      } catch (err) {
        console.error("Error awaiting auto-retry check promises:", err);
      }
    }
  }

  // Complete job
  if (activeJob && activeJob.id === jobId && activeJob.status === "running") {
    activeJob.status = "completed";
    activeJob.endTime = new Date().toISOString();
    activeJob.currentUrl = undefined;

    // Auto-save the snapshot
    try {
      const snapshots = readSnapshots();
      const onlineCount = activeJob.videos.filter((v: any) => v.status.online === true).length;
      const offlineCount = activeJob.videos.filter((v: any) => v.status.online === false).length;
      
      const now = new Date();
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const formattedTitle = `Scan ${monthNames[now.getMonth()]} ${now.getDate()}, ${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;

      const autoSnapshot = {
        id: "snap-auto-" + Math.random().toString(36).substring(2, 11),
        name: formattedTitle,
        timestamp: now.toISOString(),
        pageLimit: activeJob.pageLimit || 0,
        pagesScanned: activeJob.scannedPages?.length || 0,
        totalVideos: activeJob.videos?.length || 0,
        onlineCount,
        offlineCount,
        job: JSON.parse(JSON.stringify(activeJob))
      };
      
      snapshots.unshift(autoSnapshot);
      writeSnapshots(snapshots);
      console.log(`Auto-snapshot captured successfully: ${formattedTitle}`);
    } catch (autoErr) {
      console.error("Auto snapshot generation failed:", autoErr);
    }
  }
}

// Background Crawl Retry for Failed Pages
async function runRetryFailedCrawl(jobId: string) {
  if (!activeJob || activeJob.id !== jobId) {
    return;
  }

  const failedPages = activeJob.scannedPages.filter(p => p.status === "failed");
  if (failedPages.length === 0) {
    activeJob.status = "completed";
    return;
  }

  // Set failed pages back to pending state
  for (const page of failedPages) {
    page.status = "pending";
    page.error = undefined;
  }

  // Reload current state into maps for indexing
  const scannedPagesMap = new Map<string, CrawlPage>();
  for (const page of activeJob.scannedPages) {
    scannedPagesMap.set(page.url, page);
  }

  const foundVideosMap = new Map<string, WebVideo>();
  for (const video of activeJob.videos) {
    foundVideosMap.set(video.id, video);
  }

  const queue = failedPages.map(p => p.url);
  const visited = new Set<string>();
  const checkPromises: Promise<any>[] = [];

  let activeCrawlsCount = 0;

  async function crawlWorker() {
    while (true) {
      if (!activeJob || activeJob.id !== jobId || activeJob.status !== "running") {
        break;
      }

      // Dequeue next URL
      const currentCleanUrl = queue.shift();
      if (!currentCleanUrl) {
        break;
      }

      activeCrawlsCount++;
      visited.add(currentCleanUrl);

      // Track active target url
      if (activeJob && activeJob.id === jobId) {
        activeJob.currentUrl = currentCleanUrl;
      }

      const pageObj = scannedPagesMap.get(currentCleanUrl);
      if (pageObj) {
        pageObj.status = "scanning";
        scannedPagesMap.set(currentCleanUrl, pageObj);
      }

      // Broadcast update
      if (activeJob && activeJob.id === jobId) {
        activeJob.scannedPages = Array.from(scannedPagesMap.values());
      }

      try {
        const response = await fetchSafe(currentCleanUrl, 30000, 3);

        if (!response.ok) {
          if (pageObj) {
            pageObj.status = "failed";
            pageObj.error = `HTTP response status ${response.status}`;
          }
        } else {
          const contentType = response.headers.get("content-type") || "";
          if (!contentType.includes("text/html")) {
            if (pageObj) {
              pageObj.status = "failed";
              pageObj.error = "Not an HTML document";
            }
          } else {
            const html = await response.text();

            if (pageObj) {
              // Extract page title
              const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
              if (titleMatch && titleMatch[1]) {
                pageObj.title = titleMatch[1].trim();
              }

              // Extract YouTube embeds
              const videosOnPage = extractYouTubeVideoIds(html);
              pageObj.videosCount = videosOnPage.length;
              pageObj.status = "scanned";

              // Process found videos
              for (let i = 0; i < videosOnPage.length; i++) {
                const yt = videosOnPage[i];
                let vItem = foundVideosMap.get(yt.id);
                if (!vItem) {
                  vItem = {
                    id: yt.id,
                    embedUrls: [yt.embedUrl],
                    foundOnPages: [currentCleanUrl],
                    status: { online: null, checking: true },
                    positions: { [currentCleanUrl]: i }
                  };
                  foundVideosMap.set(yt.id, vItem);

                  const verifyPromise = verifyYouTubeVideo(yt.id).then((verifiedStatus) => {
                    if (activeJob && activeJob.id === jobId) {
                      const currentVideo = foundVideosMap.get(yt.id);
                      if (currentVideo) {
                        currentVideo.status = verifiedStatus;
                        activeJob.videos = Array.from(foundVideosMap.values());
                      }
                    }
                  });
                  checkPromises.push(verifyPromise);
                } else {
                  if (!vItem.foundOnPages.includes(currentCleanUrl)) {
                    vItem.foundOnPages.push(currentCleanUrl);
                  }
                  if (!vItem.embedUrls.includes(yt.embedUrl)) {
                    vItem.embedUrls.push(yt.embedUrl);
                  }
                  if (!vItem.positions) {
                    vItem.positions = {};
                  }
                  vItem.positions[currentCleanUrl] = i;
                }
              }
            }
          }
        }
      } catch (err: any) {
        if (pageObj) {
          pageObj.status = "failed";
          pageObj.error = err.message || "Timeout or Network issue";
        }
      }

      activeCrawlsCount--;

      // Synchronize live status back to active session
      if (activeJob && activeJob.id === jobId) {
        activeJob.scannedPages = Array.from(scannedPagesMap.values());
        activeJob.videos = Array.from(foundVideosMap.values());
      }

      // Delay cordiale e dinamico (200ms - 500ms) per velocizzare le scansioni pur evitando blocchi sul server d'hosting
      const randomDelay = Math.floor(Math.random() * 301) + 200; // 200ms - 500ms
      await new Promise((r) => setTimeout(r, randomDelay));
    }
  }

  const CONCURRENCY = Math.min(3, failedPages.length);
  const workers: Promise<void>[] = [];
  for (let i = 0; i < CONCURRENCY; i++) {
    workers.push(crawlWorker());
  }
  await Promise.all(workers);

  try {
    await Promise.all(checkPromises);
  } catch (err) {
    console.error("Error awaiting retry check promises:", err);
  }

  // Finalize
  if (activeJob && activeJob.id === jobId && activeJob.status === "running") {
    activeJob.status = "completed";
    activeJob.endTime = new Date().toISOString();
    activeJob.currentUrl = undefined;

    // Trigger updated snapshot local save
    try {
      const snapshots = readSnapshots();
      const onlineCount = activeJob.videos.filter((v: any) => v.status.online === true).length;
      const offlineCount = activeJob.videos.filter((v: any) => v.status.online === false).length;
      
      const now = new Date();
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const formattedTitle = `Scan (Retry) ${monthNames[now.getMonth()]} ${now.getDate()}, ${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;

      const existingIndex = snapshots.findIndex(s => s.job && s.job.id === activeJob.id);
      const autoSnapshot = {
        id: existingIndex !== -1 ? snapshots[existingIndex].id : "snap-auto-" + Math.random().toString(36).substring(2, 11),
        name: formattedTitle,
        timestamp: now.toISOString(),
        pageLimit: activeJob.pageLimit || 0,
        pagesScanned: activeJob.scannedPages?.length || 0,
        totalVideos: activeJob.videos?.length || 0,
        onlineCount,
        offlineCount,
        job: JSON.parse(JSON.stringify(activeJob))
      };
      
      if (existingIndex !== -1) {
        snapshots[existingIndex] = autoSnapshot;
        console.log(`Auto-snapshot updated in-place for job ID ${activeJob.id}: ${formattedTitle}`);
      } else {
        snapshots.unshift(autoSnapshot);
        console.log(`Auto-snapshot updated and saved: ${formattedTitle}`);
      }
      writeSnapshots(snapshots);
    } catch (e) {
      console.error("Local auto snapshot save in retry failed:", e);
    }
  }
}

// ==========================================
// BACKGROUND HYPERLINKS CRAWLING LOGIC
// ==========================================

let activeHyperlinkJob: any | null = null;

async function fetchWithAbsoluteTimeout(url: string, options: any = {}, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const { signal: userSignal, ...restOptions } = options;
  
  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`Timeout di rete assoluto dopo ${timeoutMs}ms (mancanza di connessione o server lento)`));
  }, timeoutMs);

  if (userSignal) {
    if (userSignal.aborted) {
      clearTimeout(timeoutId);
      throw userSignal.reason || new Error("Aborted");
    }
    userSignal.addEventListener("abort", () => {
      controller.abort(userSignal.reason);
    });
  }

  try {
    const response = await fetch(url, {
      ...restOptions,
      signal: controller.signal
    });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

const USER_AGENTS_POOL = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Mobile/15E148 Safari/604.1"
];

function getRandomUserAgent(): string {
  return USER_AGENTS_POOL[Math.floor(Math.random() * USER_AGENTS_POOL.length)];
}

async function fetchSafe(url: string, timeoutMs: number = 30000, maxAttempts: number = 3): Promise<Response> {
  let lastErr: any = null;
  
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const userAgent = getRandomUserAgent();
      const headersObj: Record<string, string> = {
        "User-Agent": userAgent,
        "Accept": url.endsWith(".xml") || url.includes("sitemap")
          ? "text/xml,application/xml,application/xhtml+xml,text/html;q=0.9,*/*;q=0.8"
          : "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8",
        "Accept-Language": "it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7",
        "Accept-Encoding": "gzip, deflate, br",
        "Connection": "keep-alive",
        "Upgrade-Insecure-Requests": "1"
      };

      // Dynamic friendly jitter delay
      const waitMs = Math.floor(Math.random() * 700) + 300;
      await new Promise(r => setTimeout(r, waitMs));

      console.log(`[fetchSafe] Requesting ${url} (Attempt ${attempt}/${maxAttempts})`);
      
      const res = await fetchWithAbsoluteTimeout(url, {
        headers: headersObj
      }, timeoutMs);

      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP Status ${res.status}`);
      }

      return res;
    } catch (err: any) {
      lastErr = err;
      const attemptWait = attempt * 1500 + Math.floor(Math.random() * 1000);
      let errorDetails = err.message || String(err);
      if (err.cause) {
        const causeMsg = err.cause.message || err.cause.code || String(err.cause);
        errorDetails += ` (Cause: ${causeMsg})`;
      } else if (err.code) {
        errorDetails += ` (Code: ${err.code})`;
      }
      console.warn(`[fetchSafe] Attempt ${attempt}/${maxAttempts} for ${url} failed: ${errorDetails}. Retrying in ${attemptWait}ms...`);
      if (attempt < maxAttempts) {
        await new Promise(r => setTimeout(r, attemptWait));
      }
    }
  }
  throw lastErr || new Error(`Network block or timeout failed after ${maxAttempts} attempts`);
}

async function checkHyperlinkStatus(url: string): Promise<{status: number | null, statusText?: string, error?: string}> {
  try {
    const isWikipedia = url.toLowerCase().includes("wikipedia.org");
    
    // Wikipedia requires a custom polite User-Agent with contact information to avoid 403 and 429 errors from Google Cloud IPs
    const userAgent = isWikipedia
      ? "LuisBacalovHyperlinkIntegrityChecker/1.0 (https://luisbacalov.com; mailto:giovanni.bacalov@gmail.com)"
      : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

    // If it is Wikipedia, avoid parallel swarm by adding a random delay (between 400ms and 1500ms) and skip HEAD entirely to save requests
    if (isWikipedia) {
      const waitMs = Math.floor(Math.random() * 1100) + 400;
      await new Promise(r => setTimeout(r, waitMs));
    }

    if (!isWikipedia) {
      try {
        // Attempt HEAD request first (quick, does not download body)
        const headResponse = await fetchWithAbsoluteTimeout(url, {
          method: "HEAD",
          headers: {
            "User-Agent": userAgent
          },
          redirect: "follow"
        }, 15000); // 15s absolute timeout

        if (headResponse.ok || (headResponse.status >= 200 && headResponse.status < 400)) {
          return {
            status: headResponse.status,
            statusText: headResponse.statusText
          };
        }
      } catch (err) {
        // Fall back to GET below
      }
    }

    // Try GET request
    const getResponse = await fetchWithAbsoluteTimeout(url, {
      method: "GET",
      headers: {
        "User-Agent": userAgent,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "it-IT,it;q=0.9,en;q=0.8"
      },
      redirect: "follow"
    }, 25000); // 25s absolute timeout

    // If still getting 429 (Too many requests), wait briefly and try once more
    if (getResponse.status === 429) {
      const retryWaitMs = isWikipedia ? 3500 : 2000;
      await new Promise(r => setTimeout(r, retryWaitMs));
      
      const retryResponse = await fetchWithAbsoluteTimeout(url, {
        method: "GET",
        headers: {
          "User-Agent": userAgent,
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "it-IT,it;q=0.9,en;q=0.8"
        },
        redirect: "follow"
      }, 30000); // 30s absolute timeout
      
      return {
        status: retryResponse.status,
        statusText: retryResponse.statusText
      };
    }

    return {
      status: getResponse.status,
      statusText: getResponse.statusText
    };
  } catch (err: any) {
    return {
      status: null,
      error: err.message || "Network request failed"
    };
  }
}

async function runBackgroundHyperlinksCrawl(jobId: string, baseDomain: string) {
  let watchdogInterval: NodeJS.Timeout | null = null;
  try {
    const parsedBase = new URL(baseDomain);
    const origin = parsedBase.origin;
    const hostname = parsedBase.hostname;

    let lastProgressTime = Date.now();
    let consecutiveNetworkErrors = 0;

    watchdogInterval = setInterval(() => {
      if (!activeHyperlinkJob || activeHyperlinkJob.id !== jobId || activeHyperlinkJob.status !== "running") {
        if (watchdogInterval) clearInterval(watchdogInterval);
        return;
      }
      const inactivityMs = Date.now() - lastProgressTime;
      if (inactivityMs > 45000) {
        console.warn(`Watchdog: 45s inactivity reached for job ${jobId}. Aborting crawl and restoring last completed scan.`);
        if (watchdogInterval) clearInterval(watchdogInterval);

        activeHyperlinkJob = {
          status: "failed",
          error: "NETWORK_ERROR",
          links: [],
          scannedPages: [],
          pagesDiscovered: 0,
          linksDiscovered: 0,
          linksChecked: 0,
          pagesScanned: 0,
          failedPages: [],
          restoredFromCache: false,
          endTime: new Date().toISOString(),
          startTime: (activeHyperlinkJob && activeHyperlinkJob.startTime) || new Date().toISOString()
        };
        saveLastHyperlinkScan(activeHyperlinkJob);
      }
    }, 10000);

    // Entry URLs to crawl in three languages (without trailing slashes for consistency)
    const entryPaths = [
      "/produzione-artistica",
      "/en/produzione-artistica",
      "/es/produzione-artistica"
    ];

    const queue: string[] = entryPaths.map(p => new URL(p, origin).toString());

    // Auto-discover paths from sitemaps to bypass HTML pagination / infinite scroll limitations
    try {
      if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
        activeHyperlinkJob.currentUrl = "Scansione sitemap per trovare tutti i dettagli delle opere...";
      }
      const sitemapUrls = await discoverUrlsFromSitemaps(baseDomain);
      
      const allowedKeywords = [
        "produzione-artistica",
        "artistic-production",
        "produccion-artistica"
      ];

      for (const url of sitemapUrls) {
        try {
          if (isDraftOrPreviewUrl(url)) {
            continue;
          }
          const pathLower = new URL(url).pathname.toLowerCase();
          const isTargetSection = allowedKeywords.some(keyword => pathLower.includes(keyword));
          const normLink = url.replace(/\/$/, "");
          
          if (isTargetSection && normLink) {
            if (!queue.includes(normLink) && !queue.includes(normLink + "/")) {
              queue.push(normLink);
            }
          }
        } catch (e) {}
      }
    } catch (err) {
      console.warn("Could not pre-populate queue from XML sitemaps for hyperlinks:", err);
    }

    const visitedPages = new Set<string>();

    // Map: external url -> Set of internal pages where it was encountered
    const externalLinksMap = new Map<string, Set<string>>();

    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      activeHyperlinkJob.currentUrl = "Inizializzazione scansione...";
      activeHyperlinkJob.pagesDiscovered = queue.length;
      activeHyperlinkJob.scannedPages = [...queue];
      activeHyperlinkJob.failedPages = [];
      activeHyperlinkJob.visitedPages = [];
    }

    let activeWorkers = 0;

    // Stage 1: Crawl internal pages to extract external links
    async function internalCrawlWorker() {
      while (true) {
        if (!activeHyperlinkJob || activeHyperlinkJob.id !== jobId || activeHyperlinkJob.status !== "running") {
          break;
        }

        let currentUrl = queue.shift();
        if (!currentUrl) {
          break;
        }

        // Normalize URL to compare
        let normalizedCurrent = currentUrl.replace(/\/$/, "");

        if (visitedPages.has(normalizedCurrent)) {
          continue;
        }

        visitedPages.add(normalizedCurrent);
        activeWorkers++;
        if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
          activeHyperlinkJob.visitedPages = Array.from(visitedPages);
        }

        try {
          let html: string | null = null;
          let attempt = 0;
          const maxAttempts = 2;

          while (attempt < maxAttempts) {
            attempt++;
            try {
              if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
                activeHyperlinkJob.currentUrl = attempt > 1 
                  ? `Analisi (Riprovo ${attempt}/${maxAttempts}): ${currentUrl}`
                  : `Analisi: ${currentUrl}`;
                activeHyperlinkJob.pagesScanned = visitedPages.size;
              }

              // Use standard friendly timeouts: first attempt 35s, second attempt 60s
              const timeoutValue = attempt === 1 ? 35000 : 60000;
              const response = await fetchSafe(currentUrl, timeoutValue, 3);

              lastProgressTime = Date.now();
              consecutiveNetworkErrors = 0;

              if (response.ok) {
                html = await response.text();
                break; // Exit retry loop
              } else {
                console.warn(`Internal crawl got status ${response.status} for ${currentUrl} (tentativo ${attempt})`);
              }
            } catch (err: any) {
              console.error(`Attempt ${attempt} for internal page ${currentUrl} failed:`, err.message || err);
              
              const errMsg = (err.message || "").toLowerCase();
              const isNetError = errMsg.includes("fetch failed") || 
                                 errMsg.includes("enotfound") || 
                                 errMsg.includes("eai_again") || 
                                 errMsg.includes("econnreset") || 
                                 errMsg.includes("econnrefused") || 
                                 errMsg.includes("network error") ||
                                 errMsg.includes("system error");
              
              if (isNetError) {
                consecutiveNetworkErrors++;
                if (consecutiveNetworkErrors >= 8) {
                  throw new Error("Perdita persistente della connessione di rete rilevata durante la scansione delle pagine.");
                }
              }

              if (attempt >= maxAttempts) {
                console.warn(`Failed to crawl internal page ${currentUrl} after ${maxAttempts} attempts.`);
              } else {
                // Short sleep before retry
                await new Promise(r => setTimeout(r, 1500));
              }
            }
          }

          if (html) {
            // Succeeded: make sure it is NOT in failedPages
            if (activeHyperlinkJob && activeHyperlinkJob.id === jobId && activeHyperlinkJob.failedPages) {
              activeHyperlinkJob.failedPages = activeHyperlinkJob.failedPages.filter((p: string) => p !== currentUrl);
            }
            // Extract ONLY actual <a> anchor link hrefs, ignoring stylesheets, fonts, dns-prefetch metadata, etc.
            const aTagRegex = /<a\s+[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
            let match;
            while ((match = aTagRegex.exec(html)) !== null) {
              const rawHref = match[1] || match[2] || "";
              const href = cleanAndDecodeHref(rawHref);

              // Skip typical non-web trigger schemas
              if (
                href.startsWith("mailto:") ||
                href.startsWith("tel:") ||
                href.startsWith("javascript:") ||
                href.startsWith("#") ||
                href.startsWith("whatsapp:")
              ) {
                continue;
              }

              // Determine if internal or external
              let absoluteUrlStr = "";
              let isInternal = false;

              try {
                const resolved = new URL(href, currentUrl);
                absoluteUrlStr = resolved.toString();
                
                // Compare hostname
                if (resolved.hostname === hostname || resolved.hostname.endsWith(`.${hostname}`)) {
                  isInternal = true;
                }
              } catch (err) {
                // If it starts with / or is relative
                if (href.startsWith("/") || (!href.includes("://") && !href.startsWith("mailto:") && !href.startsWith("tel:"))) {
                  isInternal = true;
                  try {
                    absoluteUrlStr = new URL(href, currentUrl).toString();
                  } catch (innerErr) {}
                }
              }

              if (isInternal && absoluteUrlStr) {
                // Keep only "Produzione artistica" sections
                const cleanUrl = absoluteUrlStr.replace(/\/$/, "");
                try {
                  const pathLower = new URL(cleanUrl).pathname.toLowerCase();
                  
                  const isTargetSection = 
                    pathLower.includes("/produzione-artistica") || 
                    pathLower.includes("/artistic-production") || 
                    pathLower.includes("/produccion-artistica");

                  if (isTargetSection && !visitedPages.has(cleanUrl) && !queue.includes(cleanUrl) && !queue.includes(cleanUrl + "/")) {
                    queue.push(cleanUrl);
                    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
                      activeHyperlinkJob.pagesDiscovered = visitedPages.size + queue.length;
                      if (!activeHyperlinkJob.scannedPages.includes(cleanUrl)) {
                        activeHyperlinkJob.scannedPages.push(cleanUrl);
                      }
                    }
                  }
                } catch (e) {}
              } else if (absoluteUrlStr) {
                // External Link
                // Exclude YouTube, Vimeo video links as per spec
                const lowUrl = absoluteUrlStr.toLowerCase();
                const isVideoPlatform = 
                  lowUrl.includes("youtube.com") || 
                  lowUrl.includes("youtu.be") || 
                  lowUrl.includes("youtube-nocookie.com") || 
                  lowUrl.includes("vimeo.com");

                // Skip common external technical utilities/widgets (like Google Fonts, iubenda, trackers, etc.)
                const ignorePatterns = [
                  "iubenda.com",
                  "fonts.googleapis",
                  "fonts.gstatic",
                  "google-analytics",
                  "googletagmanager",
                  "doubleclick",
                  "cookiebot",
                  "cookie-consent",
                  "w3.org",
                  "schema.org",
                  "gmpg.org",
                  "wordpress.org",
                  "wp.com",
                  "xmlrpc.php",
                  "pagead2"
                ];
                const shouldIgnore = ignorePatterns.some(pat => lowUrl.includes(pat));

                if (!isVideoPlatform && !shouldIgnore) {
                  // Normalize external URL (strip hashes)
                  try {
                    const parsedExt = new URL(absoluteUrlStr);
                    parsedExt.hash = "";
                    const normalizedExt = parsedExt.toString();

                    if (!externalLinksMap.has(normalizedExt)) {
                      externalLinksMap.set(normalizedExt, new Set<string>());
                    }
                    externalLinksMap.get(normalizedExt)!.add(currentUrl);

                    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
                      activeHyperlinkJob.linksDiscovered = externalLinksMap.size;
                    }
                  } catch (e) {}
                }
              }
            }
          } else {
            // Failed: log/track in failedPages
            if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
              if (!activeHyperlinkJob.failedPages) {
                activeHyperlinkJob.failedPages = [];
              }
              if (!activeHyperlinkJob.failedPages.includes(currentUrl)) {
                activeHyperlinkJob.failedPages.push(currentUrl);
              }
            }
          }
        } catch (err: any) {
          console.error(`Error processing internal page ${currentUrl}:`, err);
          if (err && err.message && err.message.includes("Perdita persistente della connessione di rete")) {
            throw err;
          }
        } finally {
          activeWorkers--;
        }

        // Delay moderately gentle (100ms) to accelerate scan under approval
        await new Promise(r => setTimeout(r, 100));
      }
    }

    // Launch internal crawl workers - optimized concurrency slightly to 3 under explicit user preference
    const CONCURRENCY = 3;
    const workers: Promise<void>[] = [];
    for (let i = 0; i < CONCURRENCY; i++) {
      workers.push(internalCrawlWorker());
    }
    await Promise.all(workers);

    // If job was canceled or failed, stop here
    if (!activeHyperlinkJob || activeHyperlinkJob.id !== jobId || activeHyperlinkJob.status !== "running") {
      return;
    }

    const successfulPagesCount = (activeHyperlinkJob.scannedPages || []).length - (activeHyperlinkJob.failedPages || []).length;
    if (successfulPagesCount === 0) {
      throw new Error("NETWORK_ERROR");
    }

    // Stage 2: Verify the health of discovered external links
    const externalLinksList = Array.from(externalLinksMap.entries()).map(([url, pagesSet]) => {
      return {
        url,
        status: null as number | null,
        checking: true,
        pagesFoundOn: Array.from(pagesSet)
      };
    });

    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      activeHyperlinkJob.links = externalLinksList;
      activeHyperlinkJob.linksDiscovered = externalLinksList.length;
    }

    const checkQueue = [...externalLinksList];
    let checkedCount = 0;

    async function checkWorker() {
      while (true) {
        if (!activeHyperlinkJob || activeHyperlinkJob.id !== jobId || activeHyperlinkJob.status !== "running") {
          break;
        }

        const linkToVerify = checkQueue.shift();
        if (!linkToVerify) {
          break;
        }

        if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
          activeHyperlinkJob.currentUrl = `Verifica: ${linkToVerify.url}`;
        }

        try {
          const checkResult = await checkHyperlinkStatus(linkToVerify.url);
          
          lastProgressTime = Date.now();
          if (checkResult.error) {
            const errMsg = checkResult.error.toLowerCase();
            const isNetError = errMsg.includes("fetch failed") || 
                               errMsg.includes("enotfound") || 
                               errMsg.includes("eai_again") || 
                               errMsg.includes("econnreset") || 
                               errMsg.includes("econnrefused") ||
                               errMsg.includes("system error");
            if (isNetError) {
              consecutiveNetworkErrors++;
              if (consecutiveNetworkErrors >= 12) {
                throw new Error("Perdita persistente della connessione di rete rilevata durante la verifica dei link.");
              }
            } else {
              consecutiveNetworkErrors = 0;
            }
          } else {
            consecutiveNetworkErrors = 0;
          }

          if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
            const foundLink = activeHyperlinkJob.links.find((l: any) => l.url === linkToVerify.url);
            if (foundLink) {
              foundLink.checking = false;
              foundLink.status = checkResult.status;
              foundLink.statusText = checkResult.statusText;
              if (checkResult.error) {
                foundLink.error = checkResult.error;
              }
            }
            
            checkedCount++;
            activeHyperlinkJob.linksChecked = checkedCount;
          }
        } catch (err) {
          console.error("Link verification crash:", err);
          throw err; // propagates up to abort scan and restore cache
        }

        await new Promise(r => setTimeout(r, 50));
      }
    }

    // Launch parallel external checkers - increased for faster scanning of third-party domains
    const CHECK_CONCURRENCY = 8;
    const checkWorkers: Promise<void>[] = [];
    for (let i = 0; i < CHECK_CONCURRENCY; i++) {
      checkWorkers.push(checkWorker());
    }
    await Promise.all(checkWorkers);

    // Finalize
    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId && activeHyperlinkJob.status === "running") {
      activeHyperlinkJob.status = "completed";
      activeHyperlinkJob.endTime = new Date().toISOString();
      activeHyperlinkJob.currentUrl = undefined;
      // Set pagesScanned as successful ones
      activeHyperlinkJob.pagesScanned = activeHyperlinkJob.scannedPages.length - (activeHyperlinkJob.failedPages || []).length;
      
      delete activeHyperlinkJob.restoredFromCache;
      saveLastCompletedHyperlinkScan(activeHyperlinkJob);
    }

    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      saveLastHyperlinkScan(activeHyperlinkJob);
    }

  } catch (err: any) {
    console.error("Hyperlinks background scan failed:", err);
    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      activeHyperlinkJob = {
        status: "failed",
        error: err.message || "Errore sconosciuto durante la scansione.",
        links: [],
        scannedPages: [],
        pagesDiscovered: 0,
        linksDiscovered: 0,
        linksChecked: 0,
        pagesScanned: 0,
        failedPages: [],
        restoredFromCache: false,
        endTime: new Date().toISOString(),
        startTime: activeHyperlinkJob.startTime || new Date().toISOString()
      };
      saveLastHyperlinkScan(activeHyperlinkJob);
    }
  } finally {
    if (watchdogInterval) {
      clearInterval(watchdogInterval);
    }
  }
}

async function runBackgroundHyperlinksRetry(jobId: string, failedUrlsToRetry: string[], baseDomain: string) {
  let watchdogInterval: NodeJS.Timeout | null = null;
  try {
    const parsedBase = new URL(baseDomain);
    const origin = parsedBase.origin;
    const hostname = parsedBase.hostname;

    let lastProgressTime = Date.now();
    let consecutiveNetworkErrors = 0;

    watchdogInterval = setInterval(() => {
      if (!activeHyperlinkJob || activeHyperlinkJob.id !== jobId || activeHyperlinkJob.status !== "running") {
        if (watchdogInterval) clearInterval(watchdogInterval);
        return;
      }
      const inactivityMs = Date.now() - lastProgressTime;
      if (inactivityMs > 45000) {
        console.warn(`Watchdog: 45s inactivity reached for retry job ${jobId}. Aborting crawl and restoring last completed scan.`);
        if (watchdogInterval) clearInterval(watchdogInterval);

        activeHyperlinkJob = {
          status: "failed",
          error: "NETWORK_ERROR",
          links: [],
          scannedPages: [],
          pagesDiscovered: 0,
          linksDiscovered: 0,
          linksChecked: 0,
          pagesScanned: 0,
          failedPages: [],
          restoredFromCache: false,
          endTime: new Date().toISOString(),
          startTime: (activeHyperlinkJob && activeHyperlinkJob.startTime) || new Date().toISOString()
        };
        saveLastHyperlinkScan(activeHyperlinkJob);
      }
    }, 10000);

    const queue = [...failedUrlsToRetry];
    const visitedPages = new Set<string>();

    // Map starting from existing external links
    const externalLinksMap = new Map<string, Set<string>>();
    if (activeHyperlinkJob && activeHyperlinkJob.links) {
      activeHyperlinkJob.links.forEach(l => {
        externalLinksMap.set(l.url, new Set(l.pagesFoundOn));
      });
    }

    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      activeHyperlinkJob.currentUrl = "Inizializzazione forza ricarica...";
      activeHyperlinkJob.status = "running";
      activeHyperlinkJob.linksChecked = 0;
      activeHyperlinkJob.visitedPages = [];
    }

    let activeWorkers = 0;

    async function retryWorker() {
      while (true) {
        if (!activeHyperlinkJob || activeHyperlinkJob.id !== jobId || activeHyperlinkJob.status !== "running") {
          break;
        }

        let currentUrl = queue.shift();
        if (!currentUrl) {
          break;
        }

        let normalizedCurrent = currentUrl.replace(/\/$/, "");
        if (visitedPages.has(normalizedCurrent)) {
          continue;
        }

        visitedPages.add(normalizedCurrent);
        activeWorkers++;
        if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
          activeHyperlinkJob.visitedPages = Array.from(visitedPages);
        }

        try {
          let html: string | null = null;
          let attempt = 0;
          const maxAttempts = 2;

          while (attempt < maxAttempts) {
            attempt++;
            try {
              if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
                activeHyperlinkJob.currentUrl = attempt > 1 
                  ? `Forza ricarica (Riprovo ${attempt}/${maxAttempts}): ${currentUrl}`
                  : `Forza ricarica: ${currentUrl}`;
              }

              const timeoutValue = attempt === 1 ? 35000 : 60000;
              const response = await fetchSafe(currentUrl, timeoutValue, 3);


              lastProgressTime = Date.now();
              consecutiveNetworkErrors = 0;

              if (response.ok) {
                html = await response.text();
                break;
              }
            } catch (err: any) {
              console.error(`Retry attempt ${attempt} for page ${currentUrl} failed:`, err.message || err);
              
              const errMsg = (err.message || "").toLowerCase();
              const isNetError = errMsg.includes("fetch failed") || 
                                 errMsg.includes("enotfound") || 
                                 errMsg.includes("eai_again") || 
                                 errMsg.includes("econnreset") || 
                                 errMsg.includes("econnrefused") || 
                                 errMsg.includes("network error") ||
                                 errMsg.includes("system error");
              
              if (isNetError) {
                consecutiveNetworkErrors++;
                if (consecutiveNetworkErrors >= 8) {
                  throw new Error("Perdita persistente della connessione di rete rilevata durante la ricarica delle pagine.");
                }
              }

              if (attempt < maxAttempts) {
                await new Promise(r => setTimeout(r, 1000));
              }
            }
          }

          if (html) {
            // Success: remove from failedPages
            if (activeHyperlinkJob && activeHyperlinkJob.id === jobId && activeHyperlinkJob.failedPages) {
              activeHyperlinkJob.failedPages = activeHyperlinkJob.failedPages.filter((p: string) => p !== currentUrl);
            }

            // Extract links
            const aTagRegex = /<a\s+[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
            let match;
            while ((match = aTagRegex.exec(html)) !== null) {
              const rawHref = match[1] || match[2] || "";
              const href = cleanAndDecodeHref(rawHref);

              if (
                href.startsWith("mailto:") ||
                href.startsWith("tel:") ||
                href.startsWith("javascript:") ||
                href.startsWith("#") ||
                href.startsWith("whatsapp:")
              ) {
                continue;
              }

              let absoluteUrlStr = "";
              let isInternal = false;

              try {
                const resolved = new URL(href, currentUrl);
                absoluteUrlStr = resolved.toString();
                if (resolved.hostname === hostname || resolved.hostname.endsWith(`.${hostname}`)) {
                  isInternal = true;
                }
              } catch (err) {
                if (href.startsWith("/") && !href.startsWith("//")) {
                  absoluteUrlStr = new URL(href, origin).toString();
                  isInternal = true;
                }
              }

              if (absoluteUrlStr && !isInternal) {
                const isVideoPlatform = absoluteUrlStr.includes("youtube.com") || absoluteUrlStr.includes("youtu.be") || absoluteUrlStr.includes("vimeo.com");
                const shouldIgnore = absoluteUrlStr.includes("luisbacalov.com") || absoluteUrlStr.includes("wordpress") || absoluteUrlStr.includes("wp-content") || absoluteUrlStr.includes("wp-admin");

                if (!isVideoPlatform && !shouldIgnore) {
                  try {
                    const parsedExt = new URL(absoluteUrlStr);
                    parsedExt.hash = "";
                    const normalizedExt = parsedExt.toString();

                    if (!externalLinksMap.has(normalizedExt)) {
                      externalLinksMap.set(normalizedExt, new Set<string>());
                    }
                    externalLinksMap.get(normalizedExt)!.add(currentUrl);
                  } catch (e) {}
                }
              }
            }
          } else {
            // Still failed: make sure it is in failedPages
            if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
              if (!activeHyperlinkJob.failedPages) {
                activeHyperlinkJob.failedPages = [];
              }
              if (!activeHyperlinkJob.failedPages.includes(currentUrl)) {
                activeHyperlinkJob.failedPages.push(currentUrl);
              }
            }
          }
        } catch (err: any) {
          console.error(`Error processing retry for page ${currentUrl}:`, err);
          if (err && err.message && err.message.includes("Perdita persistente della connessione di rete")) {
            throw err;
          }
        } finally {
          activeWorkers--;
        }
        await new Promise(r => setTimeout(r, 100));
      }
    }

    const CONCURRENCY = 3;
    const workers: Promise<void>[] = [];
    for (let i = 0; i < CONCURRENCY; i++) {
      workers.push(retryWorker());
    }
    await Promise.all(workers);

    if (!activeHyperlinkJob || activeHyperlinkJob.id !== jobId || activeHyperlinkJob.status !== "running") {
      return;
    }

    const successfulPagesCount = (activeHyperlinkJob.scannedPages || []).length - (activeHyperlinkJob.failedPages || []).length;
    if (successfulPagesCount === 0) {
      throw new Error("NETWORK_ERROR");
    }

    // Stage 2: Create external link list and verify newly found or existing check statuses
    const updatedLinksList = Array.from(externalLinksMap.entries()).map(([url, pagesSet]) => {
      // If it already existed and had a status check, preserve it
      const existing = activeHyperlinkJob?.links?.find(l => l.url === url);
      return {
        url,
        status: existing ? existing.status : null,
        statusText: existing ? existing.statusText : undefined,
        error: existing ? existing.error : undefined,
        checking: existing ? existing.checking : true,
        pagesFoundOn: Array.from(pagesSet)
      };
    });

    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      activeHyperlinkJob.links = updatedLinksList;
      activeHyperlinkJob.linksDiscovered = updatedLinksList.length;
    }

    const checkQueue = updatedLinksList.filter(l => l.status === null);
    let checkedCount = updatedLinksList.length - checkQueue.length;

    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      activeHyperlinkJob.linksChecked = checkedCount;
    }

    async function checkWorker() {
      while (true) {
        if (!activeHyperlinkJob || activeHyperlinkJob.id !== jobId || activeHyperlinkJob.status !== "running") {
          break;
        }

        const linkToVerify = checkQueue.shift();
        if (!linkToVerify) {
          break;
        }

        if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
          activeHyperlinkJob.currentUrl = `Verifica: ${linkToVerify.url}`;
        }

        try {
          const checkResult = await checkHyperlinkStatus(linkToVerify.url);
          
          lastProgressTime = Date.now();
          if (checkResult.error) {
            const errMsg = checkResult.error.toLowerCase();
            const isNetError = errMsg.includes("fetch failed") || 
                               errMsg.includes("enotfound") || 
                               errMsg.includes("eai_again") || 
                               errMsg.includes("econnreset") || 
                               errMsg.includes("econnrefused") ||
                               errMsg.includes("system error");
            if (isNetError) {
              consecutiveNetworkErrors++;
              if (consecutiveNetworkErrors >= 12) {
                throw new Error("Perdita persistente della connessione di rete rilevata durante la verifica dei link.");
              }
            } else {
              consecutiveNetworkErrors = 0;
            }
          } else {
            consecutiveNetworkErrors = 0;
          }

          if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
            const foundLink = activeHyperlinkJob.links.find((l: any) => l.url === linkToVerify.url);
            if (foundLink) {
              foundLink.checking = false;
              foundLink.status = checkResult.status;
              foundLink.statusText = checkResult.statusText;
              if (checkResult.error) {
                foundLink.error = checkResult.error;
              }
            }
            checkedCount++;
            activeHyperlinkJob.linksChecked = Math.min(checkedCount, activeHyperlinkJob.links.length);
          }
        } catch (err) {
          console.error("Link verification retry crash:", err);
          throw err; // propagates to trigger catch and restore cache
        }
        await new Promise(r => setTimeout(r, 50));
      }
    }

    const CHECK_CONCURRENCY = 8;
    const checkWorkers: Promise<void>[] = [];
    for (let i = 0; i < CHECK_CONCURRENCY; i++) {
      checkWorkers.push(checkWorker());
    }
    await Promise.all(checkWorkers);

    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId && activeHyperlinkJob.status === "running") {
      activeHyperlinkJob.status = "completed";
      activeHyperlinkJob.endTime = new Date().toISOString();
      activeHyperlinkJob.currentUrl = undefined;
      activeHyperlinkJob.pagesScanned = activeHyperlinkJob.scannedPages.length - (activeHyperlinkJob.failedPages || []).length;
      
      delete activeHyperlinkJob.restoredFromCache;
      saveLastCompletedHyperlinkScan(activeHyperlinkJob);
    }

    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      saveLastHyperlinkScan(activeHyperlinkJob);
    }
  } catch (err: any) {
    console.error("Hyperlink retry failure:", err);
    if (activeHyperlinkJob && activeHyperlinkJob.id === jobId) {
      activeHyperlinkJob = {
        status: "failed",
        error: err.message || "Errore durante la ricarica.",
        links: [],
        scannedPages: [],
        pagesDiscovered: 0,
        linksDiscovered: 0,
        linksChecked: 0,
        pagesScanned: 0,
        failedPages: [],
        restoredFromCache: false,
        endTime: new Date().toISOString(),
        startTime: activeHyperlinkJob.startTime || new Date().toISOString()
      };
      saveLastHyperlinkScan(activeHyperlinkJob);
    }
  } finally {
    if (watchdogInterval) {
      clearInterval(watchdogInterval);
    }
  }
}

// API Endpoints
app.get("/api/hyperlinks/status", async (req, res) => {
  try {
    if (activeHyperlinkJob && activeHyperlinkJob.status === "running") {
      // To keep Cloud Run's CPU fully allocated during an active background crawl campaign
      // under "CPU allocated only during requests", we hold the request active for 8 seconds.
      // Overlapping client polls (1.5s interval) guarantee there is always an active HTTP request in progress.
      await new Promise(resolve => setTimeout(resolve, 8000));
    }
    res.json(activeHyperlinkJob || { status: "idle", links: [], scannedPages: [] });
  } catch (err: any) {
    console.error("Error in GET /api/hyperlinks/status:", err);
    res.status(500).json({ error: err.message || "Failed to get hyperlinks status." });
  }
});

app.post("/api/hyperlinks/start", (req, res) => {
  try {
    const { url = "https://luisbacalov.com" } = req.body;

    if (activeHyperlinkJob && activeHyperlinkJob.status === "completed" && !activeHyperlinkJob.restoredFromCache) {
      saveLastCompletedHyperlinkScan(activeHyperlinkJob);
    }

    const jobId = Math.random().toString(36).substring(2, 10);
    activeHyperlinkJob = {
      id: jobId,
      status: "running",
      pagesScanned: 0,
      pagesDiscovered: 0,
      linksChecked: 0,
      linksDiscovered: 0,
      links: [],
      scannedPages: [],
      startTime: new Date().toISOString()
    };

    runBackgroundHyperlinksCrawl(jobId, url).catch((err) => {
      console.error("Hyperlinks crawl background error:", err);
    });

    res.json(activeHyperlinkJob);
  } catch (err: any) {
    console.error("Error in POST /api/hyperlinks/start:", err);
    res.status(500).json({ error: err.message || "Failed to start hyperlinks scan." });
  }
});

app.post("/api/hyperlinks/stop", (req, res) => {
  try {
    if (activeHyperlinkJob && activeHyperlinkJob.status === "running") {
      activeHyperlinkJob = {
        status: "failed",
        error: "USER_STOPPED",
        links: [],
        scannedPages: [],
        pagesDiscovered: 0,
        linksDiscovered: 0,
        linksChecked: 0,
        pagesScanned: 0,
        failedPages: [],
        restoredFromCache: false,
        endTime: new Date().toISOString(),
        startTime: activeHyperlinkJob.startTime || new Date().toISOString()
      };
      saveLastHyperlinkScan(activeHyperlinkJob);
    }
    res.json(activeHyperlinkJob || { status: "idle" });
  } catch (err: any) {
    console.error("Error in POST /api/hyperlinks/stop:", err);
    res.status(500).json({ error: err.message || "Failed to stop hyperlinks scan." });
  }
});

app.post("/api/hyperlinks/clear", (req, res) => {
  try {
    activeHyperlinkJob = null;
    saveLastHyperlinkScan(null);
    saveLastCompletedHyperlinkScan(null);
    res.json({ status: "idle", links: [], scannedPages: [] });
  } catch (err: any) {
    console.error("Error in POST /api/hyperlinks/clear:", err);
    res.status(500).json({ error: err.message || "Failed to clear hyperlinks scan history." });
  }
});

app.post("/api/hyperlinks/retry", (req, res) => {
  try {
    if (!activeHyperlinkJob || !activeHyperlinkJob.failedPages || activeHyperlinkJob.failedPages.length === 0) {
      return res.status(400).json({ error: "Nessuna pagina fallita da riprovare o nessun job attivo." });
    }

    if (activeHyperlinkJob.status === "running") {
      return res.status(400).json({ error: "Una scansione è già in corso." });
    }

    const jobId = activeHyperlinkJob.id;
    activeHyperlinkJob.status = "running";
    activeHyperlinkJob.error = undefined;

    const failedUrlsToRetry = [...activeHyperlinkJob.failedPages];

    runBackgroundHyperlinksRetry(jobId, failedUrlsToRetry, "https://luisbacalov.com").catch((err) => {
      console.error("Hyperlinks retry background error:", err);
    });

    res.json(activeHyperlinkJob);
  } catch (err: any) {
    console.error("Error in POST /api/hyperlinks/retry:", err);
    res.status(500).json({ error: err.message || "Failed to retry hyperlinks scan." });
  }
});

app.get("/api/hyperlinks/verified-online", (req, res) => {
  try {
    const list = loadVerifiedHyperlinks();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: "Failed to load verified links." });
  }
});

app.post("/api/hyperlinks/verified-online", (req, res) => {
  try {
    const { verifiedUrls } = req.body;
    if (Array.isArray(verifiedUrls)) {
      saveVerifiedHyperlinks(verifiedUrls);
      res.json({ success: true, count: verifiedUrls.length });
    } else {
      res.status(400).json({ error: "verifiedUrls must be an array of strings." });
    }
  } catch (err) {
    res.status(500).json({ error: "Failed to save verified links." });
  }
});

app.get("/api/crawl/status", async (req, res) => {
  if (activeJob && activeJob.status === "running") {
    // To keep Cloud Run's CPU fully allocated during an active background crawl campaign
    // under "CPU allocated only during requests", we hold the request active for 8 seconds.
    // Overlapping client polls (1.5s interval) guarantee there is always an active HTTP request in progress.
    await new Promise(resolve => setTimeout(resolve, 8000));
  }
  res.json(activeJob || { status: "idle", videos: [], scannedPages: [] });
});

app.post("/api/crawl/start", (req, res) => {
  const { url = "https://luisbacalov.com", pageLimit = 1800 } = req.body;
  const targetPageLimit = Math.min(Math.max(1, Number(pageLimit)), 2000);

  // Clear YouTube cached visibility map to guarantee real-time validation on new scan campaigns
  youtubeCache.clear();

  // If a crawl is currently active, stop it or reject
  if (activeJob && activeJob.status === "running") {
    activeJob.status = "idle";
  }

  const jobId = Math.random().toString(36).substring(2, 10);
  activeJob = {
    id: jobId,
    status: "running",
    targetUrl: url,
    depthLimit: 3,
    pageLimit: targetPageLimit,
    pagesDiscovered: 0,
    pagesScanned: 0,
    videos: [],
    scannedPages: [],
    startTime: new Date().toISOString()
  };

  // Run in background non-blocking
  runBackgroundCrawl(jobId, url, targetPageLimit).catch((err) => {
    console.error("Crawl error background:", err);
  });

  res.json(activeJob);
});

app.post("/api/crawl/stop", (req, res) => {
  if (activeJob && activeJob.status === "running") {
    activeJob.status = "idle";
    activeJob.endTime = new Date().toISOString();
    activeJob.userStopped = true;
  }
  res.json(activeJob || { status: "idle" });
});

app.post("/api/crawl/clear", (req, res) => {
  activeJob = null;
  res.json({ status: "idle", videos: [], scannedPages: [] });
});

// Retry scanning failed pages in active session
app.post("/api/crawl/retry", (req, res) => {
  const { job: clientJob } = req.body || {};

  // If server has no activeJob, but the client sent one, restore it
  if (!activeJob && clientJob) {
    activeJob = {
      ...clientJob,
      status: clientJob.status === "running" ? "idle" : clientJob.status
    };
  } else if (activeJob && clientJob && activeJob.status !== "running") {
    // If we have an activeJob but the client sent a different one, synchronize
    activeJob = {
      ...clientJob,
      status: clientJob.status === "running" ? "idle" : clientJob.status
    };
  }

  if (!activeJob) {
    return res.status(400).json({ error: "No active scan session exists to retry." });
  }

  if (activeJob.status === "running") {
    return res.status(400).json({ error: "A scan is already active and running." });
  }

  const failedPagesCount = activeJob.scannedPages ? activeJob.scannedPages.filter(p => p.status === "failed").length : 0;
  if (failedPagesCount === 0) {
    return res.status(400).json({ error: "No failed pages found in this session." });
  }

  activeJob.status = "running";
  activeJob.endTime = undefined;
  activeJob.error = undefined;

  const jobId = activeJob.id;

  runRetryFailedCrawl(jobId).catch((err) => {
    console.error("Retry failed crawl background error:", err);
  });

  res.json(activeJob);
});

// Snapshots & Persistence Location Logic: strictly self-contained in local portable data directory adjacent to application root
const USER_DATA_PATH = process.env.USER_DATA_PATH 
  ? process.env.USER_DATA_PATH 
  : path.join(process.cwd(), "data");

if (!fs.existsSync(USER_DATA_PATH)) {
  try {
    fs.mkdirSync(USER_DATA_PATH, { recursive: true });
  } catch (e) {
    console.error("Failed to create portable USER_DATA_PATH directory:", e);
  }
}

const SNAPSHOTS_LOCATION_FILE = path.join(USER_DATA_PATH, "snapshots-custom-location.txt");

function getCustomSnapshotsDir(): string {
  try {
    if (fs.existsSync(SNAPSHOTS_LOCATION_FILE)) {
      const customPath = fs.readFileSync(SNAPSHOTS_LOCATION_FILE, "utf-8").trim();
      if (customPath && fs.existsSync(customPath)) {
        return customPath;
      }
    }
  } catch (e) {
    console.error("Failed to read snapshots-custom-location file:", e);
  }
  return USER_DATA_PATH;
}

function getSnapshotsFilePath(): string {
  return path.join(getCustomSnapshotsDir(), "snapshots-history.json");
}

function getDeletedSnapshotsFilePath(): string {
  return path.join(getCustomSnapshotsDir(), "deleted-snapshots.json");
}

function getTrashSnapshotsFilePath(): string {
  return path.join(getCustomSnapshotsDir(), "trash-snapshots-history.json");
}

function readTrashSnapshots(): any[] {
  try {
    const file = getTrashSnapshotsFilePath();
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, "utf-8");
      const list = JSON.parse(content);
      if (Array.isArray(list)) {
        return list;
      }
    }
  } catch (e) {
    console.error("Failed to read trash-snapshots-history.json", e);
  }
  return [];
}

function writeTrashSnapshots(snapshots: any[]) {
  try {
    const file = getTrashSnapshotsFilePath();
    fs.writeFileSync(file, JSON.stringify(snapshots, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to write trash-snapshots-history.json", e);
  }
}

function readSnapshots(): any[] {
  try {
    const file = getSnapshotsFilePath();
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, "utf-8");
      const list = JSON.parse(content);
      if (Array.isArray(list)) {
        list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      }
      return list;
    }
  } catch (e) {
    console.error("Failed to read snapshots-history.json", e);
  }
  return [];
}

function writeSnapshots(snapshots: any[]) {
  try {
    const file = getSnapshotsFilePath();
    fs.writeFileSync(file, JSON.stringify(snapshots, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to write snapshots-history.json", e);
  }
}

const HYPERLINKS_SCAN_FILE_NAME = "hyperlinks-last-scan.json";

function getHyperlinksFilePath(): string {
  try {
    return path.join(getCustomSnapshotsDir(), HYPERLINKS_SCAN_FILE_NAME);
  } catch (e) {
    return path.join(USER_DATA_PATH, HYPERLINKS_SCAN_FILE_NAME);
  }
}

function saveLastHyperlinkScan(jobData: any) {
  try {
    const file = getHyperlinksFilePath();
    if (jobData === null) {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    } else {
      fs.writeFileSync(file, JSON.stringify(jobData, null, 2), "utf-8");
    }
  } catch (e) {
    console.error("Failed to write hyperlinks-last-scan.json", e);
  }
}

function loadLastHyperlinkScan(): any | null {
  try {
    const file = getHyperlinksFilePath();
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, "utf-8");
      return JSON.parse(content);
    }
  } catch (e) {
    console.error("Failed to read hyperlinks-last-scan.json", e);
  }
  return null;
}

const HYPERLINKS_COMPLETED_SCAN_FILE_NAME = "hyperlinks-last-completed-scan.json";

function getCompletedHyperlinksFilePath(): string {
  try {
    return path.join(getCustomSnapshotsDir(), HYPERLINKS_COMPLETED_SCAN_FILE_NAME);
  } catch (e) {
    return path.join(USER_DATA_PATH, HYPERLINKS_COMPLETED_SCAN_FILE_NAME);
  }
}

function saveLastCompletedHyperlinkScan(jobData: any) {
  // Completely deactivated for Hyperlinks to avoid caching old runs and confusing state
  try {
    const file = getCompletedHyperlinksFilePath();
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  } catch (e) {
    // Ignore
  }
}

function loadLastCompletedHyperlinkScan(): any | null {
  // Always return null to prevent restoring any cached scan for Hyperlinks
  return null;
}

const HYPERLINKS_VERIFIED_ONLINE_FILE_NAME = "hyperlinks-verified-online.json";

function getVerifiedHyperlinksFilePath(): string {
  try {
    return path.join(getCustomSnapshotsDir(), HYPERLINKS_VERIFIED_ONLINE_FILE_NAME);
  } catch (e) {
    return path.join(USER_DATA_PATH, HYPERLINKS_VERIFIED_ONLINE_FILE_NAME);
  }
}

function saveVerifiedHyperlinks(urls: string[]) {
  try {
    const file = getVerifiedHyperlinksFilePath();
    fs.writeFileSync(file, JSON.stringify(urls, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to write hamburgers-verified-online.json", e);
  }
}

function loadVerifiedHyperlinks(): string[] {
  try {
    const file = getVerifiedHyperlinksFilePath();
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, "utf-8");
      const list = JSON.parse(content);
      if (Array.isArray(list)) {
        return list;
      }
    }
  } catch (e) {
    console.error("Failed to read hyperlinks-verified-online.json", e);
  }
  return [];
}

const OAUTH_SESSION_FILE = path.join(USER_DATA_PATH, "oauth-session.json");

function readOAuthSession(): { user: any; token: string } | null {
  try {
    if (fs.existsSync(OAUTH_SESSION_FILE)) {
      const content = fs.readFileSync(OAUTH_SESSION_FILE, "utf-8");
      return JSON.parse(content);
    }
  } catch (e) {
    console.error("Failed to read oauth-session.json", e);
  }
  return null;
}

function writeOAuthSession(session: { user: any; token: string } | null) {
  try {
    if (session) {
      fs.writeFileSync(OAUTH_SESSION_FILE, JSON.stringify(session, null, 2), "utf-8");
    } else if (fs.existsSync(OAUTH_SESSION_FILE)) {
      fs.unlinkSync(OAUTH_SESSION_FILE);
    }
  } catch (e) {
    console.error("Failed to write/delete oauth-session.json", e);
  }
}

function readDeletedSnapshots(): string[] {
  try {
    const file = getDeletedSnapshotsFilePath();
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, "utf-8");
      const list = JSON.parse(content);
      if (Array.isArray(list)) {
        return list;
      }
    }
  } catch (e) {
    console.error("Failed to read deleted-snapshots.json", e);
  }
  return [];
}

function writeDeletedSnapshots(list: string[]) {
  try {
    const file = getDeletedSnapshotsFilePath();
    fs.writeFileSync(file, JSON.stringify(list, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to write deleted-snapshots.json", e);
  }
}

const WHITELIST_FILE = path.join(USER_DATA_PATH, "whitelist-emails.json");

function readWhitelist(): string[] {
  try {
    if (fs.existsSync(WHITELIST_FILE)) {
      const content = fs.readFileSync(WHITELIST_FILE, "utf-8");
      const list = JSON.parse(content);
      if (Array.isArray(list)) {
        return list;
      }
    }
  } catch (e) {
    console.error("Failed to read whitelist-emails.json", e);
  }
  // Default fallback to keep Giovanni always whitelisted safely
  return ["giovanni.bacalov@gmail.com"];
}

function writeWhitelist(list: string[]) {
  try {
    fs.writeFileSync(WHITELIST_FILE, JSON.stringify(list, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to write whitelist-emails.json", e);
  }
}

app.get("/api/download-windows/info", (req, res) => {
  const filePath = path.join(process.cwd(), "Luis_Bacalov_Tracker_Windows_Portable.zip");
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Il pacchetto portatile Windows (.zip) non è ancora stato generato sul server." });
  }
  const stats = fs.statSync(filePath);
  const totalSize = stats.size;
  const CHUNK_SIZE = 12 * 1024 * 1024; // 12 MB
  const totalChunks = Math.ceil(totalSize / CHUNK_SIZE);
  
  res.json({
    totalSize,
    chunkSize: CHUNK_SIZE,
    totalChunks,
    filename: "Luis_Bacalov_Tracker_Windows_Portable.zip"
  });
});

app.get("/api/download-windows/part/:index", (req, res) => {
  const filePath = path.join(process.cwd(), "Luis_Bacalov_Tracker_Windows_Portable.zip");
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File non trovato" });
  }
  const stats = fs.statSync(filePath);
  const totalSize = stats.size;
  const CHUNK_SIZE = 12 * 1024 * 1024; // 12 MB
  const totalChunks = Math.ceil(totalSize / CHUNK_SIZE);
  
  const index = parseInt(req.params.index, 10);
  if (isNaN(index) || index < 0 || index >= totalChunks) {
    return res.status(400).json({ error: "Indice segmento non valido" });
  }
  
  const start = index * CHUNK_SIZE;
  const end = Math.min((index + 1) * CHUNK_SIZE, totalSize) - 1;
  const count = end - start + 1;
  
  res.writeHead(200, {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="Luis_Bacalov_Tracker_Windows_Portable.part${index}"`,
    "Content-Length": count,
    "Cache-Control": "no-cache",
  });
  
  const stream = fs.createReadStream(filePath, { start, end });
  stream.on("error", (streamErr) => {
    console.error(`Errore durante lo streaming della parte ${index}:`, streamErr);
    if (!res.headersSent) {
      res.status(500).json({ error: "Errore durante lo streaming" });
    }
  });
  
  stream.pipe(res);
});

app.get("/api/download-windows/combiner-script", (req, res) => {
  const filePath = path.join(process.cwd(), "Luis_Bacalov_Tracker_Windows_Portable.zip");
  if (!fs.existsSync(filePath)) {
    return res.status(404).send("File non trovato per generare lo script.");
  }
  const stats = fs.statSync(filePath);
  const CHUNK_SIZE = 12 * 1024 * 1024;
  const totalChunks = Math.ceil(stats.size / CHUNK_SIZE);

  let partsList = [];
  for (let i = 0; i < totalChunks; i++) {
    partsList.push(`"Luis_Bacalov_Tracker_Windows_Portable.part${i}"`);
  }
  const copyCommand = `copy /b ${partsList.join(" + ")} "Luis_Bacalov_Tracker_Windows_Portable.zip"`;

  const batContent = `@echo off
chcp 65001 > nul
echo.
echo ====================================================
echo   Luis Bacalov Tracker - Reassemblatore Pacchetto
echo ====================================================
echo.
echo Sto unendo i segmenti scaricati per ricostruire lo ZIP originario...
echo Attendere prego...
echo.

${copyCommand}

if %ERRORLEVEL% EQU 0 (
    echo.
    echo [OK] Unione completata con successo!
    echo   File originario creato: Luis_Bacalov_Tracker_Windows_Portable.zip
    echo.
    echo Ora puoi estrarre 'Luis_Bacalov_Tracker_Windows_Portable.zip' normalmente
    echo con il tasto destro per estrarre l'eseguibile Luis Bacalov Tracker.exe.
) else (
    echo.
    echo [ERRORE] Errore durante la ricomposizione del file.
    echo Assicurati che tutti i ${totalChunks} segmenti (da .part0 a .part${totalChunks - 1}) siano presenti nella stessa cartella.
)
echo.
pause
`;

  res.writeHead(200, {
    "Content-Type": "application/x-bat",
    "Content-Disposition": 'attachment; filename="Unisci_App_Windows.bat"',
    "Content-Length": Buffer.byteLength(batContent, "utf-8")
  });
  res.end(batContent);
});

app.get("/api/download-windows", (req, res) => {
  const filePath = path.join(process.cwd(), "Luis_Bacalov_Tracker_Windows_Portable.zip");
  if (fs.existsSync(filePath)) {
    res.download(filePath, "Luis_Bacalov_Tracker_Windows_Portable.zip");
  } else {
    res.status(404).json({
      error: "Il pacchetto portatile Windows (.zip) non è ancora stato generato sul server."
    });
  }
});

app.get("/api/whitelist", (req, res) => {
  res.json({ whitelist: readWhitelist() });
});

app.post("/api/whitelist", (req, res) => {
  const { whitelist } = req.body;
  if (!Array.isArray(whitelist)) {
    return res.status(400).json({ error: "Invalid whitelist format" });
  }
  // Sanitize down to lowercased trimmed strings without duplicates
  const cleaned = Array.from(new Set(
    whitelist
      .map(e => String(e).trim().toLowerCase())
      .filter(e => e.length > 0 && e.includes("@"))
  ));
  // Guarantee Giovanni is always there as a safety anchor
  if (!cleaned.includes("giovanni.bacalov@gmail.com")) {
    cleaned.unshift("giovanni.bacalov@gmail.com");
  }
  writeWhitelist(cleaned);
  res.json({ success: true, whitelist: cleaned });
});

// Endpoint per scaricare l'intero codice sorgente aggiornato come archivio ZIP (escludendo file pesanti o superflui)
app.get("/api/download-project-source", async (req, res) => {
  try {
    const archiver = (await import("archiver")).default;
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", "attachment; filename=Luis_Bacalov_Tracker_Source.zip");

    const archive = archiver("zip", { zlib: { level: 9 } });
    
    archive.on("error", (err) => {
      console.error("Errore di compressione archive:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: err.message });
      }
    });

    archive.pipe(res);

    // Comprime tutto escludendo le dipendenze pesanti e i file generati
    archive.glob("**/*", {
      cwd: process.cwd(),
      ignore: [
        "node_modules/**",
        "dist/**",
        "packaged-app/**",
        "out/**",
        ".git/**",
        "*.zip",
        "**/.DS_Store",
        "Luis_Bacalov_Tracker_Windows_Portable.zip"
      ],
      dot: true
    });

    await archive.finalize();
  } catch (err: any) {
    console.error("Impossibile generare l'archivio ZIP dei sorgenti:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

// Global variable to provision cached sessions for the local system-browser auth fallback
let pendingOAuthSession: { user: any; token: string } | null = null;

// Endpoint to retrieve persistent active session (offline/backup recovery)
app.get("/api/auth/session", (req, res) => {
  const session = readOAuthSession();
  if (session) {
    return res.json({ authenticated: true, user: session.user, token: session.token });
  }
  return res.json({ authenticated: false });
});

// Endpoint called by Electron applet to poll login session
app.get("/api/auth/status", (req, res) => {
  if (pendingOAuthSession) {
    const session = pendingOAuthSession;
    // Clear once accessed for security and one-time delivery
    pendingOAuthSession = null;
    return res.json({ authenticated: true, user: session.user, token: session.token });
  }
  // Try fallback read from disk
  const disk = readOAuthSession();
  if (disk) {
    return res.json({ authenticated: true, user: disk.user, token: disk.token });
  }
  return res.json({ authenticated: false });
});

// Endpoint called by browser authorization page to commit successful login tokens
app.post("/api/auth/save", (req, res) => {
  const { user, token } = req.body;
  if (!user || !token) {
    return res.status(400).json({ error: "Missing validated user or accessToken" });
  }
  pendingOAuthSession = { user, token };
  writeOAuthSession({ user, token });
  return res.json({ success: true });
});

// Endpoint to cancel pending authentication sequences
app.post("/api/auth/cancel", (req, res) => {
  pendingOAuthSession = null;
  // Non cancelliamo l'oauth-session.json preesistente all'annullamento di un nuovo tentativo per sicurezza
  res.json({ success: true });
});

// Endpoint to explicit sign out of google
app.post("/api/auth/signout", (req, res) => {
  pendingOAuthSession = null;
  // Ora cancelliamo l'oauth-session.json su disco all'evento esplicito di logout (disconnessione)
  // per consentire un ripristino o cambio account pulito senza persistenza di vecchi token scaduti o non validi.
  writeOAuthSession(null);
  res.json({ success: true });
});

// End-user landing page served for standard browsers to perform secure OAuth
app.get("/api/auth/browser-login", (req, res) => {
  let configStr = "{}";
  let loadedPath = "";
  try {
    const pathsToTry = [
      path.join(process.cwd(), "firebase-applet-config.json"),
      path.join(_dirname, "firebase-applet-config.json"),
      path.join(_dirname, "../firebase-applet-config.json"),
      "firebase-applet-config.json"
    ];
    for (const p of pathsToTry) {
      if (fs.existsSync(p)) {
        configStr = fs.readFileSync(p, "utf-8");
        loadedPath = p;
        break;
      }
    }
    console.log(`[Firebase Config] Loaded from: ${loadedPath || "NOT FOUND!"}`);
  } catch (err) {
    console.error("Error reading firebase configurations during routing:", err);
  }

  let keysFound = "none";
  try {
    keysFound = Object.keys(JSON.parse(configStr)).join(", ");
  } catch (e) {}

  res.send(`
<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8">
  <!-- DEBUG CONFIG PATH: ${loadedPath || 'NONE'} -->
  <!-- CONFIG CONTENT KEYS: ${keysFound} -->
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Accedi a Luis Bacalov Tracker</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background-color: #fcfaf7;
      color: #2c2420;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
      margin: 0;
      padding: 20px;
    }
    .card {
      background: white;
      border: 1px solid #efeae4;
      border-radius: 16px;
      box-shadow: 0 10px 30px rgba(44, 36, 32, 0.05);
      max-width: 460px;
      width: 100%;
      padding: 40px;
      text-align: center;
      box-sizing: border-box;
    }
    .logo {
      font-size: 24px;
      font-weight: 700;
      margin-bottom: 24px;
      color: #92400e;
      letter-spacing: -0.025em;
    }
    h1 {
      font-size: 20px;
      font-weight: 600;
      margin: 0 0 12px 0;
    }
    p {
      font-size: 14px;
      line-height: 1.5;
      color: #6b5a50;
      margin: 0 0 32px 0;
    }
    .btn {
      background-color: #78350f;
      color: white;
      border: none;
      border-radius: 8px;
      padding: 12px 24px;
      font-size: 15px;
      font-weight: 500;
      cursor: pointer;
      width: 100%;
      transition: background-color 0.2s, transform 0.1s;
      box-sizing: border-box;
    }
    .btn:hover {
      background-color: #92400e;
    }
    .btn:active {
      transform: scale(0.98);
    }
    .btn:disabled {
      background-color: #d6cfc7;
      color: #8c7e74;
      cursor: not-allowed;
    }
    .status {
      margin-top: 24px;
      font-size: 14px;
      font-weight: 500;
      line-height: 1.4;
    }
    .success {
      color: #15803d;
    }
    .error {
      color: #b91c1c;
    }
    .loading {
      color: #6b5a50;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">Luis Bacalov Tracker</div>
    <div id="auth-content">
      <h1>Connessione Google Drive</h1>
      <p>Clicca sul pulsante qui sotto per completare l'autenticazione in totale sicurezza nel tuo browser di sistema. Le tue credenziali verranno collegate in automatico all'applicazione desktop.</p>
      <button id="login-btn" class="btn">Accedi con Google</button>
      <div id="status-msg" class="status"></div>
    </div>
  </div>

  <script>
    window.addEventListener('error', function(e) {
      const msg = document.getElementById("status-msg");
      if (msg) {
        msg.className = "status error";
        msg.innerText = "Errore JavaScript: " + e.message + " (" + e.filename + ":" + e.lineno + ")";
      }
    });
    window.addEventListener('unhandledrejection', function(e) {
      const msg = document.getElementById("status-msg");
      if (msg) {
        msg.className = "status error";
        msg.innerText = "Errore asincrono: " + (e.reason && e.reason.message ? e.reason.message : e.reason);
      }
    });
  </script>

  <script type="module">
    import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
    import { getAuth, signInWithPopup, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

    const firebaseConfig = ${configStr};
    
    const loginBtn = document.getElementById("login-btn");
    const statusMsg = document.getElementById("status-msg");

    let app, auth, provider;
    try {
      if (!firebaseConfig || !firebaseConfig.apiKey) {
        throw new Error("I parametri di configurazione di Firebase sono mancanti o incompleti sul server (file 'firebase-applet-config.json' non trovato o vuoto).");
      }
      app = initializeApp(firebaseConfig);
      auth = getAuth(app);
      provider = new GoogleAuthProvider();
      provider.addScope("https://www.googleapis.com/auth/drive.file");
      
      const urlParams = new URLSearchParams(window.location.search);
      const forceConsent = urlParams.get('forceConsent') === 'true';
      if (forceConsent) {
        provider.setCustomParameters({ prompt: "consent" });
      } else {
        provider.setCustomParameters({ prompt: "select_account" });
      }
      
      // Clean status state
      statusMsg.className = "";
      statusMsg.innerText = "";
    } catch (err) {
      console.error(err);
      statusMsg.className = "status error";
      let friendlyMsg = "Errore durante il caricamento: " + err.message;
      if (err.message && err.message.includes("invalid-api-key")) {
        friendlyMsg = "La chiave di connessione (API Key) impostata non è valida o non è stata abilitata. Verifica le tue impostazioni o contatta l'assistenza per configurare Firebase sul tuo account.";
      }
      statusMsg.innerText = friendlyMsg;
      loginBtn.disabled = true;
    }

    loginBtn.addEventListener("click", async () => {
      loginBtn.disabled = true;
      statusMsg.className = "status loading";
      statusMsg.innerText = "Apertura della finestra ufficiale di accesso Google...";

      try {
        const result = await signInWithPopup(auth, provider);
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (!credential || !credential.accessToken) {
          throw new Error("Impossibile ottenere l'Access Token di Google.");
        }

        statusMsg.innerText = "Accesso autorizzato! Collegamento in corso...";
        
        const saveRes = await fetch("/api/auth/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user: {
              uid: result.user.uid,
              displayName: result.user.displayName,
              email: result.user.email,
              photoURL: result.user.photoURL
            },
            token: credential.accessToken
          })
        });

        if (!saveRes.ok) {
          throw new Error("Impossibile salvare il token di accesso sulla porta locale.");
        }

        statusMsg.className = "status success";
        statusMsg.innerHTML = "<strong>✓ Collegamento Google Drive Completato!</strong><br><br>Puoi chiudere questa scheda ed ora puoi tornare alla tua applicazione Desktop.";
        document.getElementById("auth-content").querySelector("p").innerText = "Il collegamento con Google Drive è ora attivo nell'applicazione nativa.";
        loginBtn.style.display = "none";
      } catch (err) {
        console.error("Popup login failed:", err);
        statusMsg.className = "status error";
        if (err.code === "auth/popup-blocked" || (err.message && err.message.includes("popup-blocked"))) {
          statusMsg.innerText = "La finestra di accesso è stata bloccata dal browser! Abilita i pop-up per questa pagina dalle impostazioni di Chrome e riprova.";
        } else {
          statusMsg.innerText = "Errore durante l'accesso: " + (err.message || err);
        }
        loginBtn.disabled = false;
      }
    });
  </script>
</body>
</html>
  `);
});

// Get all snapshots
app.get("/api/snapshots", (req, res) => {
  res.json(readSnapshots());
});

// Save current job or custom payload as a snapshot
app.post("/api/snapshots/save", (req, res) => {
  const { name, jobPayload, id, timestamp } = req.body;
  const sourceJob = jobPayload || activeJob;

  if (!sourceJob) {
    return res.status(400).json({ error: "No scanned session or payload found to save." });
  }

  const snapshots = readSnapshots();
  const onlineCount = sourceJob.videos.filter((v: any) => v.status.online === true).length;
  const offlineCount = sourceJob.videos.filter((v: any) => v.status.online === false).length;

  const newSnapshot = {
    id: id || "snap-" + Math.random().toString(36).substring(2, 11),
    name: name || `Scan on ${new Date().toLocaleDateString()}`,
    timestamp: timestamp || new Date().toISOString(),
    pageLimit: sourceJob.pageLimit || 0,
    pagesScanned: sourceJob.scannedPages?.length || 0,
    totalVideos: sourceJob.videos?.length || 0,
    onlineCount,
    offlineCount,
    job: sourceJob
  };

  snapshots.unshift(newSnapshot); // Add to the beginning of the list
  writeSnapshots(snapshots);

  res.json({ success: true, snapshot: newSnapshot });
});

// Load a snapshot as the activeJob session
app.post("/api/snapshots/load", (req, res) => {
  const { id } = req.body;
  if (!id) {
    return res.status(400).json({ error: "Snapshot ID is required" });
  }

  const snapshots = readSnapshots();
  const found = snapshots.find((s) => s.id === id);
  if (!found) {
    return res.status(404).json({ error: "Snapshot not found" });
  }

  // Set the restored snapshot's job as the active session
  activeJob = {
    ...found.job,
    id: "restored-" + found.id, // Mark as restored
    status: found.job.status === "running" ? "idle" : found.job.status // Ensure not stuck in running state
  };

  res.json({ success: true, job: activeJob });
});

// Restore a Google Drive or raw snapshot job as the activeJob session
app.post("/api/snapshots/restore", (req, res) => {
  const { jobPayload } = req.body;
  if (!jobPayload) {
    return res.status(400).json({ error: "Job payload is required" });
  }

  activeJob = {
    ...jobPayload,
    id: "restored-" + (jobPayload.id || Math.random().toString(36).substring(2, 11)),
    status: jobPayload.status === "running" ? "idle" : jobPayload.status
  };

  res.json({ success: true, job: activeJob });
});

// Import a complete snapshot JSON
app.post("/api/snapshots/import", (req, res) => {
  const { snapshot } = req.body;
  if (!snapshot || !snapshot.job) {
    return res.status(400).json({ error: "Invalid snapshot data format provided." });
  }

  const snapshots = readSnapshots();
  
  // Clean up snapshot to make sure it has proper IDs
  const importedSnapshot = {
    ...snapshot,
    id: snapshot.id || "snap-imported-" + Math.random().toString(36).substring(2, 11),
    timestamp: snapshot.timestamp || new Date().toISOString(),
    name: snapshot.name || "Imported Snapshot"
  };

  // Find if it already exists by ID or by exact timestamp
  const existingIndex = snapshots.findIndex(s => s && (s.id === importedSnapshot.id || (s.timestamp && s.timestamp === importedSnapshot.timestamp)));

  if (existingIndex !== -1) {
    // Replace duplicate to avoid bloating the history list
    snapshots[existingIndex] = importedSnapshot;
  } else {
    snapshots.unshift(importedSnapshot);
  }

  writeSnapshots(snapshots);

  res.json({ success: true, snapshot: importedSnapshot });
});

// Overwrite the entire snapshot list (used during Mac/Google Drive manual sync)
app.post("/api/snapshots/overwrite", (req, res) => {
  const { snapshots } = req.body;
  if (!Array.isArray(snapshots)) {
    return res.status(400).json({ error: "Invalid snapshot list format. Array is expected." });
  }
  // Filter out any that are already marked as deleted
  const deleted = readDeletedSnapshots();
  const filtered = snapshots.filter(s => s && s.id && !deleted.includes(s.id));
  writeSnapshots(filtered);
  res.json({ success: true, count: filtered.length });
});

// Get persistent trash snapshots for macOS/Windows desktop persistence
app.get("/api/trash-snapshots", (req, res) => {
  res.json(readTrashSnapshots());
});

app.post("/api/trash-snapshots/add", (req, res) => {
  const { snapshot } = req.body;
  if (!snapshot) {
    return res.status(400).json({ error: "Snapshot is required." });
  }
  const trash = readTrashSnapshots();
  const cleaned = trash.filter(s => s && s.id !== snapshot.id);
  cleaned.unshift(snapshot);
  writeTrashSnapshots(cleaned);
  res.json({ success: true, count: cleaned.length });
});

app.post("/api/trash-snapshots/restore", (req, res) => {
  const { id } = req.body;
  if (!id) {
    return res.status(400).json({ error: "Snapshot ID is required." });
  }
  const trash = readTrashSnapshots();
  const filtered = trash.filter(s => s && s.id !== id);
  writeTrashSnapshots(filtered);
  res.json({ success: true, count: filtered.length });
});

app.post("/api/trash-snapshots/empty", (req, res) => {
  writeTrashSnapshots([]);
  res.json({ success: true });
});

// Get deleted snapshot IDs list
app.get("/api/deleted-snapshots", (req, res) => {
  res.json(readDeletedSnapshots());
});

// Update or add deleted snapshot IDs list
app.post("/api/deleted-snapshots", (req, res) => {
  const { deletedIds } = req.body;
  if (!Array.isArray(deletedIds)) {
    return res.status(400).json({ error: "deletedIds must be an array" });
  }
  const current = readDeletedSnapshots();
  const merged = Array.from(new Set([...current, ...deletedIds]));
  writeDeletedSnapshots(merged);

  // Clean local snapshots list right away
  const snapshots = readSnapshots();
  const filtered = snapshots.filter(s => s && s.id && !merged.includes(s.id));
  if (snapshots.length !== filtered.length) {
    writeSnapshots(filtered);
  }
  res.json({ success: true, count: merged.length });
});

// Remove snapshot ID from deleted snapshot IDs list (Undelete support)
app.delete("/api/deleted-snapshots/:id", (req, res) => {
  const { id } = req.params;
  const current = readDeletedSnapshots();
  const filtered = current.filter(x => x !== id);
  writeDeletedSnapshots(filtered);
  res.json({ success: true, count: filtered.length });
});

// Snapshots local saving directory configuration endpoints
app.get("/api/settings/directory", (req, res) => {
  const customDir = getCustomSnapshotsDir();
  res.json({
    customDir,
    isCustom: customDir !== USER_DATA_PATH,
    defaultDir: USER_DATA_PATH
  });
});

app.post("/api/settings/select-directory", (req, res) => {
  const isElectron = !!process.versions.electron;
  if (!isElectron) {
    return res.status(400).json({ error: "Directory picker dialog is only supported inside the Desktop App." });
  }

  try {
    const { dialog, BrowserWindow } = require("electron");
    const win = BrowserWindow.getFocusedWindow();
    
    const result = dialog.showOpenDialogSync(win, {
      title: "Seleziona Cartella di Salvataggio Snapshots",
      properties: ["openDirectory", "createDirectory"]
    });

    if (result && result.length > 0) {
      const newDir = result[0];
      
      // Migrate/copy old snapshots if they don't exist in the new directory
      const oldSnapshotsFile = getSnapshotsFilePath();
      const oldDeletedFile = getDeletedSnapshotsFilePath();
      
      const newSnapshotsFile = path.join(newDir, "snapshots-history.json");
      const newDeletedFile = path.join(newDir, "deleted-snapshots.json");

      if (fs.existsSync(oldSnapshotsFile) && !fs.existsSync(newSnapshotsFile)) {
        try {
          fs.copyFileSync(oldSnapshotsFile, newSnapshotsFile);
        } catch (copyErr) {
          console.error("Failed to copy snapshots-history.json over:", copyErr);
        }
      }
      if (fs.existsSync(oldDeletedFile) && !fs.existsSync(newDeletedFile)) {
        try {
          fs.copyFileSync(oldDeletedFile, newDeletedFile);
        } catch (copyErr) {
          console.error("Failed to copy deleted-snapshots.json over:", copyErr);
        }
      }

      const oldTrashFile = getTrashSnapshotsFilePath();
      const newTrashFile = path.join(newDir, "trash-snapshots-history.json");
      if (fs.existsSync(oldTrashFile) && !fs.existsSync(newTrashFile)) {
        try {
          fs.copyFileSync(oldTrashFile, newTrashFile);
        } catch (copyErr) {
          console.error("Failed to copy trash-snapshots-history.json over:", copyErr);
        }
      }

      // Write custom folder setting
      fs.writeFileSync(SNAPSHOTS_LOCATION_FILE, newDir, "utf-8");

      return res.json({
        success: true,
        customDir: newDir,
        isCustom: true,
        defaultDir: USER_DATA_PATH
      });
    } else {
      return res.json({ success: false, cancelled: true });
    }
  } catch (err: any) {
    console.error("Failed to open dialog or save directory:", err);
    return res.status(500).json({ error: err.message || "Failed to select directory" });
  }
});

app.post("/api/settings/reset-directory", (req, res) => {
  try {
    if (fs.existsSync(SNAPSHOTS_LOCATION_FILE)) {
      fs.unlinkSync(SNAPSHOTS_LOCATION_FILE);
    }
    res.json({
      success: true,
      customDir: USER_DATA_PATH,
      isCustom: false,
      defaultDir: USER_DATA_PATH
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to reset directory: " + err.message });
  }
});

app.post("/api/settings/open-folder", (req, res) => {
  const { type } = req.body; // 'snapshots' or 'whitelist'
  let targetDir = "";
  if (type === "snapshots") {
    targetDir = getCustomSnapshotsDir();
  } else if (type === "whitelist") {
    targetDir = getCustomSnapshotsDir();
  } else {
    return res.status(400).json({ error: "Invalid type" });
  }

  if (!fs.existsSync(targetDir)) {
    return res.status(404).json({ error: "Directory does not exist" });
  }

  const platform = process.platform;
  let command = "";
  if (platform === "win32") {
    command = `explorer.exe "${targetDir}"`;
  } else if (platform === "darwin") {
    command = `open "${targetDir}"`;
  } else {
    command = `xdg-open "${targetDir}"`;
  }

  exec(command, (error) => {
    if (error) {
      console.error(`Error opening folder: ${error}`);
      return res.status(500).json({ error: "Failed to open folder", details: error.message });
    }
    res.json({ success: true });
  });
});

// Delete a snapshot
app.delete("/api/snapshots/:id", (req, res) => {
  const { id } = req.params;
  const snapshots = readSnapshots();
  const filtered = snapshots.filter((s) => s.id !== id);
  writeSnapshots(filtered);

  // Also add to deleted list
  const currentDeleted = readDeletedSnapshots();
  if (!currentDeleted.includes(id)) {
    currentDeleted.push(id);
    writeDeletedSnapshots(currentDeleted);
  }
  
  res.json({ success: true, count: filtered.length });
});

// Clear all snapshots, deleted tracking and active job from server memory
app.post("/api/snapshots/clear-server-cache", (req, res) => {
  try {
    writeSnapshots([]);
    writeDeletedSnapshots([]);
    writeTrashSnapshots([]);
    saveVerifiedHyperlinks([]);
    activeJob = null;
    res.json({ success: true, message: "Server memory cleared successfully." });
  } catch (e: any) {
    res.status(500).json({ error: "Failed to clear server memory: " + (e.message || "Unknown error") });
  }
});

// Single Direct Page scan (Immediate synchronous check)
app.post("/api/check-single", async (req, res) => {
  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ success: false, error: "URL is required" });
  }

  try {
    const cleanUrl = normalizeUrl(url, url) || url;
    const response = await fetchSafe(cleanUrl, 30000, 3);

    if (!response.ok) {
      return res.json({ success: false, error: `Website returned HTTP Status ${response.status}` });
    }

    const html = await response.text();
    const parsedVideos = extractYouTubeVideoIds(html);
    
    // Check videos
    const videosWithCheck: WebVideo[] = [];
    for (let i = 0; i < parsedVideos.length; i++) {
      const v = parsedVideos[i];
      const checkedResult = await verifyYouTubeVideo(v.id);
      videosWithCheck.push({
        id: v.id,
        embedUrls: [v.embedUrl],
        foundOnPages: [cleanUrl],
        status: checkedResult,
        positions: { [cleanUrl]: i }
      });
    }

    res.json({
      success: true,
      url: cleanUrl,
      videos: videosWithCheck
    });
  } catch (err: any) {
    res.json({ success: false, error: err.message || "Network request failed" });
  }
});

// AI Professional Musical catalogue YouTube Audit Route
app.post("/api/ai/audit", async (req, res) => {
  if (!activeJob) {
    return res.status(400).json({ error: "No completed or scanned session found to analyze." });
  }

  const lang = req.body.lang === "en" ? "en" : "it";
  const brokenVideos = activeJob.videos.filter(v => v.status.online === false);
  const totalChecked = activeJob.videos.length;

  if (totalChecked === 0) {
    if (lang === "it") {
      return res.json({
        report: "### Nessun Video YouTube Incorporato Rilevato\n\nLa scansione del catalogo è completata, ma non è stato trovato alcun oggetto video YouTube incorporato nelle pagine scansionate."
      });
    } else {
      return res.json({
        report: "### No YouTube Embedded Videos Discovered\n\nThe scan of the catalogue is complete, but no embedded YouTube objects were found in the scanned pages."
      });
    }
  }

  const listData = activeJob.videos.map(v => {
    const isOnline = v.status.online === true;
    if (lang === "it") {
      return `- **ID**: ${v.id}
  * **Titolo**: ${v.status.title || "Titolo Sconosciuto"}
  * **Stato**: ${isOnline ? "Online (Attivo)" : `OFFLINE (${v.status.reason || "Rimosso"})`}
  * **Scansionato nelle pagine**: ${v.foundOnPages.join(", ")}
    `;
    } else {
      return `- **ID**: ${v.id}
  * **Title**: ${v.status.title || "Unknown Title"}
  * **Status**: ${isOnline ? "Online (Active)" : `OFFLINE (${v.status.reason || "Removed"})`}
  * **Scanned on pages**: ${v.foundOnPages.join(", ")}
    `;
    }
  }).join("\n");

  let prompt = "";
  let systemInstruction = "";

  if (lang === "it") {
    systemInstruction = "Sei un esperto studioso di musica e consulente per gli archivi dei media digitali che parla con profonda autorità, grazia e professionalità in lingua italiana.";
    
    prompt = `Sei un archivista musicale professionista (ambito musica classica, cinematografica e per immagini) e un consulente per il controllo dei cataloghi digitali.
Abbiamo effettuato una scansione del sito web ufficiale del compositore italo-argentino Luis Bacalov (noto per 'Django', 'Il Postino' che ha vinto un Premio Oscar, e 'Misa Tango'), monitorando lo stato dei video YouTube di performance e colonne sonore incorporati nelle pagine.

Ecco i risultati della scansione:
- **Totale video verificati**: ${totalChecked}
- **Video non funzionanti / Offline rilevati**: ${brokenVideos.length}
- **URL di scansione originale**: ${activeJob.targetUrl}

Di seguito è riportata la lista strutturata di tutti i collegamenti YouTube scoperti sul sito:
${listData}

Genera un "Rapporto di Controllo del Patrimonio Digitale del Maestro Luis Bacalov" che sia profondamente professionale, rispettoso e incoraggiante. Il rapporto DEVE essere scritto interamente in un italiano elegante e colto e deve includere:

1. **Stato di Conservazione del Patrimonio Digitale (Stato dell'Arte)**: Una riflessione sullo stato generale della preservazione digitale delle sue opere sul sito. Se ci sono collegamenti multimediali interrotti per opere chiave di Bacalov (come i temi di 'Django', le suite de 'Il Postino', registrazioni orchestrali dal vivo o il 'Concerto Grosso'), spiega cosa rappresentano questi brani specifici, perché la loro assenza offline compromette la fruizione e l'apprezzamento dell'opera da parte del visitatore, e il loro valore nel patrimonio culturale del Maestro.
2. **Analisi Dettagliata delle Criticità**: Raggruppa i collegamenti non funzionanti per argomento o pagina di origine e per capitolo. Menziona i brani specifici (ad esempio se si tratta della colonna sonora di Django o delle parti corali della 'Misa Tango') in modo che gli Eredi Bacalov sappiano esattamente quali opere o video risultano attualmente inaccessibili.
3. **Soluzioni Strategiche di Rivitalizzazione**: Fornisci raccomandazioni pratiche, chiare e attuabili per sostituire gli incorporamenti non più attivi:
   - Dove reperire video alternativi ad alta fedeltà (canali ufficiali di case discografiche, pagine di versioni rimasterizzate, trasmissioni di concerti dal vivo).
   - Suggerimenti sulla creazione di canali YouTube o playlist ufficiali per non dipendere da caricamenti volatili di terze parti.
   - Consigli sull'aggiunta di elementi di fallback (come file audio locali o widget Spotify/Apple Music) per rendere i contenuti resistenti a future rimozioni da copyright.

Mantieni un tono elegantemente professionale, altamente strutturato con una formattazione impeccabile (Markdown ben formattato), evita frasi fatte o toni robotici, ed esprimi profondo rispetto per l'immenso contributo del maestro alla storia della musica moderna.`;
  } else {
    systemInstruction = "You are an expert music scholar and digital media archive consultant who speaks with profound authority, grace, and professionalism.";
    
    prompt = `You are a professional classical, cinematic, and media music archivist and catalog auditing advisor. 
We have scanned the official website of Italian-Argentine composer Luis Bacalov (renowned for 'Django', 'Il Postino' (The Postman) which won an Academy Award, and 'Misa Tango'), tracking the status of embedded YouTube performance and soundtrack videos.

Here are the scan results:
- **Total checked videos**: ${totalChecked}
- **Broken / Offline videos discovered**: ${brokenVideos.length}
- **Original targeted scanning URL**: ${activeJob.targetUrl}

Below is the structured list of all YouTube links discovered on the site:
${listData}

Please generate a deeply professional, respectful, and encouraging "Maestro Luis Bacalov Digital Heritage Audit Report" that includes:
1. **Executive Heritage Status**: Reflect on the overall state of the digital preservation. If there are broken media embeddings of Bacalov's works (like 'Django' title tracks, 'Il Postino' suites, live theatrical orchestra recordings, or 'Concerto Grosso'), explain what these specific pieces are, why their offline status impacts the visitor's musical appreciation, and what they represent in his legacy.
2. **Detailed Breakdown**: Group the broken links by their theme or page origin. Mention the specific piece (e.g., if it is django western score list or 'Misa Tango' choral parts) so Eredi Bacalov know exactly which pieces are blind.
3. **Strategic Revitalization Solutions**: Give clear, practical recommendations for replacing these dead embeddings:
   - Where they can source high-fidelity alternative videos (e.g. official record company channels, remaster pages, live concert broadcasts).
   - Suggestions on setting up official YouTube channels or playlists to avoid dependency on volatile third-party uploads.
   - Advise on adding fallback elements (like audio files or Spotify player embeds) to make the content robust against future copyright removals.

Keep your tone elegantly professional, highly structured with beautiful formatting, free of robotic clichés, and respectful of the maestro's immense contribution to modern music history.`;
  }

  try {
    const response = await getGoogleGenAI().models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: systemInstruction
      }
    });

    res.json({ report: response.text || "Failed to generate report text." });
  } catch (err: any) {
    res.status(500).json({ error: `Gemini API transaction failed: ${err.message}` });
  }
});

// Set the active PWA icon by copying the chosen option to public/icon.svg and dist/icon.svg
app.post("/api/set-active-icon", (req, res) => {
  const { optionNumber } = req.body;
  if (optionNumber !== 1 && optionNumber !== 2 && optionNumber !== 3) {
    return res.status(400).json({ error: "Invalid icon option number. Must be 1, 2, or 3." });
  }

  try {
    const sourcePath = path.join(process.cwd(), "public", `icon_option_${optionNumber}.svg`);
    const destPathPublic = path.join(process.cwd(), "public", "icon.svg");
    const destPathDist = path.join(process.cwd(), "dist", "icon.svg");

    if (fs.existsSync(sourcePath)) {
      const content = fs.readFileSync(sourcePath, "utf8");
      
      // Overwrite public/icon.svg
      fs.writeFileSync(destPathPublic, content, "utf8");
      console.log(`Copied option ${optionNumber} to public/icon.svg`);

      // Overwrite dist/icon.svg if it exists (for immediate preview / build static files)
      if (fs.existsSync(destPathDist) || fs.existsSync(path.join(process.cwd(), "dist"))) {
        const destDirDist = path.join(process.cwd(), "dist");
        if (!fs.existsSync(destDirDist)) {
          fs.mkdirSync(destDirDist, { recursive: true });
        }
        fs.writeFileSync(destPathDist, content, "utf8");
        console.log(`Copied option ${optionNumber} to dist/icon.svg`);
      }

      return res.json({ success: true, message: `Option ${optionNumber} is now selected as your official PWA icon!` });
    } else {
      return res.status(404).json({ error: `Option source file icon_option_${optionNumber}.svg not found` });
    }
  } catch (err: any) {
    console.error("Failed to copy icon option:", err);
    return res.status(500).json({ error: err.message || "Failed to copy icon selection" });
  }
});


// Configure Vite for development mode or static files for production mode
async function startServer() {
  // Automatically inline 'il_postino.png' as a base64 asset to eliminate pathing and proxying errors in AI Studio iframe
  try {
    const origPath = path.join(process.cwd(), "public", "il_postino.png");
    if (fs.existsSync(origPath)) {
      const imgBuffer = fs.readFileSync(origPath);
      const base64Data = imgBuffer.toString("base64");
      const mimeType = "image/png";
      const base64Url = `data:${mimeType};base64,${base64Data}`;
      
      const componentContent = `import React from "react";

// Robust, high-performance base64 encoded illustration of the Maestro's opening score
const MUSIC_PHRASE_BASE64 = "${base64Url}";

export function FatherScoreIcon({ className = "" }: { className?: string }) {
  return (
    <img 
      src={MUSIC_PHRASE_BASE64} 
      alt="Il Postino musical phrase" 
      className={\`object-contain \${className}\`}
      referrerPolicy="no-referrer"
    />
  );
}
`;
      
      const iconComponentPath = path.join(process.cwd(), "src", "components", "FatherScoreIcon.tsx");
      fs.writeFileSync(iconComponentPath, componentContent, "utf8");
      console.log("Successfully encoded il_postino.png into FatherScoreIcon.tsx as inline Base64 asset!");
    }
  } catch (e) {
    console.warn("Could not encode il_postino.png to base64 component", e);
  }

  // Ensure we have a clean copy of 'il_postino.png' for safe proxy rendering
  try {
    const origPath = path.join(process.cwd(), "public", "il_postino.png");
    const safePathDist = path.join(process.cwd(), "dist", "il_postino.png");
    const safePathAssets = path.join(process.cwd(), "src", "assets", "images", "il_postino.png");
    if (fs.existsSync(origPath)) {
      if (fs.existsSync(path.join(process.cwd(), "dist"))) {
        fs.copyFileSync(origPath, safePathDist);
      }
      fs.copyFileSync(origPath, safePathAssets);
    }
  } catch (e) {
    console.warn("Could not copy il_postino.png to safe path", e);
  }

  // Load previous hyperlink check result if any
  try {
    // For Hyperlinks, we do NOT load any persistent scan result on startup to keep behavior matching PWA
    activeHyperlinkJob = null;
    saveLastHyperlinkScan(null);
  } catch (e) {
    console.warn("Could not reset initial hyperlink scan data on startup", e);
  }

  const isProd = 
    process.env.NODE_ENV === "production" || 
    _filename.endsWith("server.cjs") || 
    !process.argv.some(arg => arg.includes("server.ts") || arg.includes("tsx"));

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = fs.existsSync(path.join(_dirname, "index.html")) ? _dirname : path.join(process.cwd(), "dist");
    
    // Serve sw.js with absolute zero cache to guarantee instant PWA and service worker updates
    app.get("/sw.js", (req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
      res.sendFile(path.join(distPath, "sw.js"));
    });

    // Provide express.static, but handle other items
    app.use(express.static(distPath, {
      setHeaders: (res, filepath) => {
        // Don't cache HTML files in express.static if they are requested directly
        if (filepath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
        }
      }
    }));
    
    app.get("*", (req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Start Server listening
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening at http://localhost:${PORT}`);
  });
}

startServer();
