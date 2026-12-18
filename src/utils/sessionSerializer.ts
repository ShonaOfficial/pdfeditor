import type { PdfDocument, PdfPage } from '../types/pdf';
import { pdfCanvasStore, redrawImportedPageCanvas } from './pdfImporter';

export interface SerializedImportedPageBg {
  pageId: string;
  renderScale: number;
  fullDataUrl: string;
  cleanDataUrl: string;
}

export interface SerializedDocumentPayload {
  version: 1;
  doc: PdfDocument;
  importedPageBgs: SerializedImportedPageBg[];
}

export interface SerializedWorkspaceSession {
  version: 1;
  savedAt: string;
  activeDocId: string;
  currentPage: number;
  zoom: number;
  viewMode: 'continuous' | 'single';
  docs: SerializedDocumentPayload[];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function encodeCanvasCompact(source: HTMLCanvasElement, maxDim: number, quality: number): string {
  const w = source.width || 1;
  const h = source.height || 1;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));

  const tmp = document.createElement('canvas');
  tmp.width = outW;
  tmp.height = outH;
  const ctx = tmp.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, outW, outH);
  return tmp.toDataURL('image/jpeg', quality);
}

function getCleanLivePageHtml(page: PdfPage): string {
  if (page.isImportedPdf) return page.html || '';
  const liveEl = document.getElementById(`page-content-${page.id}`);
  if (!liveEl) return page.html || '';

  const clone = liveEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.search-match-highlight, .search-match-active').forEach((n) => {
    n.classList.remove('search-match-highlight', 'search-match-active');
  });
  clone.querySelectorAll('[contenteditable]').forEach((n) => {
    n.removeAttribute('contenteditable');
  });
  return clone.innerHTML;
}

export function serializeDocumentPayload(
  doc: PdfDocument,
  options?: { maxBgDim?: number; bgQuality?: number }
): SerializedDocumentPayload {
  const pageCount = Math.max(1, doc.pages.length);
  const maxBgDim = options?.maxBgDim ?? (pageCount > 6 ? 1050 : pageCount > 3 ? 1200 : 1400);
  const bgQuality = options?.bgQuality ?? (pageCount > 6 ? 0.72 : pageCount > 3 ? 0.8 : 0.86);

  const importedPageBgs: SerializedImportedPageBg[] = [];

  const cleanPages: PdfPage[] = doc.pages.map((p) => {
    if (p.isImportedPdf) {
      const store = pdfCanvasStore[p.id];
      if (store?.fullCanvas && store?.cleanBgCanvas) {
        importedPageBgs.push({
          pageId: p.id,
          renderScale: store.renderScale || 2,
          fullDataUrl: encodeCanvasCompact(store.fullCanvas, maxBgDim, bgQuality),
          cleanDataUrl: encodeCanvasCompact(store.cleanBgCanvas, maxBgDim, bgQuality),
        });
      }
    }

    return {
      ...p,
      html: getCleanLivePageHtml(p),
      bgImage: null,
      textBlocks: p.textBlocks.map((b) => ({ ...b })),
      qrCodes: (p.qrCodes || []).map((q) => ({ ...q })),
      overlays: (p.overlays || []).map((o) => ({ ...o })),
    };
  });

  const cleanDoc: PdfDocument = {
    ...doc,
    detectedFonts: (doc.detectedFonts || []).map((f) => ({ ...f })),
    pages: cleanPages,
  };

  return {
    version: 1,
    doc: cleanDoc,
    importedPageBgs,
  };
}

export async function rehydrateDocumentPayload(
  payload: SerializedDocumentPayload,
  opts?: { assignFreshIds?: boolean; cloudFileId?: string }
): Promise<PdfDocument> {
  const assignFresh = opts?.assignFreshIds ?? true;
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const bgMap = new Map<string, SerializedImportedPageBg>();
  for (const bg of payload.importedPageBgs || []) {
    if (bg?.pageId) bgMap.set(bg.pageId, bg);
  }

  const nextPages: PdfPage[] = [];
  for (let i = 0; i < (payload.doc.pages || []).length; i++) {
    const srcPage = payload.doc.pages[i];
    const oldPageId = srcPage.id;
    const newPageId = assignFresh ? `page_cloud_${i + 1}_${suffix}` : oldPageId;

    const restoredPage: PdfPage = {
      ...srcPage,
      id: newPageId,
      textBlocks: (srcPage.textBlocks || []).map((b) => ({ ...b })),
      qrCodes: (srcPage.qrCodes || []).map((q) => ({ ...q, pageIndex: i })),
      overlays: (srcPage.overlays || []).map((o) => ({ ...o })),
    };

    const bgEntry = bgMap.get(oldPageId);
    if (restoredPage.isImportedPdf && bgEntry && bgEntry.fullDataUrl) {
      try {
        const [fullImg, cleanImg] = await Promise.all([
          loadImage(bgEntry.fullDataUrl),
          bgEntry.cleanDataUrl ? loadImage(bgEntry.cleanDataUrl) : Promise.resolve(null),
        ]);

        const logicalW = restoredPage.width || 794;
        const logicalH = restoredPage.height || 1123;
        const renderScale = bgEntry.renderScale || Math.max(1.5, fullImg.naturalWidth / logicalW);
        const canvasW = Math.max(1, Math.round(logicalW * renderScale));
        const canvasH = Math.max(1, Math.round(logicalH * renderScale));

        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = canvasW;
        fullCanvas.height = canvasH;
        const fCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
        if (fCtx) {
          fCtx.fillStyle = '#ffffff';
          fCtx.fillRect(0, 0, canvasW, canvasH);
          fCtx.imageSmoothingEnabled = true;
          fCtx.imageSmoothingQuality = 'high';
          fCtx.drawImage(fullImg, 0, 0, canvasW, canvasH);
        }

        const cleanBgCanvas = document.createElement('canvas');
        cleanBgCanvas.width = canvasW;
        cleanBgCanvas.height = canvasH;
        const cCtx = cleanBgCanvas.getContext('2d', { willReadFrequently: true });
        if (cCtx) {
          cCtx.fillStyle = '#ffffff';
          cCtx.fillRect(0, 0, canvasW, canvasH);
          cCtx.imageSmoothingEnabled = true;
          cCtx.imageSmoothingQuality = 'high';
          cCtx.drawImage(cleanImg || fullImg, 0, 0, canvasW, canvasH);
        }

        const displayCanvas = document.createElement('canvas');
        displayCanvas.width = canvasW;
        displayCanvas.height = canvasH;

        pdfCanvasStore[newPageId] = {
          fullCanvas,
          cleanBgCanvas,
          displayCanvas,
          renderScale,
        };
        redrawImportedPageCanvas(restoredPage, null);
      } catch {
        // Fallback smoothly if background decode fails
      }
    }

    nextPages.push(restoredPage);
  }

  return {
    ...payload.doc,
    id: assignFresh ? `doc_cloud_${suffix}` : payload.doc.id,
    cloudFileId: opts?.cloudFileId ?? payload.doc.cloudFileId,
    detectedFonts: (payload.doc.detectedFonts || []).map((f) => ({ ...f })),
    pages: nextPages,
  };
}

export function serializeWorkspaceSession(params: {
  docs: PdfDocument[];
  activeDocId: string;
  currentPage: number;
  zoom: number;
  viewMode: 'continuous' | 'single';
}): SerializedWorkspaceSession {
  const totalPagesAll = params.docs.reduce((sum, d) => sum + d.pages.length, 0);
  const maxBgDim = totalPagesAll > 8 ? 960 : totalPagesAll > 4 ? 1150 : 1320;
  const bgQuality = totalPagesAll > 8 ? 0.68 : totalPagesAll > 4 ? 0.76 : 0.84;

  return {
    version: 1,
    savedAt: new Date().toISOString(),
    activeDocId: params.activeDocId,
    currentPage: params.currentPage,
    zoom: params.zoom,
    viewMode: params.viewMode,
    docs: params.docs.map((d) => serializeDocumentPayload(d, { maxBgDim, bgQuality })),
  };
}

export async function rehydrateWorkspaceSession(session: SerializedWorkspaceSession): Promise<{
  docs: PdfDocument[];
  activeDocId: string;
  currentPage: number;
  zoom: number;
  viewMode: 'continuous' | 'single';
}> {
  const docs: PdfDocument[] = [];
  const idMap = new Map<string, string>();

  for (const docPayload of session.docs || []) {
    const restored = await rehydrateDocumentPayload(docPayload, { assignFreshIds: true });
    idMap.set(docPayload.doc.id, restored.id);
    docs.push(restored);
  }

  const mappedActiveId = idMap.get(session.activeDocId) || docs[0]?.id || '';
  return {
    docs,
    activeDocId: mappedActiveId,
    currentPage: Math.max(1, session.currentPage || 1),
    zoom: Math.max(40, Math.min(200, session.zoom || 100)),
    viewMode: session.viewMode === 'single' ? 'single' : 'continuous',
  };
}

export function buildDocumentThumbnail(doc: PdfDocument): string {
  const firstPage = doc.pages[0];
  if (!firstPage) return '';

  const canvas = document.createElement('canvas');
  canvas.width = 220;
  canvas.height = Math.max(120, Math.round(((firstPage.height || 1123) / (firstPage.width || 794)) * 220));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (firstPage.isImportedPdf && pdfCanvasStore[firstPage.id]?.displayCanvas) {
    ctx.drawImage(pdfCanvasStore[firstPage.id].displayCanvas, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  }

  // Minimal clean document thumbnail preview for HTML pages
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(14, 14, canvas.width - 28, canvas.height - 28);
  ctx.fillStyle = '#f36f21';
  ctx.fillRect(22, 24, 68, 5);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(22, 36, canvas.width - 44, 10);
  ctx.fillRect(22, 50, 90, 10);
  ctx.fillStyle = '#cbd5e1';
  for (let y = 74; y < canvas.height - 36; y += 12) {
    ctx.fillRect(22, y, canvas.width - 44 - ((y * 7) % 38), 5);
  }
  return canvas.toDataURL('image/jpeg', 0.72);
}

// Lightweight IndexedDB storage for local browser "Simpan Sesi"
const IDB_NAME = 'purrpdf_local_db';
const IDB_STORE = 'sessions';
const IDB_KEY = 'workspace_latest';
export const HAS_LOCAL_SESSION_FLAG = 'purrpdf_has_local_session_v1';

function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWorkspaceToLocalIdb(session: SerializedWorkspaceSession): Promise<void> {
  const db = await openLocalDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(JSON.stringify(session), IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  try {
    localStorage.setItem(HAS_LOCAL_SESSION_FLAG, '1');
  } catch {
    // Ignore storage quota warnings
  }
}

export async function loadWorkspaceFromLocalIdb(): Promise<SerializedWorkspaceSession | null> {
  try {
    if (localStorage.getItem(HAS_LOCAL_SESSION_FLAG) !== '1') return null;
  } catch {
    return null;
  }
  try {
    const db = await openLocalDb();
    const raw = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SerializedWorkspaceSession;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.docs) && parsed.docs.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}
