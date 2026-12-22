export type DeepLinkStage = 'verifikasi' | 'pertimbangan' | 'keputusan' | 'persetujuan';

export interface ParsedDeepLink {
  tab: string;
  permohonanId?: string;
  stage?: DeepLinkStage;
}

export const POST_LOGIN_REDIRECT_STORAGE_KEY = 'losari_post_login_redirect';

const ALLOWED_DEEP_LINK_TABS = new Set([
  'dashboard',
  'persetujuan',
  'rekap',
  'notifikasi',
  'bawahan'
]);

/**
 * Validasi path internal untuk mencegah open-redirect ke domain eksternal.
 */
export function isSafeInternalRedirectPath(candidate?: string | null): boolean {
  const raw = String(candidate || '').trim();
  if (!raw) return false;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return false;
  if (/[\r\n\\]/.test(raw)) return false;
  return true;
}

export function parseDeepLinkLocation(
  pathnameInput?: string,
  searchInput?: string
): ParsedDeepLink | null {
  const pathname = String(pathnameInput || '/').trim() || '/';
  const search = String(searchInput || '');

  const pathMatch = pathname.match(
    /^\/(verifikasi|pertimbangan|keputusan|persetujuan)(?:\/([^/?#]+))?\/?$/i
  );
  if (pathMatch) {
    const stage = pathMatch[1].toLowerCase() as DeepLinkStage;
    let decodedId = '';
    if (pathMatch[2]) {
      try {
        decodedId = decodeURIComponent(pathMatch[2]).replace(/[{}]/g, '').trim();
      } catch {
        decodedId = pathMatch[2].replace(/[{}]/g, '').trim();
      }
    }
    return {
      tab: 'persetujuan',
      permohonanId: decodedId && decodedId !== '-' ? decodedId : undefined,
      stage
    };
  }

  try {
    const params = new URLSearchParams(search);
    const tabParam = (params.get('tab') || '').trim();
    const permohonanParam = (params.get('permohonanId') || '').replace(/[{}]/g, '').trim();
    if (tabParam && ALLOWED_DEEP_LINK_TABS.has(tabParam)) {
      return {
        tab: tabParam,
        permohonanId: permohonanParam && permohonanParam !== '-' ? permohonanParam : undefined,
        stage: tabParam === 'persetujuan' ? 'persetujuan' : undefined
      };
    }
    if (permohonanParam && permohonanParam !== '-') {
      return {
        tab: 'persetujuan',
        permohonanId: permohonanParam,
        stage: 'persetujuan'
      };
    }
  } catch {
    // ignore malformed query string
  }

  return null;
}

export function getDeepLinkTargetUrl(pathnameInput?: string, searchInput?: string): string | null {
  const parsed = parseDeepLinkLocation(pathnameInput, searchInput);
  if (!parsed) return null;
  const target = `${pathnameInput || '/'}${searchInput || ''}`;
  return isSafeInternalRedirectPath(target) ? target : null;
}

export function savePendingLoginRedirect(targetUrl: string): void {
  if (!isSafeInternalRedirectPath(targetUrl)) return;
  try {
    sessionStorage.setItem(POST_LOGIN_REDIRECT_STORAGE_KEY, targetUrl);
  } catch {
    // ignore storage errors
  }
}

export function readPendingLoginRedirect(searchInput?: string): string | null {
  try {
    const params = new URLSearchParams(searchInput || '');
    const fromQuery = params.get('redirect');
    if (fromQuery && isSafeInternalRedirectPath(fromQuery)) {
      return fromQuery;
    }
  } catch {
    // ignore
  }

  try {
    const fromSession = sessionStorage.getItem(POST_LOGIN_REDIRECT_STORAGE_KEY);
    if (fromSession && isSafeInternalRedirectPath(fromSession)) {
      return fromSession;
    }
  } catch {
    // ignore
  }

  return null;
}

export function clearPendingLoginRedirect(): void {
  try {
    sessionStorage.removeItem(POST_LOGIN_REDIRECT_STORAGE_KEY);
  } catch {
    // ignore
  }
}
