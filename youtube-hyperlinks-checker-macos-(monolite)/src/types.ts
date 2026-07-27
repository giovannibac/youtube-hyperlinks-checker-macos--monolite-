export interface YouTubeStatus {
  online: boolean | null;
  checking: boolean;
  title?: string;
  author?: string;
  reason?: string;
}

export interface YouTubeVideo {
  id: string;
  embedUrls: string[];
  foundOnPages: string[];
  status: YouTubeStatus;
  positions?: { [pageUrl: string]: number };
  isRemovedFromSites?: boolean;
}

export interface ScannedPage {
  url: string;
  title?: string;
  videosCount: number;
  status: "pending" | "scanning" | "scanned" | "failed";
  error?: string;
}

export interface CrawlJobState {
  id: string;
  status: "idle" | "running" | "completed" | "failed";
  targetUrl: string;
  depthLimit: number;
  pageLimit: number;
  pagesDiscovered: number;
  pagesScanned: number;
  currentUrl?: string;
  error?: string;
  videos: YouTubeVideo[];
  scannedPages: ScannedPage[];
  startTime?: string;
  endTime?: string;
  userStopped?: boolean;
}

export interface SingleCheckResult {
  url: string;
  videos: YouTubeVideo[];
  success: boolean;
  error?: string;
}

export interface CrawlSnapshot {
  id: string;
  name: string;
  timestamp: string;
  pageLimit: number;
  pagesScanned: number;
  totalVideos: number;
  onlineCount: number;
  offlineCount: number;
  job: CrawlJobState;
  ownerId?: string;
  isTemporary?: boolean;
}

export interface HyperlinkCheck {
  url: string;
  status: number | null;
  statusText?: string;
  checking: boolean;
  pagesFoundOn: string[];
  error?: string;
}

export interface HyperlinksJobState {
  id: string;
  status: "idle" | "running" | "completed" | "failed";
  pagesScanned: number;
  pagesDiscovered: number;
  currentUrl?: string;
  linksChecked: number;
  linksDiscovered: number;
  startTime?: string;
  endTime?: string;
  links: HyperlinkCheck[];
  scannedPages: string[];
  failedPages?: string[];
  visitedPages?: string[];
  error?: string;
  restoredFromCache?: boolean;
}


