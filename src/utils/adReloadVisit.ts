const VISIT_COUNTER_KEY = 'purrpdf_ad_visit_counter';

let cachedVisitIndex: number | null = null;

/**
 * Returns a monotonic 0-based page-visit counter incremented strictly once per
 * full browser page load/reload. Cached in module memory so React re-renders
 * or SPA view changes never swap ad networks mid-visit (Google AdSense safe).
 */
export function getPageReloadVisitIndex(): number {
  if (cachedVisitIndex !== null) return cachedVisitIndex;
  try {
    const prev = Number(window.sessionStorage.getItem(VISIT_COUNTER_KEY) || '0');
    const next = Number.isFinite(prev) && prev >= 0 ? Math.floor(prev) + 1 : 1;
    window.sessionStorage.setItem(VISIT_COUNTER_KEY, String(next));
    cachedVisitIndex = Math.max(0, next - 1);
  } catch {
    cachedVisitIndex = 0;
  }
  return cachedVisitIndex;
}
