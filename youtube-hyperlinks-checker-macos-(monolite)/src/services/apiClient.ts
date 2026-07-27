import {
  CrawlJobState,
  YouTubeVideo,
  CrawlSnapshot,
  HyperlinksJobState,
  HyperlinkCheck,
  SingleCheckResult
} from '../types';

/**
 * Modern API Client layer.
 * Designed with a hybrid abstraction strategy:
 * Currently proxies standard HTTP requests to the Node/Express backend (`/api/*`),
 * but encapsulates all communications behind a strict interface to allow seamless
 * transparent swapping to Tauri IPC `invoke()` or Rust commands in native desktop builds.
 */

// Helper per chiamate di rete/bridge con gestione centralizzata delle eccezioni e dei timeout
async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  try {
    const res = await fetch(url, {
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
      ...options,
    });

    if (!res.ok) {
      let errorMsg = `HTTP Error ${res.status}: ${res.statusText}`;
      try {
        const errData = await res.json();
        if (errData && errData.error) {
          errorMsg = errData.error;
        }
      } catch {
        // Ignora errori di parsing del JSON su risposte non OK
      }
      throw new Error(errorMsg);
    }

    return await (res.json() as Promise<T>);
  } catch (err: any) {
    const errorString = err?.message || String(err);
    console.error(`[API Client Error] Richiesta fallita per ${url}:`, errorString);
    
    // Gestione eccezioni per connessione rifiutata o assente
    if (errorString.includes('Failed to fetch') || errorString.includes('NetworkError')) {
      const msg = "Impossibile comunicare con il servizio locale o il motore nativo. Verificare che l'applicazione sia in esecuzione.";
      console.warn(`[Network Warning] ${msg}`);
      throw new Error(msg);
    }

    throw err;
  }
}

export const apiClient = {
  // ==========================================
  // AUTHENTICATION & SESSION MANAGEMENT
  // ==========================================
  auth: {
    async verifyScanPassword(password: string): Promise<{ success: boolean; message?: string }> {
      return fetchJson<{ success: boolean; message?: string }>('/api/auth/verify-scan-password', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
    },

    async getSession(): Promise<{ authenticated: boolean; user?: any }> {
      return fetchJson<{ authenticated: boolean; user?: any }>('/api/auth/session');
    },

    async getStatus(): Promise<any> {
      return fetchJson<any>('/api/auth/status');
    },

    async saveAuth(data: any): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>('/api/auth/save', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },

    async cancelAuth(): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>('/api/auth/cancel', {
        method: 'POST',
      });
    },

    async signOut(): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>('/api/auth/signout', {
        method: 'POST',
      });
    },

    async getBrowserLoginUrl(): Promise<{ url: string }> {
      return fetchJson<{ url: string }>('/api/auth/browser-login');
    },
  },

  // ==========================================
  // CRAWLER (YOUTUBE DATA FETCHING)
  // ==========================================
  crawler: {
    async getStatus(): Promise<CrawlJobState> {
      return fetchJson('/api/crawl/status');
    },

    async start(options: Record<string, any>): Promise<CrawlJobState> {
      return fetchJson<CrawlJobState>('/api/crawl/start', {
        method: 'POST',
        body: JSON.stringify(options),
      });
    },

    async stop(): Promise<CrawlJobState> {
      return fetchJson<CrawlJobState>('/api/crawl/stop', {
        method: 'POST',
      });
    },

    async clear(): Promise<CrawlJobState> {
      return fetchJson<CrawlJobState>('/api/crawl/clear', {
        method: 'POST',
      });
    },

    async retry(options?: Record<string, any>): Promise<CrawlJobState> {
      return fetchJson<CrawlJobState>('/api/crawl/retry', {
        method: 'POST',
        body: JSON.stringify(options || {}),
      });
    },

    async checkSingle(url: string): Promise<SingleCheckResult> {
      return fetchJson<SingleCheckResult>('/api/check-single', {
        method: 'POST',
        body: JSON.stringify({ url }),
      });
    },
  },

  // ==========================================
  // HYPERLINK CHECKER & VERIFICATION
  // ==========================================
  hyperlinks: {
    async getStatus(): Promise<HyperlinksJobState> {
      return fetchJson('/api/hyperlinks/status');
    },

    async start(options: {
      url?: string;
      urls?: string[];
      videos?: YouTubeVideo[];
      checkOnlineStatus?: boolean;
      concurrentLimit?: number;
    }): Promise<HyperlinksJobState> {
      return fetchJson<HyperlinksJobState>('/api/hyperlinks/start', {
        method: 'POST',
        body: JSON.stringify(options),
      });
    },

    async stop(): Promise<HyperlinksJobState> {
      return fetchJson<HyperlinksJobState>('/api/hyperlinks/stop', {
        method: 'POST',
      });
    },

    async clear(): Promise<HyperlinksJobState> {
      return fetchJson<HyperlinksJobState>('/api/hyperlinks/clear', {
        method: 'POST',
      });
    },

    async retry(): Promise<HyperlinksJobState> {
      return fetchJson<HyperlinksJobState>('/api/hyperlinks/retry', {
        method: 'POST',
      });
    },

    async getVerifiedOnline(): Promise<{ verifiedUrls: string[] }> {
      return fetchJson<{ verifiedUrls: string[] }>('/api/hyperlinks/verified-online');
    },

    async saveVerifiedOnline(verifiedUrls: string[]): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>('/api/hyperlinks/verified-online', {
        method: 'POST',
        body: JSON.stringify({ verifiedUrls }),
      });
    },

    async checkSingle(url: string): Promise<SingleCheckResult> {
      return fetchJson<SingleCheckResult>('/api/check-single', {
        method: 'POST',
        body: JSON.stringify({ url }),
      });
    },
  },

  // ==========================================
  // SNAPSHOTS & PROJECT DATA
  // ==========================================
  snapshots: {
    async list(): Promise<CrawlSnapshot[]> {
      return fetchJson<CrawlSnapshot[]>('/api/snapshots');
    },

    async save(snapshotData: { name?: string; jobPayload?: any; id?: string; timestamp?: string }): Promise<{ success: boolean; snapshot: CrawlSnapshot }> {
      return fetchJson<{ success: boolean; snapshot: CrawlSnapshot }>('/api/snapshots/save', {
        method: 'POST',
        body: JSON.stringify(snapshotData),
      });
    },

    async load(id: string): Promise<{ success: boolean; job: CrawlJobState }> {
      return fetchJson<{ success: boolean; job: CrawlJobState }>('/api/snapshots/load', {
        method: 'POST',
        body: JSON.stringify({ id }),
      });
    },

    async restore(jobPayload: any): Promise<{ success: boolean; job: CrawlJobState }> {
      return fetchJson<{ success: boolean; job: CrawlJobState }>('/api/snapshots/restore', {
        method: 'POST',
        body: JSON.stringify({ jobPayload }),
      });
    },

    async delete(id: string): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>(`/api/snapshots/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    },

    async import(snapshot: CrawlSnapshot): Promise<{ success: boolean; snapshot: CrawlSnapshot }> {
      return fetchJson<{ success: boolean; snapshot: CrawlSnapshot }>('/api/snapshots/import', {
        method: 'POST',
        body: JSON.stringify({ snapshot }),
      });
    },

    async overwrite(snapshots: CrawlSnapshot[]): Promise<{ success: boolean; count: number }> {
      return fetchJson<{ success: boolean; count: number }>('/api/snapshots/overwrite', {
        method: 'POST',
        body: JSON.stringify({ snapshots }),
      });
    },

    async clearServerCache(): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>('/api/snapshots/clear-server-cache', {
        method: 'POST',
      });
    },

    // Trash & Deleted Snapshots
    async getTrash(): Promise<CrawlSnapshot[]> {
      return fetchJson<CrawlSnapshot[]>('/api/trash-snapshots');
    },

    async moveToTrash(snapshot: CrawlSnapshot): Promise<{ success: boolean; count: number }> {
      return fetchJson<{ success: boolean; count: number }>('/api/trash-snapshots/add', {
        method: 'POST',
        body: JSON.stringify({ snapshot }),
      });
    },

    async restoreFromTrash(id: string): Promise<{ success: boolean; count: number }> {
      return fetchJson<{ success: boolean; count: number }>('/api/trash-snapshots/restore', {
        method: 'POST',
        body: JSON.stringify({ id }),
      });
    },

    async emptyTrash(): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>('/api/trash-snapshots/empty', {
        method: 'POST',
      });
    },

    async getDeletedHistory(): Promise<string[]> {
      return fetchJson<string[]>('/api/deleted-snapshots');
    },

    async recordDeleted(snapshotOrIds: CrawlSnapshot | string[]): Promise<{ success: boolean; count: number }> {
      const deletedIds = Array.isArray(snapshotOrIds) ? snapshotOrIds : [snapshotOrIds.id];
      return fetchJson<{ success: boolean; count: number }>('/api/deleted-snapshots', {
        method: 'POST',
        body: JSON.stringify({ deletedIds }),
      });
    },

    async purgeDeleted(id: string): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>(`/api/deleted-snapshots/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    },
  },

  // ==========================================
  // SYSTEM, WHITELIST & FILE SYSTEM SETTINGS
  // ==========================================
  system: {
    async getWhitelist(): Promise<{ whitelist: any[] }> {
      return fetchJson<{ whitelist: any[] }>('/api/whitelist');
    },

    async saveWhitelist(whitelist: any[]): Promise<{ success: boolean }> {
      return fetchJson<{ success: boolean }>('/api/whitelist', {
        method: 'POST',
        body: JSON.stringify({ whitelist }),
      });
    },

    async getDirectorySetting(): Promise<{ customDir: string; isCustom: boolean; defaultDir: string }> {
      return fetchJson<{ customDir: string; isCustom: boolean; defaultDir: string }>('/api/settings/directory');
    },

    async selectDirectory(directoryPath?: string): Promise<{ success: boolean; customDir?: string; isCustom?: boolean; defaultDir?: string; cancelled?: boolean; error?: string }> {
      return fetchJson<{ success: boolean; customDir?: string; isCustom?: boolean; defaultDir?: string; cancelled?: boolean; error?: string }>('/api/settings/select-directory', {
        method: 'POST',
        body: JSON.stringify({ path: directoryPath }),
      });
    },

    async resetDirectory(): Promise<{ success: boolean; customDir?: string; isCustom?: boolean; defaultDir?: string }> {
      return fetchJson<{ success: boolean; customDir?: string; isCustom?: boolean; defaultDir?: string }>('/api/settings/reset-directory', {
        method: 'POST',
      });
    },

    async openFolder(typeOrPath?: string): Promise<{ success: boolean }> {
      const body = (typeOrPath === 'snapshots' || typeOrPath === 'whitelist')
        ? { type: typeOrPath }
        : { path: typeOrPath };
      return fetchJson<{ success: boolean }>('/api/settings/open-folder', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },

    async setActiveIcon(optionNumber: number | string): Promise<{ success: boolean }> {
      const num = typeof optionNumber === 'number' ? optionNumber : parseInt(optionNumber, 10);
      return fetchJson<{ success: boolean }>('/api/set-active-icon', {
        method: 'POST',
        body: JSON.stringify({ optionNumber: num, iconId: String(num) }),
      });
    },

    async runAiAudit(data: { prompt: string; context?: any }): Promise<{ analysis: string }> {
      return fetchJson<{ analysis: string }>('/api/ai/audit', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
  },

  // ==========================================
  // DOWNLOADS & BUNDLED ASSETS
  // ==========================================
  downloads: {
    async getWindowsInfo(): Promise<{ available: boolean; partsCount?: number; totalSizeMb?: number; scriptName?: string }> {
      return fetchJson<{ available: boolean; partsCount?: number; totalSizeMb?: number; scriptName?: string }>('/api/download-windows/info');
    },
  },
};
