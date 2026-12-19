import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Columns2, FileText, FolderOpen, Info, Plus, QrCode, Type, UploadCloud, X } from 'lucide-react';
import type {
  CropRect,
  CustomStampConfig,
  DetectedFontInfo,
  DetectedQrCode,
  EraseMode,
  ExportOptions,
  HeaderFooterConfig,
  LeftSidebarTab,
  OverlayItem,
  PdfDocument,
  PdfMetadataConfig,
  PdfPage,
  PdfSecurityConfig,
  PdfTextBlock,
  ProgressState,
  RibbonTab,
  SavedCustomStamp,
  ShapeKind,
  StampLabel,
  ToastItem,
  ToolProps,
  ToolType,
  WatermarkConfig,
} from './types/pdf';
import {
  createBlankPageHtml,
  createDefaultMetadata,
  createDefaultSecurity,
  createInitialSampleDocument,
} from './data/sampleDocument';
import {
  cropImportedPageInStore,
  importPdfFileToDocument,
  pdfCanvasStore,
  rescanPageQrCodes,
} from './utils/pdfImporter';
import {
  exportDocumentToBase64,
  exportDocumentWithOptions,
  exportPageCropToImage,
  parsePageRange,
} from './utils/pdfExporter';
import { classifyQrKind, generateQrDataUrl } from './utils/qrScanner';
import type {
  AppUser,
  AppViewRoute,
  CloudPdfFile,
  CloudSessionItem,
  FeatureFlag,
  InfoPageKey,
  PlanPackage,
  PlanSettings,
  SharedPdfFile,
  SiteBranding,
  SiteSeoAdsSettings,
} from './types/account';
import {
  buildDocumentThumbnail,
  loadWorkspaceFromLocalIdb,
  rehydrateDocumentPayload,
  rehydrateWorkspaceSession,
  saveWorkspaceToLocalIdb,
  serializeDocumentPayload,
  serializeWorkspaceSession,
  type SerializedDocumentPayload,
  type SerializedWorkspaceSession,
} from './utils/sessionSerializer';
import {
  apiClient,
  ApiError,
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_PLAN_PACKAGES,
  DEFAULT_PLAN_SETTINGS,
  DEFAULT_SITE_BRANDING,
  DEFAULT_SITE_SEO_ADS,
  formatUnlockDurationText,
} from './utils/apiClient';
import { syncHeadWithBrandingAndSeo } from './utils/seoHeadSync';
import { HeaderBar } from './components/HeaderBar';
import { RibbonBar } from './components/RibbonBar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { PageCanvas } from './components/PageCanvas';
import { FloatingTextToolbar } from './components/FloatingTextToolbar';
import { FindReplacePanel } from './components/FindReplacePanel';
import { MobileZoomBar, StatusBar } from './components/StatusBar';
import {
  HeaderFooterModal,
  ProgressModal,
  QrGeneratorModal,
  SignatureModal,
  TextExtractorModal,
  WatermarkModal,
  type ExtractedTextBatchEdit,
} from './components/Modals';
import {
  ExportModal,
  MergePdfModal,
  SecurityMetadataModal,
  SplitPdfModal,
  type MergeQueueItem,
} from './components/WorkspaceModals';
import { CompressPdfModal } from './components/CompressPdfModal';
import { CameraScannerModal } from './components/CameraScannerModal';
import { CustomStampModal } from './components/CustomStampModal';
import {
  getDefaultOverlaySizeForStamp,
  loadSavedCustomStamps,
  persistSavedCustomStamps,
} from './utils/customStampRenderer';
import { PageFilterModal } from './components/PageFilterModal';
import { isDefaultPageFilter } from './utils/pageFilters';
import type { PageFilterConfig } from './types/pdf';
import { AuthModal } from './components/AuthModal';
import { PremiumVoucherModal } from './components/PremiumVoucherModal';
import { CloudSaveModal } from './components/CloudSaveModal';
import { CloudSessionModal } from './components/CloudSessionModal';
import { UserDashboard } from './components/UserDashboard';
import { AdminPanel } from './components/AdminPanel';
import { ShareViewer } from './components/ShareViewer';
import { FreeAdBanner } from './components/FreeAdBanner';
import { RewardedAdDownloadModal } from './components/RewardedAdDownloadModal';
import { INFO_PAGE_META, InfoPagesView } from './components/InfoPagesView';

function parseRouteFromPath(pathname: string): AppViewRoute {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (clean === '/dashboard') return { view: 'dashboard' };
  if (clean === '/admin') return { view: 'admin' };
  if (clean === '/tos' || clean === '/terms' || clean === '/syarat-ketentuan') {
    return { view: 'info', page: 'tos' };
  }
  if (clean === '/privacy' || clean === '/privacy-policy' || clean === '/kebijakan-privasi') {
    return { view: 'info', page: 'privacy' };
  }
  if (clean === '/faq' || clean === '/bantuan') {
    return { view: 'info', page: 'faq' };
  }
  if (clean === '/contact' || clean === '/kontak' || clean === '/hubungi-kami') {
    return { view: 'info', page: 'contact' };
  }
  if (clean === '/about' || clean === '/tentang') {
    return { view: 'info', page: 'about' };
  }
  if (clean === '/disclaimer') {
    return { view: 'info', page: 'disclaimer' };
  }
  const rawClean = pathname.replace(/\/+$/, '') || '/';
  const shareMatch = rawClean.match(/^\/share\/([^/]+)$/);
  if (shareMatch) {
    let token = shareMatch[1];
    try {
      token = decodeURIComponent(shareMatch[1]);
    } catch {
      // Keep raw token if percent-encoding is malformed
    }
    return { view: 'share', token };
  }
  return { view: 'editor' };
}

function base64ToPdfFile(base64: string, fileName: string): File {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const safeName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  return new File([bytes], safeName, { type: 'application/pdf' });
}

const STORAGE_SIGS_KEY = 'pdf-studio-pro-signatures';
const STORAGE_THEME_KEY = 'pdf-studio-pro-theme';
const STORAGE_AD_UNLOCKS_KEY = 'purrpdf_ad_feature_unlocks_v1';
const STORAGE_CLOUD_AUTOSAVE_KEY = 'purrpdf_cloud_autosave_v1';
const STORAGE_CLOUD_AUTOLOAD_KEY = 'purrpdf_cloud_autoload_v1';
const CLOUD_AUTOSAVE_INTERVAL_MS = 120_000;

function loadStoredCloudAutoSave(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_CLOUD_AUTOSAVE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

function loadStoredCloudAutoLoad(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_CLOUD_AUTOLOAD_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

function parseCloudTimestampMs(raw?: string): number {
  if (!raw) return 0;
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : 0;
}

function loadStoredAdUnlocks(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_AD_UNLOCKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > now) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

const TOOL_LABELS: Record<ToolType, string> = {
  hand: 'Hand Tool (Geser)',
  select: 'Select Text',
  edit: 'Edit Text',
  addText: 'Add Text Box (Klik Halaman)',
  highlight: 'Highlight Stabilo',
  draw: 'Freehand Pen',
  note: 'Sticky Note (Klik Halaman)',
  stamp: 'Stempel (Klik Halaman)',
  shape: 'Bentuk (Klik Halaman)',
  signature: 'Tanda Tangan (Klik Halaman)',
  redact: 'Redact / Sensor (Tarik Kotak)',
  qrcode: 'Tempel QR Code (Klik Halaman)',
  crop: 'Crop / Potong Area Halaman',
};

function getInitialZoom(): number {
  if (typeof window === 'undefined') return 95;
  if (window.innerWidth < 860) {
    return Math.max(45, Math.min(95, Math.floor(((window.innerWidth - 28) / 794) * 100)));
  }
  return 95;
}

function loadSavedSignatures(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_SIGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadInitialDarkMode(): boolean {
  try {
    return localStorage.getItem(STORAGE_THEME_KEY) === 'dark';
  } catch {
    return false;
  }
}

function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const dst = document.createElement('canvas');
  dst.width = src.width;
  dst.height = src.height;
  dst.getContext('2d')?.drawImage(src, 0, 0);
  return dst;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripHtmlToText(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.innerText || div.textContent || '';
}

export default function App() {
  const [documents, setDocuments] = useState<PdfDocument[]>(() => [createInitialSampleDocument()]);
  const [activeDocId, setActiveDocId] = useState<string>('doc-1');
  const [activeRibbon, setActiveRibbon] = useState<RibbonTab>('home');
  const [activeTool, setActiveTool] = useState<ToolType>('edit');
  const [activeStamp, setActiveStamp] = useState<StampLabel>('APPROVED');
  const [activeShape, setActiveShape] = useState<ShapeKind>('rect');
  const [pendingSignatureData, setPendingSignatureData] = useState<string | null>(null);
  const [pendingQrDataUrl, setPendingQrDataUrl] = useState<string | null>(null);
  const [savedSignatures, setSavedSignatures] = useState<string[]>(loadSavedSignatures);
  const [savedCustomStamps, setSavedCustomStamps] = useState<SavedCustomStamp[]>(loadSavedCustomStamps);
  const [customStampModalOpen, setCustomStampModalOpen] = useState<boolean>(false);
  const [editingCustomStamp, setEditingCustomStamp] = useState<{
    pageIndex: number;
    itemId: string;
    config: CustomStampConfig;
  } | null>(null);

  const [zoom, setZoom] = useState<number>(getInitialZoom);
  const [viewMode, setViewMode] = useState<'continuous' | 'single'>('continuous');
  const [darkMode, setDarkMode] = useState<boolean>(loadInitialDarkMode);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [leftTab, setLeftTab] = useState<LeftSidebarTab>('thumbnails');
  const [rightSidebarOpen, setRightSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1200 : true
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [highlightedFontId, setHighlightedFontId] = useState<string | null>(null);
  const [selectedQrRef, setSelectedQrRef] = useState<{ pageIndex: number; qrId: string } | null>(null);
  const [showQrOverlays, setShowQrOverlays] = useState<boolean>(true);

  const [toolProps, setToolProps] = useState<ToolProps>({
    fontFamily: `'Arimo', 'Helvetica Neue', Arial, Helvetica, sans-serif`,
    fontSize: 14,
    textColor: '#1e293b',
    bgHighlight: '#fef08a',
    strokeColor: '#ef4444',
    strokeWidth: 3,
    highlightColor: '#fde047',
    opacity: 0.45,
  });

  // Active focused editable element & floating toolbar
  const activeEditableElRef = useRef<HTMLElement | null>(null);
  const [activePdfBlockRef, setActivePdfBlockRef] = useState<{ pageIndex: number; blockId: string } | null>(null);
  const [floatingToolbarVisible, setFloatingToolbarVisible] = useState<boolean>(false);
  const [floatingToolbarPos, setFloatingToolbarPos] = useState<{ left: number; top: number }>({ left: 100, top: 100 });

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<PdfDocument[][]>([]);
  const [redoStack, setRedoStack] = useState<PdfDocument[][]>([]);
  const lastUndoPushRef = useRef<number>(0);

  // Find & Replace
  const [findOpen, setFindOpen] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>('');
  const [replaceText, setReplaceText] = useState<string>('');
  const [findMatches, setFindMatches] = useState<HTMLElement[]>([]);
  const [findIndex, setFindIndex] = useState<number>(-1);

  // Modals & notifications
  const [sigModalOpen, setSigModalOpen] = useState<boolean>(false);
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [watermarkModalOpen, setWatermarkModalOpen] = useState<boolean>(false);
  const [headerFooterModalOpen, setHeaderFooterModalOpen] = useState<boolean>(false);
  const [textExtractorOpen, setTextExtractorOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [compressModalOpen, setCompressModalOpen] = useState<boolean>(false);
  const [scannerModalOpen, setScannerModalOpen] = useState<boolean>(false);
  const [pageFilterModalOpen, setPageFilterModalOpen] = useState<boolean>(false);
  const [mergeModalOpen, setMergeModalOpen] = useState<boolean>(false);
  const [splitModalOpen, setSplitModalOpen] = useState<boolean>(false);
  const [securityModalOpen, setSecurityModalOpen] = useState<boolean>(false);
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [compareSplit, setCompareSplit] = useState<number>(50);
  const [progress, setProgress] = useState<ProgressState>({
    visible: false,
    title: '',
    subtitle: '',
    percent: 0,
    status: '',
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [saveStatusText, setSaveStatusText] = useState<string>('Siap — Kalibrasi Font 100% & Deteksi QR Aktif');
  const [dragOver, setDragOver] = useState<boolean>(false);

  // Account, Plan, Feature Flags, Voucher & SPA Routing state
  const [route, setRoute] = useState<AppViewRoute>(() =>
    typeof window !== 'undefined' ? parseRouteFromPath(window.location.pathname) : { view: 'editor' }
  );
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [bootstrapLoading, setBootstrapLoading] = useState<boolean>(true);
  const [features, setFeatures] = useState<FeatureFlag[]>(DEFAULT_FEATURE_FLAGS);
  const [planSettings, setPlanSettings] = useState<PlanSettings>(DEFAULT_PLAN_SETTINGS);
  const [planPackages, setPlanPackages] = useState<PlanPackage[]>(DEFAULT_PLAN_PACKAGES);
  const [branding, setBranding] = useState<SiteBranding>(DEFAULT_SITE_BRANDING);
  const [seoAds, setSeoAds] = useState<SiteSeoAdsSettings>(DEFAULT_SITE_SEO_ADS);
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState<boolean>(false);
  const [emailDeliveryConfigured, setEmailDeliveryConfigured] = useState<boolean>(true);

  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register'>('login');
  const [premiumModalOpen, setPremiumModalOpen] = useState<boolean>(false);
  const [blockedFeatureKey, setBlockedFeatureKey] = useState<string | null>(null);

  const [cloudSaveModalOpen, setCloudSaveModalOpen] = useState<boolean>(false);
  const [cloudSaveDefaultPublic, setCloudSaveDefaultPublic] = useState<boolean>(false);
  const [cloudSaving, setCloudSaving] = useState<boolean>(false);
  const [cloudSavedFile, setCloudSavedFile] = useState<CloudPdfFile | null>(null);
  const [cloudSaveError, setCloudSaveError] = useState<string | null>(null);

  const [cloudSessionModalOpen, setCloudSessionModalOpen] = useState<boolean>(false);
  const [cloudSessions, setCloudSessions] = useState<CloudSessionItem[]>([]);
  const [cloudSessionsLoading, setCloudSessionsLoading] = useState<boolean>(false);
  const [cloudSessionSaving, setCloudSessionSaving] = useState<boolean>(false);
  const [cloudSessionRestoringId, setCloudSessionRestoringId] = useState<string | null>(null);
  const [cloudSessionError, setCloudSessionError] = useState<string | null>(null);
  const [activeCloudSessionId, setActiveCloudSessionId] = useState<string | null>(null);
  const [cloudAutoSaveEnabled, setCloudAutoSaveEnabled] = useState<boolean>(loadStoredCloudAutoSave);
  const [cloudAutoLoadEnabled, setCloudAutoLoadEnabled] = useState<boolean>(loadStoredCloudAutoLoad);
  const [cloudSessionStatus, setCloudSessionStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [cloudSaveStatus, setCloudSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [cloudNextAutoSaveAt, setCloudNextAutoSaveAt] = useState<number | null>(null);
  const [cloudLastAutoSavedAt, setCloudLastAutoSavedAt] = useState<number | null>(null);
  const [cloudLastSessionMsg, setCloudLastSessionMsg] = useState<string | null>(null);
  const [hasUnsavedCloudChanges, setHasUnsavedCloudChanges] = useState<boolean>(false);
  const [pendingAdDownload, setPendingAdDownload] = useState<{
    fileName: string;
    proceed: () => void;
  } | null>(null);
  const [featureUnlocks, setFeatureUnlocks] = useState<Record<string, number>>(loadStoredAdUnlocks);
  const [pendingAdFeatureUnlock, setPendingAdFeatureUnlock] = useState<FeatureFlag | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [singleNavMeta, setSingleNavMeta] = useState<{
    docId: string;
    page: number;
    viewMode: 'continuous' | 'single';
    dir: 'next' | 'prev' | 'fade';
  }>({
    docId: activeDocId,
    page: currentPage,
    viewMode,
    dir: 'fade',
  });

  if (
    singleNavMeta.docId !== activeDocId ||
    singleNavMeta.page !== currentPage ||
    singleNavMeta.viewMode !== viewMode
  ) {
    const nextDir: 'next' | 'prev' | 'fade' =
      singleNavMeta.docId !== activeDocId || singleNavMeta.viewMode !== 'single' || viewMode !== 'single'
        ? 'fade'
        : currentPage > singleNavMeta.page
          ? 'next'
          : 'prev';
    setSingleNavMeta({
      docId: activeDocId,
      page: currentPage,
      viewMode,
      dir: nextDir,
    });
  }

  // Refs
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const pagesContainerRef = useRef<HTMLDivElement | null>(null);
  const pinchHudRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef<number>(zoom);
  const pendingZoomAnchorRef = useRef<{
    pageElId: string;
    normX: number;
    normY: number;
    screenX: number;
    screenY: number;
  } | null>(null);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);
  const imgFileInputRef = useRef<HTMLInputElement | null>(null);
  const panStateRef = useRef({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const dragDepthRef = useRef<number>(0);
  const hasMountedDocsRef = useRef<boolean>(false);
  const skipNextDirtyRef = useRef<boolean>(false);
  const autoSaveBusyRef = useRef<boolean>(false);
  const changeVersionRef = useRef<number>(0);
  const lastSavedVersionRef = useRef<number>(0);
  const cloudSaveStatusTimerRef = useRef<number | null>(null);
  const cloudSessionStatusTimerRef = useRef<number | null>(null);
  const localSavedAtRef = useRef<number>(0);
  const cloudAutoLoadAttemptedUserIdRef = useRef<string | null>(null);

  zoomRef.current = zoom;

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) || documents[0],
    [documents, activeDocId]
  );

  const activePdfBlockObj = useMemo(() => {
    if (!activePdfBlockRef || !activeDoc) return null;
    const page = activeDoc.pages[activePdfBlockRef.pageIndex];
    if (!page) return null;
    const block = page.textBlocks.find((b) => b.id === activePdfBlockRef.blockId);
    if (!block) return null;
    return { pageIndex: activePdfBlockRef.pageIndex, block };
  }, [activeDoc, activePdfBlockRef]);

  const selectedQrObj = useMemo(() => {
    if (!selectedQrRef || !activeDoc) return null;
    const page = activeDoc.pages[selectedQrRef.pageIndex];
    if (!page) return null;
    const qr = (page.qrCodes || []).find((q) => q.id === selectedQrRef.qrId);
    if (!qr) return null;
    return { pageIndex: selectedQrRef.pageIndex, qr };
  }, [activeDoc, selectedQrRef]);

  const totalQrCount = useMemo(() => {
    if (!activeDoc) return 0;
    return activeDoc.pages.reduce((sum, p) => sum + (p.qrCodes?.length || 0), 0);
  }, [activeDoc]);

  const wordCount = useMemo(() => {
    if (!activeDoc) return 0;
    let total = 0;
    for (const p of activeDoc.pages) {
      if (p.isImportedPdf) {
        for (const b of p.textBlocks) {
          if (!b.deleted && b.text.trim()) {
            total += b.text.trim().split(/\s+/).length;
          }
        }
      } else if (p.html) {
        const plain = stripHtmlToText(p.html).trim();
        if (plain) total += plain.split(/\s+/).length;
      }
      for (const ov of p.overlays) {
        if (ov.text?.trim()) total += ov.text.trim().split(/\s+/).length;
      }
    }
    return total;
  }, [activeDoc]);

  const addToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Auto-restore locally saved workspace session once on mount if user previously saved it
  const localRestoreAttemptedRef = useRef(false);
  useEffect(() => {
    if (localRestoreAttemptedRef.current) return;
    localRestoreAttemptedRef.current = true;
    if (!loadStoredCloudAutoLoad()) return;
    void (async () => {
      const saved = await loadWorkspaceFromLocalIdb();
      if (!saved) return;
      if (changeVersionRef.current > 0) return;
      try {
        const restored = await rehydrateWorkspaceSession(saved);
        if (restored.docs.length > 0 && changeVersionRef.current === 0) {
          localSavedAtRef.current = typeof saved.savedAt === 'number' ? saved.savedAt : Date.parse(String(saved.savedAt)) || 0;
          skipNextDirtyRef.current = true;
          setDocuments(restored.docs);
          setActiveDocId(restored.activeDocId);
          setCurrentPage(restored.currentPage);
          setZoom(restored.zoom);
          setViewMode(restored.viewMode);
          setSaveStatusText(`Sesi dipulihkan (${new Date(saved.savedAt).toLocaleTimeString('id-ID')})`);
        }
      } catch {
        // Keep default document if local session payload is incompatible
      }
    })();
  }, []);

  // Sync dark mode class & storage
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [darkMode]);

  // SPA navigation helper & browser popstate sync
  const navigateTo = useCallback((path: string) => {
    const nextRoute = parseRouteFromPath(path);
    setRoute(nextRoute);
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Load account session, feature flags, and plan settings from Cloudflare Worker D1
  const refreshBootstrap = useCallback(async (): Promise<AppUser | null> => {
    try {
      const data = await apiClient.getBootstrap();
      setCurrentUser(data.user || null);
      if (Array.isArray(data.features) && data.features.length > 0) {
        setFeatures(data.features);
      }
      if (data.planSettings) {
        setPlanSettings(data.planSettings);
      }
      if (Array.isArray(data.planPackages) && data.planPackages.length > 0) {
        setPlanPackages(data.planPackages);
      }
      if (data.branding) {
        setBranding(data.branding);
      }
      if (data.seoAds) {
        setSeoAds(data.seoAds);
      }
      if (data.featureUnlocks && typeof data.featureUnlocks === 'object') {
        const now = Date.now();
        setFeatureUnlocks((prev) => {
          const merged: Record<string, number> = {};
          for (const [k, v] of Object.entries(prev)) {
            if (typeof v === 'number' && v > now) merged[k] = v;
          }
          for (const [k, v] of Object.entries(data.featureUnlocks || {})) {
            if (typeof v === 'number' && v > now) {
              merged[k] = Math.max(merged[k] || 0, v);
            }
          }
          return merged;
        });
      }
      setGoogleOAuthConfigured(Boolean(data.googleOAuthConfigured));
      setEmailDeliveryConfigured(Boolean(data.emailDeliveryConfigured));
      return data.user || null;
    } catch {
      // Offline / local Vite preview fallback keeps defaults active
      return null;
    }
  }, []);

  const isUserPremiumOrAdmin = Boolean(
    currentUser && (currentUser.role === 'admin' || currentUser.plan === 'premium')
  );
  const adFreeFlag = features.find((f) => f.featureKey === 'ad_free');
  const isAdFreeUnlockedViaAd = Boolean(
    adFreeFlag?.unlockableViaAd && (featureUnlocks.ad_free || 0) > nowMs
  );
  const isPremiumAdFree = Boolean(seoAds.premiumAdFreeEnabled && (isUserPremiumOrAdmin || isAdFreeUnlockedViaAd));
  const needsRewardedAdForDownload = Boolean(
    seoAds.rewardedVideoDownloadEnabled && !isUserPremiumOrAdmin && !isAdFreeUnlockedViaAd
  );

  // Persist ad-unlocked features in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AD_UNLOCKS_KEY, JSON.stringify(featureUnlocks));
    } catch {
      // Ignore storage quota errors
    }
  }, [featureUnlocks]);

  // Live 1-second countdown ticker when at least 1 ad-unlocked feature is active
  const hasActiveAdUnlock = useMemo(
    () => !isUserPremiumOrAdmin && Object.values(featureUnlocks).some((exp) => exp > nowMs),
    [isUserPremiumOrAdmin, featureUnlocks, nowMs]
  );

  useEffect(() => {
    if (!hasActiveAdUnlock) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveAdUnlock]);

  // Clean up expired ad unlocks and notify the user
  useEffect(() => {
    const expiredKeys = Object.entries(featureUnlocks)
      .filter(([, exp]) => exp <= nowMs)
      .map(([k]) => k);
    if (expiredKeys.length === 0) return;

    setFeatureUnlocks((prev) => {
      const next: Record<string, number> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (v > nowMs) next[k] = v;
      }
      return next;
    });

    for (const k of expiredKeys) {
      const feat = features.find((f) => f.featureKey === k);
      addToast(`Masa akses fitur "${feat?.label || k}" dari iklan telah berakhir.`, 'info');
    }
  }, [featureUnlocks, nowMs, features, addToast]);

  // Scroll workspace back to top on single-page switches for clean viewing
  useEffect(() => {
    if (viewMode === 'single' && workspaceRef.current) {
      workspaceRef.current.scrollTop = 0;
    }
  }, [viewMode, currentPage, activeDocId]);

  const activeAdUnlockList = useMemo(() => {
    const now = nowMs;
    return Object.entries(featureUnlocks)
      .filter(([, exp]) => exp > now)
      .map(([featureKey, expiresAt]) => {
        const flag = features.find((f) => f.featureKey === featureKey);
        return {
          featureKey,
          label: flag?.label || featureKey,
          expiresAt,
        };
      })
      .filter((item) => {
        const flag = features.find((f) => f.featureKey === item.featureKey);
        return !flag || (flag.enabled && flag.tier === 'premium' && Boolean(flag.unlockableViaAd));
      })
      .sort((a, b) => a.expiresAt - b.expiresAt);
  }, [featureUnlocks, features, nowMs]);

  const handleCompleteAdFeatureUnlock = useCallback(async () => {
    const target = pendingAdFeatureUnlock;
    if (!target) return;
    setPendingAdFeatureUnlock(null);

    const fallbackMins = Math.max(1, Math.min(10080, Math.round(Number(target.adUnlockMinutes ?? 60) || 60)));
    let expiresAt = Date.now() + fallbackMins * 60_000;
    let durationMins = fallbackMins;

    try {
      const res = await apiClient.unlockFeatureViaAd(target.featureKey);
      if (typeof res.expiresAt === 'number' && res.expiresAt > Date.now()) {
        expiresAt = res.expiresAt;
      }
      if (typeof res.durationMinutes === 'number' && res.durationMinutes > 0) {
        durationMins = res.durationMinutes;
      }
    } catch (err) {
      // Keep graceful local preview fallback if Worker API is unreachable in local Vite dev
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        addToast(err.message, 'error');
        return;
      }
    }

    setNowMs(Date.now());
    setFeatureUnlocks((prev) => ({
      ...prev,
      [target.featureKey]: expiresAt,
    }));
    addToast(
      `Fitur "${target.label}" terbuka selama ${formatUnlockDurationText(durationMins)}!`,
      'success'
    );
  }, [pendingAdFeatureUnlock, addToast]);

  const runWithRewardedAdGate = useCallback(
    (fileName: string, proceed: () => void) => {
      if (!needsRewardedAdForDownload) {
        proceed();
        return;
      }
      setPendingAdDownload({ fileName, proceed });
    },
    [needsRewardedAdForDownload]
  );

  // Sync browser tab title, favicon, SEO, Search Verifications, AdSense (FreeAds-aware), Meta/OG & Analytics
  useEffect(() => {
    syncHeadWithBrandingAndSeo(branding, seoAds, isPremiumAdFree);
    if (route.view === 'info') {
      const brandName = branding.siteName?.trim() || 'PurrPDF';
      document.title = `${INFO_PAGE_META[route.page].title} — ${brandName}`;
    }
  }, [branding, seoAds, isPremiumAdFree, route]);

  useEffect(() => {
    let active = true;
    const safetyTimer = window.setTimeout(() => {
      if (active) setBootstrapLoading(false);
    }, 6000);
    void refreshBootstrap().finally(() => {
      window.clearTimeout(safetyTimer);
      if (active) setBootstrapLoading(false);
    });
    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
    };
  }, [refreshBootstrap]);

  // Feature gating check (Free vs Premium, Ad-Unlocked & Admin feature toggle)
  const checkFeatureAccess = useCallback(
    (featureKey: string): boolean => {
      if (currentUser?.role === 'admin') return true;
      const flag = features.find((f) => f.featureKey === featureKey);
      if (!flag) return true;
      if (!flag.enabled) {
        addToast(`Fitur "${flag.label}" sedang dinonaktifkan oleh Admin.`, 'warning');
        return false;
      }
      if (flag.tier === 'premium' && currentUser?.plan !== 'premium') {
        const exp = featureUnlocks[featureKey] || 0;
        if (flag.unlockableViaAd && exp > Date.now()) {
          return true;
        }
        setBlockedFeatureKey(featureKey);
        setPremiumModalOpen(true);
        return false;
      }
      return true;
    },
    [currentUser, features, featureUnlocks, addToast]
  );

  const handleOpenAuthModal = useCallback((tab: 'login' | 'register' = 'login') => {
    setAuthInitialTab(tab);
    setAuthModalOpen(true);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await apiClient.logout();
    } catch {
      // Ignore network error on logout
    }
    setCurrentUser(null);
    setActiveCloudSessionId(null);
    setCloudSessions([]);
    setCloudSessionStatus('idle');
    setCloudSaveStatus('idle');
    setCloudNextAutoSaveAt(null);
    setCloudLastAutoSavedAt(null);
    setCloudLastSessionMsg(null);
    setHasUnsavedCloudChanges(false);
    lastSavedVersionRef.current = changeVersionRef.current;
    cloudAutoLoadAttemptedUserIdRef.current = null;
    if (route.view === 'admin') {
      navigateTo('/');
    }
    addToast('Anda telah keluar dari akun.', 'info');
  }, [route.view, navigateTo, addToast]);

  // Snapshot documents before mutating
  const pushUndoSnapshot = useCallback(
    (force = false) => {
      const now = Date.now();
      if (!force && now - lastUndoPushRef.current < 500) return;
      lastUndoPushRef.current = now;
      const snap = JSON.parse(JSON.stringify(documents)) as PdfDocument[];
      setUndoStack((prev) => [...prev.slice(-29), snap]);
      setRedoStack([]);
    },
    [documents]
  );

  const updateActiveDoc = useCallback(
    (updater: (doc: PdfDocument) => PdfDocument, recordUndo = false) => {
      if (recordUndo) pushUndoSnapshot(true);
      setDocuments((prev) => prev.map((d) => (d.id === activeDocId ? updater(d) : d)));
    },
    [activeDocId, pushUndoSnapshot]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-29), JSON.parse(JSON.stringify(documents)) as PdfDocument[]]);
      setDocuments(last);
      addToast('Perubahan dibatalkan (Undo)', 'info');
      return prev.slice(0, -1);
    });
  }, [documents, addToast]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-29), JSON.parse(JSON.stringify(documents)) as PdfDocument[]]);
      setDocuments(next);
      addToast('Perubahan dikembalikan (Redo)', 'info');
      return prev.slice(0, -1);
    });
  }, [documents, addToast]);

  // Fit Width & Fit Page helpers
  const computeFitWidth = useCallback(
    (pageOverride?: PdfPage) => {
      const ws = workspaceRef.current;
      const page = pageOverride || activeDoc?.pages[currentPage - 1];
      const pageW = page?.width || 794;
      const pad = window.innerWidth < 1024 ? 20 : 56;
      const avail = (ws ? ws.clientWidth : window.innerWidth) - pad;
      return Math.max(30, Math.min(220, Math.floor((avail / pageW) * 100)));
    },
    [activeDoc, currentPage]
  );

  const handleFitWidth = useCallback(() => {
    setZoom(computeFitWidth());
  }, [computeFitWidth]);

  const handleFitPage = useCallback(() => {
    const ws = workspaceRef.current;
    const page = activeDoc?.pages[currentPage - 1];
    const pageW = page?.width || 794;
    const pageH = page?.height || 1123;
    const availW = (ws ? ws.clientWidth : window.innerWidth) - 56;
    const availH = (ws ? ws.clientHeight : window.innerHeight - 160) - 56;
    const z = Math.floor(Math.min(availW / pageW, availH / pageH) * 100);
    setZoom(Math.max(30, Math.min(220, z)));
  }, [activeDoc, currentPage]);

  const handleGoToPage = useCallback(
    (num: number) => {
      if (!activeDoc) return;
      const target = Math.max(1, Math.min(activeDoc.pages.length, Number.isNaN(num) ? 1 : num));
      setCurrentPage(target);
      if (viewMode === 'continuous') {
        const el = document.getElementById(`page-shell-${target}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [activeDoc, viewMode]
  );

  // Handle PDF Import (includes Pixel-Calibrated Font Detection + Automatic QR Code Detection!)
  const handleImportPdfFile = useCallback(
    async (file: File) => {
      if (!file) return;
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        addToast('Format file harus .PDF', 'error');
        return;
      }

      setProgress({
        visible: true,
        title: 'Memindai Font 100% & QR Code PDF...',
        subtitle: file.name,
        percent: 5,
        status: 'Membuka struktur PDF...',
      });

      try {
        const importedDoc = await importPdfFileToDocument(file, (percent, status) => {
          setProgress((p) => ({ ...p, percent, status }));
        });

        setDocuments((prev) => [...prev, importedDoc]);
        setActiveDocId(importedDoc.id);
        setCurrentPage(1);
        setHighlightedFontId(null);
        setSelectedQrRef(null);
        setActivePdfBlockRef(null);
        setFloatingToolbarVisible(false);
        setActiveTool('edit');

        const qrFound = importedDoc.pages.reduce((sum, p) => sum + (p.qrCodes?.length || 0), 0);
        setSaveStatusText(
          `Aktif: ${file.name} (${importedDoc.detectedFonts.length} font terkunci${qrFound > 0 ? ` · ${qrFound} QR` : ''})`
        );

        const firstPage = importedDoc.pages[0];
        if (firstPage) {
          window.setTimeout(() => {
            setZoom(computeFitWidth(firstPage));
          }, 50);
        }

        const totalBlocks = importedDoc.pages.reduce((sum, p) => sum + p.textBlocks.length, 0);
        addToast(
          `Import ${importedDoc.pages.length} hal. selesai — ${importedDoc.detectedFonts.length} font (${totalBlocks} blok) terkalibrasi 100%${
            qrFound > 0 ? ` & ${qrFound} QR Code terdeteksi!` : '.'
          }`,
          'success'
        );
      } catch (err) {
        console.error(err);
        addToast('Gagal membaca file PDF. Pastikan file tidak terkunci password atau rusak.', 'error');
      } finally {
        setProgress((p) => ({ ...p, visible: false }));
      }
    },
    [addToast, computeFitWidth]
  );

  // On-demand QR Rescan across all pages of active document
  const handleScanQrCodes = useCallback(() => {
    if (!activeDoc) return;
    if (!checkFeatureAccess('qr_tools')) return;
    let totalFound = 0;
    const updatedPages = activeDoc.pages.map((p, idx) => {
      if (!p.isImportedPdf || !pdfCanvasStore[p.id]) {
        totalFound += p.qrCodes?.length || 0;
        return p;
      }
      const scanned = rescanPageQrCodes(p, idx);
      // Preserve any already-edited QR codes matching the same original data/coords
      const merged = scanned.map((sq) => {
        const existing = (p.qrCodes || []).find(
          (eq) => eq.origData === sq.origData && Math.hypot(eq.x - sq.x, eq.y - sq.y) < 18
        );
        return existing ? existing : sq;
      });
      totalFound += merged.length;
      return { ...p, qrCodes: merged };
    });

    updateActiveDoc((doc) => ({ ...doc, pages: updatedPages }), false);
    setShowQrOverlays(true);
    setLeftTab('qrcodes');
    setLeftSidebarOpen(true);

    if (totalFound > 0) {
      addToast(`${totalFound} QR Code terdeteksi pada dokumen! Klik QR untuk melihat, menyalin, atau menggantinya.`, 'success');
    } else {
      addToast('Tidak ditemukan QR Code pada halaman PDF ini. Anda dapat menyisipkan QR baru lewat "Tambah QR".', 'info');
    }
  }, [activeDoc, checkFeatureAccess, updateActiveDoc, addToast]);

  // Select a detected QR code -> scroll to it & open inspector
  const handleSelectQrCode = useCallback(
    (pageIndex: number, qr: DetectedQrCode) => {
      setSelectedQrRef({ pageIndex, qrId: qr.id });
      setActivePdfBlockRef(null);
      setFloatingToolbarVisible(false);
      setCurrentPage(pageIndex + 1);
      setShowQrOverlays(true);
      setRightSidebarOpen(true);
      if (window.innerWidth < 1024) setLeftSidebarOpen(false);
      window.setTimeout(() => {
        const el = document.getElementById(`qr-overlay-${qr.id}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    },
    []
  );

  const handleCopyQrData = useCallback(
    async (data: string) => {
      try {
        await navigator.clipboard.writeText(data);
        addToast('Isi QR Code berhasil disalin ke clipboard', 'success');
      } catch {
        addToast('Gagal menyalin otomatis. Silakan salin teks dari kotak QR.', 'error');
      }
    },
    [addToast]
  );

  const handleUpdateQrCodeData = useCallback(
    async (pageIndex: number, qrId: string, newData: string) => {
      const trimmed = newData.trim();
      if (!trimmed) {
        addToast('Isi QR Code tidak boleh kosong', 'warning');
        return;
      }
      try {
        const dataUrl = await generateQrDataUrl(trimmed, 600, '#0f172a', '#ffffff');
        updateActiveDoc(
          (doc) => ({
            ...doc,
            pages: doc.pages.map((p, idx) =>
              idx !== pageIndex
                ? p
                : {
                    ...p,
                    qrCodes: (p.qrCodes || []).map((q) =>
                      q.id !== qrId
                        ? q
                        : {
                            ...q,
                            data: trimmed,
                            kind: classifyQrKind(trimmed),
                            edited: true,
                            replacementDataUrl: dataUrl,
                          }
                    ),
                  }
            ),
          }),
          true
        );
        addToast('QR Code diperbarui tepat di posisi aslinya!', 'success');
      } catch {
        addToast('Gagal membuat QR Code pengganti', 'error');
      }
    },
    [updateActiveDoc, addToast]
  );

  const handleRevertQrCode = useCallback(
    (pageIndex: number, qrId: string) => {
      updateActiveDoc(
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p, idx) =>
            idx !== pageIndex
              ? p
              : {
                  ...p,
                  qrCodes: (p.qrCodes || []).map((q) =>
                    q.id !== qrId
                      ? q
                      : {
                          ...q,
                          data: q.origData,
                          kind: classifyQrKind(q.origData),
                          edited: false,
                          replacementDataUrl: null,
                        }
                  ),
                }
          ),
        }),
        true
      );
      addToast('QR Code dikembalikan 100% ke dokumen asli', 'success');
    },
    [updateActiveDoc, addToast]
  );

  // Toggle Before / After Comparison Mode
  const handleToggleCompareMode = useCallback(() => {
    if (!activeDoc) return;
    if (!compareMode && !checkFeatureAccess('compare_mode')) return;
    const hasImported = activeDoc.pages.some((p) => p.isImportedPdf && pdfCanvasStore[p.id]);
    if (!compareMode && !hasImported) {
      addToast('Mode Bandingkan Asli tersedia untuk dokumen PDF yang diimpor.', 'info');
      return;
    }
    setCompareMode((prev) => {
      const next = !prev;
      if (next) {
        setFloatingToolbarVisible(false);
        if (activeTool === 'crop') setActiveTool('edit');
        setCompareSplit(50);
      }
      return next;
    });
  }, [activeDoc, compareMode, activeTool, checkFeatureAccess, addToast]);

  // Apply Interactive Page Area Crop (100% lossless undo + exact font coordinate shift)
  const handleApplyCrop = useCallback(
    async (pageIndex: number, rect: CropRect) => {
      if (!activeDoc) return;
      const origPage = activeDoc.pages[pageIndex];
      if (!origPage) return;

      const newW = Math.max(48, Math.round(rect.width));
      const newH = Math.max(48, Math.round(rect.height));

      if (!origPage.isImportedPdf) {
        // For non-imported template pages, rasterize cleanly into an imported cropped page or resize canvas
        updateActiveDoc(
          (doc) => ({
            ...doc,
            pages: doc.pages.map((p, idx) =>
              idx !== pageIndex ? p : { ...p, width: newW, height: newH }
            ),
          }),
          true
        );
        setActiveTool('edit');
        addToast(`Ukuran halaman dipotong menjadi ${newW} × ${newH} px`, 'success');
        return;
      }

      const newPageId = `p-crop-${Date.now()}-${pageIndex}`;
      const { bgImage } = cropImportedPageInStore(origPage, newPageId, rect);

      // Crop annotation canvasData if present
      let nextCanvasData: string | null = null;
      if (origPage.canvasData) {
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = reject;
            im.src = origPage.canvasData!;
          });
          const c = document.createElement('canvas');
          c.width = newW;
          c.height = newH;
          c.getContext('2d')?.drawImage(img, rect.x, rect.y, newW, newH, 0, 0, newW, newH);
          nextCanvasData = c.toDataURL('image/png');
        } catch {
          nextCanvasData = null;
        }
      }

      // Shift textBlocks by (-rect.x, -rect.y) while keeping 100% original font properties intact
      const nextTextBlocks = origPage.textBlocks
        .filter((b) => {
          const bx2 = b.x + b.width;
          const by2 = b.y + b.height;
          return bx2 > rect.x + 2 && b.x < rect.x + newW - 2 && by2 > rect.y + 2 && b.y < rect.y + newH - 2;
        })
        .map((b) => ({
          ...b,
          x: Number((b.x - rect.x).toFixed(2)),
          y: Number((b.y - rect.y).toFixed(2)),
          origX: Number((b.origX - rect.x).toFixed(2)),
          origY: Number((b.origY - rect.y).toFixed(2)),
          eraseX: Number(((b.eraseX ?? b.origX) - rect.x).toFixed(2)),
          eraseY: Number(((b.eraseY ?? b.origY) - rect.y).toFixed(2)),
          baselineY: Number((b.baselineY - rect.y).toFixed(2)),
          origBaselineY: Number((b.origBaselineY - rect.y).toFixed(2)),
        }));

      const nextQrCodes = (origPage.qrCodes || [])
        .filter(
          (q) =>
            q.x + q.width > rect.x + 4 &&
            q.x < rect.x + newW - 4 &&
            q.y + q.height > rect.y + 4 &&
            q.y < rect.y + newH - 4
        )
        .map((q) => ({
          ...q,
          x: Number((q.x - rect.x).toFixed(2)),
          y: Number((q.y - rect.y).toFixed(2)),
        }));

      const nextOverlays = origPage.overlays
        .filter((o) => o.x + (o.width || 80) > rect.x && o.x < rect.x + newW && o.y + (o.height || 40) > rect.y && o.y < rect.y + newH)
        .map((o) => ({
          ...o,
          x: Math.round(o.x - rect.x),
          y: Math.round(o.y - rect.y),
        }));

      const croppedPage: PdfPage = {
        ...origPage,
        id: newPageId,
        width: newW,
        height: newH,
        bgImage,
        textBlocks: nextTextBlocks,
        qrCodes: nextQrCodes,
        overlays: nextOverlays,
        canvasData: nextCanvasData,
      };

      updateActiveDoc(
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p, idx) => (idx === pageIndex ? croppedPage : p)),
        }),
        true
      );
      setActiveTool('edit');
      setActivePdfBlockRef(null);
      setSelectedQrRef(null);
      window.setTimeout(() => {
        setZoom(computeFitWidth(croppedPage));
      }, 60);
      addToast(`Area halaman dipotong (${newW} × ${newH} px) — font & teks tetap 100% dapat diedit!`, 'success');
    },
    [activeDoc, updateActiveDoc, computeFitWidth, addToast]
  );

  const handleExportCropImage = useCallback(
    async (pageIndex: number, rect: CropRect) => {
      if (!activeDoc) return;
      try {
        const outName = await exportPageCropToImage(activeDoc, pageIndex, rect);
        addToast(`Potongan area disimpan sebagai "${outName}"`, 'success');
      } catch (err) {
        console.error(err);
        addToast('Gagal mengekspor area potongan ke PNG', 'error');
      }
    },
    [activeDoc, addToast]
  );

  // Handle Full Export with Options (PDF / PNG / JPG + Rename + Quality + Security/Metadata)
  const executeExportNow = useCallback(
    async (options: ExportOptions) => {
      if (!activeDoc) return;
      setFloatingToolbarVisible(false);

      const pageIndices =
        options.pageScope === 'all'
          ? activeDoc.pages.map((_, i) => i)
          : options.pageScope === 'current'
            ? [options.currentPageIndex]
            : parsePageRange(options.customRange, activeDoc.pages.length);

      if (pageIndices.length === 0) {
        addToast('Rentang halaman tidak valid.', 'warning');
        return;
      }

      // Sync renamed filename onto the active document tab when exporting PDF
      const cleanName = options.fileName.trim();
      const targetDoc: PdfDocument =
        cleanName && options.format === 'pdf'
          ? { ...activeDoc, name: cleanName.toLowerCase().endsWith('.pdf') ? cleanName : `${cleanName}.pdf` }
          : activeDoc;

      if (cleanName && options.format === 'pdf' && targetDoc.name !== activeDoc.name) {
        updateActiveDoc((d) => ({ ...d, name: targetDoc.name }), false);
      }

      setProgress({
        visible: true,
        title: `Mengekspor ${options.format.toUpperCase()}...`,
        subtitle: cleanName || activeDoc.name,
        percent: 5,
        status: 'Menyiapkan mesin ekspor presisi tinggi...',
      });

      try {
        const res = await exportDocumentWithOptions(
          targetDoc,
          {
            fileName: cleanName || targetDoc.name,
            format: options.format,
            quality: options.quality,
            pageIndices,
            applySecurityAndMetadata: options.applySecurityAndMetadata,
          },
          (percent, status) => {
            setProgress((p) => ({ ...p, percent, status }));
          }
        );

        const label =
          res.exportedFiles.length === 1
            ? res.exportedFiles[0]
            : `${res.exportedFiles.length} file ${options.format.toUpperCase()}`;
        setSaveStatusText(`Diekspor: ${label} (${new Date().toLocaleTimeString('id-ID')})`);

        const lockedNote =
          options.format === 'pdf' &&
          options.applySecurityAndMetadata &&
          targetDoc.security?.enabled &&
          (targetDoc.security.userPassword || targetDoc.security.ownerPassword)
            ? ' (terenkripsi password)'
            : '';

        addToast(`Berhasil mengunduh ${label}${lockedNote}!`, 'success');
      } catch (err) {
        console.error(err);
        addToast('Gagal mengekspor dokumen. Silakan coba lagi.', 'error');
      } finally {
        setProgress((p) => ({ ...p, visible: false }));
      }
    },
    [activeDoc, updateActiveDoc, addToast]
  );

  const handleExecuteExport = useCallback(
    async (options: ExportOptions) => {
      if (!activeDoc) return;
      const exportFeatKey = options.format === 'pdf' ? 'export_pdf' : 'export_image';
      if (!checkFeatureAccess(exportFeatKey)) return;
      setExportModalOpen(false);

      if (options.format === 'pdf') {
        const targetLabel = options.fileName.trim() || activeDoc.name;
        runWithRewardedAdGate(targetLabel, () => {
          void executeExportNow(options);
        });
        return;
      }

      await executeExportNow(options);
    },
    [activeDoc, checkFeatureAccess, runWithRewardedAdGate, executeExportNow]
  );

  // Merge PDFs (external files and/or existing open tabs)
  const handleMergePdfs = useCallback(
    async (items: MergeQueueItem[], insertPosition: 'end' | 'afterCurrent') => {
      if (!activeDoc || items.length === 0) return;
      setMergeModalOpen(false);
      setProgress({
        visible: true,
        title: 'Menggabungkan Dokumen PDF...',
        subtitle: `${items.length} sumber PDF`,
        percent: 8,
        status: 'Memproses halaman & kalibrasi font 100%...',
      });

      try {
        const pagesToInsert: PdfPage[] = [];
        const fontsToAdd: DetectedFontInfo[] = [];

        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const basePct = Math.round(10 + (idx / items.length) * 80);

          if (item.source === 'file') {
            const imported = await importPdfFileToDocument(item.file, (subPct, status) => {
              setProgress((p) => ({
                ...p,
                percent: Math.min(95, Math.round(basePct + (subPct / 100) * (80 / items.length))),
                status: `[${idx + 1}/${items.length}] ${status}`,
              }));
            });
            pagesToInsert.push(...imported.pages);
            fontsToAdd.push(...imported.detectedFonts);
          } else {
            const srcDoc = documents.find((d) => d.id === item.docId);
            if (!srcDoc) continue;
            srcDoc.pages.forEach((origPage, pIdx) => {
              const newId = `p-merge-${Date.now()}-${idx}-${pIdx}`;
              if (origPage.isImportedPdf && pdfCanvasStore[origPage.id]) {
                const src = pdfCanvasStore[origPage.id];
                pdfCanvasStore[newId] = {
                  fullCanvas: cloneCanvas(src.fullCanvas),
                  cleanBgCanvas: cloneCanvas(src.cleanBgCanvas),
                  displayCanvas: cloneCanvas(src.displayCanvas),
                  renderScale: src.renderScale,
                };
              }
              const cloned: PdfPage = {
                ...JSON.parse(JSON.stringify(origPage)),
                id: newId,
              };
              pagesToInsert.push(cloned);
            });
            fontsToAdd.push(...srcDoc.detectedFonts);
          }
        }

        if (pagesToInsert.length === 0) {
          addToast('Tidak ada halaman yang berhasil digabungkan.', 'warning');
          return;
        }

        const insertIndex =
          insertPosition === 'afterCurrent'
            ? Math.min(activeDoc.pages.length, Math.max(1, currentPage))
            : activeDoc.pages.length;

        updateActiveDoc((doc) => {
          const nextPages = [...doc.pages];
          nextPages.splice(insertIndex, 0, ...pagesToInsert);
          // Re-index qrCode pageIndex safely
          const normalizedPages = nextPages.map((pg, i) => ({
            ...pg,
            qrCodes: (pg.qrCodes || []).map((q) => ({ ...q, pageIndex: i })),
          }));

          // Merge font registry cleanly
          const fontMap = new Map<string, DetectedFontInfo>();
          for (const f of doc.detectedFonts) {
            fontMap.set(`${f.rawName}__${f.fontWeight}__${f.fontStyle}`, { ...f });
          }
          for (const f of fontsToAdd) {
            const key = `${f.rawName}__${f.fontWeight}__${f.fontStyle}`;
            const existing = fontMap.get(key);
            if (existing) existing.blockCount += f.blockCount;
            else fontMap.set(key, { ...f });
          }

          return {
            ...doc,
            pages: normalizedPages,
            detectedFonts: Array.from(fontMap.values()).sort((a, b) => b.blockCount - a.blockCount),
          };
        }, true);

        setCurrentPage(insertIndex + 1);
        addToast(`${pagesToInsert.length} halaman berhasil digabungkan ke "${activeDoc.name}"!`, 'success');
      } catch (err) {
        console.error(err);
        addToast('Gagal menggabungkan sebagian file PDF. Pastikan file tidak rusak atau terkunci.', 'error');
      } finally {
        setProgress((p) => ({ ...p, visible: false }));
      }
    },
    [activeDoc, documents, currentPage, updateActiveDoc, addToast]
  );

  // Split PDF -> Open selected pages in a brand new editable tab
  const handleSplitToTab = useCallback(
    (pageIndices: number[], newTitle: string) => {
      if (!activeDoc || pageIndices.length === 0) return;
      const clonedPages: PdfPage[] = pageIndices
        .map((srcIdx, outIdx) => {
          const orig = activeDoc.pages[srcIdx];
          if (!orig) return null;
          const newId = `p-split-${Date.now()}-${outIdx}`;
          if (orig.isImportedPdf && pdfCanvasStore[orig.id]) {
            const src = pdfCanvasStore[orig.id];
            pdfCanvasStore[newId] = {
              fullCanvas: cloneCanvas(src.fullCanvas),
              cleanBgCanvas: cloneCanvas(src.cleanBgCanvas),
              displayCanvas: cloneCanvas(src.displayCanvas),
              renderScale: src.renderScale,
            };
          }
          const copy: PdfPage = {
            ...JSON.parse(JSON.stringify(orig)),
            id: newId,
          };
          copy.qrCodes = (copy.qrCodes || []).map((q) => ({ ...q, pageIndex: outIdx }));
          return copy;
        })
        .filter((p): p is PdfPage => p !== null);

      const finalName = newTitle.toLowerCase().endsWith('.pdf') ? newTitle : `${newTitle}.pdf`;
      const newDoc: PdfDocument = {
        id: `doc-${Date.now()}`,
        name: finalName,
        watermark: { ...activeDoc.watermark },
        headerFooter: { ...activeDoc.headerFooter },
        metadata: { ...activeDoc.metadata, title: newTitle.replace(/\.pdf$/i, '') },
        security: { ...activeDoc.security },
        detectedFonts: activeDoc.detectedFonts.map((f) => ({ ...f })),
        pages: clonedPages,
      };

      setDocuments((prev) => [...prev, newDoc]);
      setActiveDocId(newDoc.id);
      setCurrentPage(1);
      setSplitModalOpen(false);
      setCompareMode(false);
      setSelectedQrRef(null);
      setActivePdfBlockRef(null);
      addToast(`${clonedPages.length} halaman dipisah ke tab baru "${finalName}"`, 'success');
    },
    [activeDoc, addToast]
  );

  // Split PDF -> Immediately export selected pages as a separate PDF file
  const executeSplitDownloadNow = useCallback(
    async (pageIndices: number[], newTitle: string) => {
      if (!activeDoc || pageIndices.length === 0) return;
      setProgress({
        visible: true,
        title: 'Memisah & Mengekspor PDF...',
        subtitle: newTitle,
        percent: 5,
        status: `Menyiapkan ${pageIndices.length} halaman terpilih...`,
      });
      try {
        const res = await exportDocumentWithOptions(
          activeDoc,
          {
            fileName: newTitle,
            format: 'pdf',
            quality: 'high',
            pageIndices,
            applySecurityAndMetadata: true,
          },
          (percent, status) => setProgress((p) => ({ ...p, percent, status }))
        );
        addToast(`PDF terpisah "${res.exportedFiles[0]}" (${pageIndices.length} hal.) berhasil diunduh!`, 'success');
      } catch (err) {
        console.error(err);
        addToast('Gagal mengunduh PDF hasil pisah.', 'error');
      } finally {
        setProgress((p) => ({ ...p, visible: false }));
      }
    },
    [activeDoc, addToast]
  );

  const handleSplitToDownload = useCallback(
    async (pageIndices: number[], newTitle: string) => {
      if (!activeDoc || pageIndices.length === 0) return;
      setSplitModalOpen(false);
      runWithRewardedAdGate(newTitle, () => {
        void executeSplitDownloadNow(pageIndices, newTitle);
      });
    },
    [activeDoc, runWithRewardedAdGate, executeSplitDownloadNow]
  );

  // Save Security & Metadata settings onto active document
  const handleSaveSecurityMetadata = useCallback(
    (metadata: PdfMetadataConfig, security: PdfSecurityConfig) => {
      updateActiveDoc((doc) => ({ ...doc, metadata, security }), true);
      setSecurityModalOpen(false);
      const msgs: string[] = [];
      if (security.enabled && (security.userPassword || security.ownerPassword)) {
        msgs.push('proteksi password PDF aktif');
      }
      if (metadata.stripMetadata) {
        msgs.push('mode bersihkan metadata aktif');
      }
      addToast(
        msgs.length > 0
          ? `Pengaturan disimpan (${msgs.join(' & ')}) — akan diterapkan saat ekspor PDF.`
          : 'Pengaturan keamanan & metadata dokumen diperbarui.',
        'success'
      );
    },
    [updateActiveDoc, addToast]
  );

  // Document tab management
  const handleCreateNewDoc = useCallback(() => {
    const newDoc: PdfDocument = {
      id: `doc-${Date.now()}`,
      name: `Dokumen_Baru_${documents.length + 1}.pdf`,
      watermark: { text: '', size: 72, rotation: -45, opacity: 18, color: '#64748b' },
      headerFooter: { header: '', footer: '', showPageNum: false },
      metadata: createDefaultMetadata(`Dokumen Baru ${documents.length + 1}`),
      security: createDefaultSecurity(),
      detectedFonts: [],
      pages: [
        {
          id: `p-${Date.now()}-1`,
          isImportedPdf: false,
          width: 794,
          height: 1123,
          rotation: 0,
          html: createBlankPageHtml(1),
          bgImage: null,
          textBlocks: [],
          qrCodes: [],
          overlays: [],
          canvasData: null,
        },
      ],
    };
    setDocuments((prev) => [...prev, newDoc]);
    setActiveDocId(newDoc.id);
    setCurrentPage(1);
    setCompareMode(false);
    setHighlightedFontId(null);
    setSelectedQrRef(null);
    setActivePdfBlockRef(null);
    setFloatingToolbarVisible(false);
    addToast(`Dokumen baru "${newDoc.name}" dibuat`, 'info');
  }, [documents.length, addToast]);

  const handleCloseDoc = useCallback(
    (id: string) => {
      if (documents.length <= 1) return;
      const target = documents.find((d) => d.id === id);
      if (target) {
        target.pages.forEach((p) => {
          delete pdfCanvasStore[p.id];
        });
      }
      const remaining = documents.filter((d) => d.id !== id);
      setDocuments(remaining);
      if (activeDocId === id) {
        setActiveDocId(remaining[0].id);
        setCurrentPage(1);
        setSelectedQrRef(null);
        setActivePdfBlockRef(null);
        setFloatingToolbarVisible(false);
      }
    },
    [documents, activeDocId]
  );

  // Focus editable element -> position floating toolbar & sync inspector
  const handleFocusEditable = useCallback(
    (el: HTMLElement, pdfBlockInfo?: { pageIndex: number; blockId: string }) => {
      activeEditableElRef.current = el;
      setActivePdfBlockRef(pdfBlockInfo || null);
      setSelectedQrRef(null);

      const rect = el.getBoundingClientRect();
      const top = Math.max(60, rect.top - 52);
      const left = Math.max(12, Math.min(window.innerWidth - 340, rect.left));
      setFloatingToolbarPos({ left, top });
      setFloatingToolbarVisible(true);

      if (pdfBlockInfo && activeDoc) {
        const b = activeDoc.pages[pdfBlockInfo.pageIndex]?.textBlocks.find((x) => x.id === pdfBlockInfo.blockId);
        if (b) {
          setToolProps((prev) => ({
            ...prev,
            fontSize: Number(b.fontSize.toFixed(1)),
            textColor: b.color,
            fontFamily: b.fontFamily,
          }));
        }
      }
    },
    [activeDoc]
  );

  // Hide floating toolbar when clicking outside editable elements & inspectors
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest('#floating-text-toolbar') ||
        target.closest('#right-sidebar-panel') ||
        target.closest('#right-sidebar-panel-mobile') ||
        target.closest('[data-editable="true"]') ||
        target.closest('.pdf-text-block') ||
        target.closest('.overlay-text-box')
      ) {
        return;
      }
      setFloatingToolbarVisible(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  // Mutate a single PdfTextBlock cleanly (with hard Lock Font invariant so locked font size & typeface NEVER drift!)
  const handleEditPdfBlock = useCallback(
    (pageIndex: number, blockId: string, patch: Partial<PdfTextBlock>) => {
      pushUndoSnapshot(false);
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDocId) return d;
          return {
            ...d,
            pages: d.pages.map((p, idx) => {
              if (idx !== pageIndex) return p;
              return {
                ...p,
                textBlocks: p.textBlocks.map((b) => {
                  if (b.id !== blockId) return b;
                  const remainsLocked = patch.fontLocked !== undefined ? patch.fontLocked : b.fontLocked;
                  if (remainsLocked) {
                    return {
                      ...b,
                      ...patch,
                      fontLocked: true,
                      fontFamily: b.origFontFamily,
                      fontSize: b.origFontSize,
                      fontWeight: b.origFontWeight,
                      fontStyle: b.origFontStyle,
                      scaleX: b.origScaleX,
                      wordSpacing: b.origWordSpacing ?? b.wordSpacing ?? 0,
                      noSynthesis: Boolean(b.embeddedFontName),
                    };
                  }
                  return { ...b, ...patch };
                }),
              };
            }),
          };
        })
      );
    },
    [activeDocId, pushUndoSnapshot]
  );

  // Format active text (handles BOTH imported PdfTextBlock AND regular contentEditable HTML/overlay text)
  const handleApplyTextFormat = useCallback(
    (cmd: string, value?: string) => {
      if (activePdfBlockObj) {
        const { pageIndex, block } = activePdfBlockObj;
        if (cmd === 'fontName' && value) {
          if (block.fontLocked) {
            addToast(
              'Font asli PDF sedang terkunci agar tetap 100% identik. Buka kunci di panel Properti jika ingin mengubahnya.',
              'info'
            );
            return;
          }
          handleEditPdfBlock(pageIndex, block.id, { fontFamily: value, noSynthesis: false, edited: true });
          return;
        }
        if (cmd === 'bold') {
          if (block.fontLocked) {
            addToast(
              'Ketebalan & jenis font asli PDF sedang terkunci agar tetap 100% identik. Buka kunci di panel Properti untuk mengubahnya.',
              'info'
            );
            return;
          }
          const isBold = Number(block.fontWeight) >= 600;
          handleEditPdfBlock(pageIndex, block.id, {
            fontWeight: isBold ? '400' : '700',
            noSynthesis: false,
            edited: true,
          });
          return;
        }
        if (cmd === 'italic') {
          if (block.fontLocked) {
            addToast(
              'Gaya & jenis font asli PDF sedang terkunci agar tetap 100% identik. Buka kunci di panel Properti untuk mengubahnya.',
              'info'
            );
            return;
          }
          handleEditPdfBlock(pageIndex, block.id, {
            fontStyle: block.fontStyle === 'italic' ? 'normal' : 'italic',
            noSynthesis: false,
            edited: true,
          });
          return;
        }
        if (cmd === 'underline') {
          const hasU = block.textDecoration.includes('underline');
          const nextDec = hasU
            ? block.textDecoration.replace('underline', '').trim() || 'none'
            : block.textDecoration === 'none'
              ? 'underline'
              : `${block.textDecoration} underline`;
          handleEditPdfBlock(pageIndex, block.id, { textDecoration: nextDec, edited: true });
          return;
        }
        if (cmd === 'strikeThrough') {
          const hasS = block.textDecoration.includes('line-through');
          const nextDec = hasS
            ? block.textDecoration.replace('line-through', '').trim() || 'none'
            : block.textDecoration === 'none'
              ? 'line-through'
              : `${block.textDecoration} line-through`;
          handleEditPdfBlock(pageIndex, block.id, { textDecoration: nextDec, edited: true });
          return;
        }
        if (cmd === 'foreColor' && value) {
          handleEditPdfBlock(pageIndex, block.id, { color: value, edited: true });
          return;
        }
        if (cmd === 'justifyLeft') {
          handleEditPdfBlock(pageIndex, block.id, { textAlign: 'left', edited: true });
          return;
        }
        if (cmd === 'justifyCenter') {
          handleEditPdfBlock(pageIndex, block.id, { textAlign: 'center', edited: true });
          return;
        }
        if (cmd === 'justifyRight') {
          handleEditPdfBlock(pageIndex, block.id, { textAlign: 'right', edited: true });
          return;
        }
        return;
      }

      const el = activeEditableElRef.current;
      if (!el) return;
      el.focus();
      if (cmd === 'fontName' && value) {
        el.style.fontFamily = value;
      } else if (cmd === 'foreColor' && value) {
        document.execCommand('foreColor', false, value);
      } else {
        document.execCommand(cmd, false, value);
      }
    },
    [activePdfBlockObj, handleEditPdfBlock, addToast]
  );

  const handleSetActiveFontSize = useCallback(
    (size: number) => {
      if (Number.isNaN(size) || size < 5 || size > 96) return;
      if (activePdfBlockObj) {
        if (activePdfBlockObj.block.fontLocked) {
          addToast(
            'Ukuran, ketebalan & jenis font asli PDF terkunci 100% (Lock Font). Klik tombol Lock Font untuk membuka kunci.',
            'info'
          );
          return;
        }
        setToolProps((p) => ({ ...p, fontSize: size }));
        handleEditPdfBlock(activePdfBlockObj.pageIndex, activePdfBlockObj.block.id, {
          fontSize: size,
          edited: true,
        });
      } else {
        setToolProps((p) => ({ ...p, fontSize: size }));
        if (activeEditableElRef.current) {
          activeEditableElRef.current.style.fontSize = `${size}px`;
        }
      }
    },
    [activePdfBlockObj, handleEditPdfBlock, addToast]
  );

  const handleNudgeFontSize = useCallback(
    (delta: number) => {
      if (activePdfBlockObj) {
        if (activePdfBlockObj.block.fontLocked) {
          addToast(
            'Ukuran, ketebalan & jenis font asli PDF terkunci 100% (Lock Font). Klik tombol Lock Font untuk membuka kunci.',
            'info'
          );
          return;
        }
        const next = Math.max(5, Math.min(96, Number((activePdfBlockObj.block.fontSize + delta).toFixed(1))));
        handleSetActiveFontSize(next);
      } else if (activeEditableElRef.current) {
        const cur = parseFloat(window.getComputedStyle(activeEditableElRef.current).fontSize) || 14;
        handleSetActiveFontSize(Math.max(8, Math.min(72, Math.round(cur + delta))));
      }
    },
    [activePdfBlockObj, handleSetActiveFontSize, addToast]
  );

  const handleSetActiveLetterSpacing = useCallback(
    (spacing: number) => {
      if (activePdfBlockObj) {
        handleEditPdfBlock(activePdfBlockObj.pageIndex, activePdfBlockObj.block.id, {
          letterSpacing: spacing,
          edited: true,
        });
      } else if (activeEditableElRef.current) {
        activeEditableElRef.current.style.letterSpacing = `${spacing}px`;
      }
    },
    [activePdfBlockObj, handleEditPdfBlock]
  );

  const handleSetActiveScaleX = useCallback(
    (scaleX: number) => {
      if (!activePdfBlockObj) return;
      if (activePdfBlockObj.block.fontLocked) {
        addToast(
          'Skala lebar & font asli PDF terkunci 100% (Lock Font). Klik tombol Lock Font untuk membuka kunci.',
          'info'
        );
        return;
      }
      handleEditPdfBlock(activePdfBlockObj.pageIndex, activePdfBlockObj.block.id, {
        scaleX,
        edited: true,
      });
    },
    [activePdfBlockObj, handleEditPdfBlock, addToast]
  );

  const handleToggleFontLock = useCallback(() => {
    if (!activePdfBlockObj) return;
    const b = activePdfBlockObj.block;
    const nextLocked = !b.fontLocked;
    handleEditPdfBlock(activePdfBlockObj.pageIndex, b.id, {
      fontLocked: nextLocked,
      ...(nextLocked
        ? {
            fontFamily: b.origFontFamily,
            fontSize: b.origFontSize,
            fontWeight: b.origFontWeight,
            fontStyle: b.origFontStyle,
            scaleX: b.origScaleX,
            wordSpacing: b.origWordSpacing ?? 0,
            noSynthesis: Boolean(b.embeddedFontName),
          }
        : {}),
    });
    if (nextLocked) {
      setToolProps((p) => ({ ...p, fontSize: Number(b.origFontSize.toFixed(1)), fontFamily: b.origFontFamily }));
    }
    addToast(
      nextLocked
        ? `Lock Font 100% aktif — jenis, ukuran & tebal "${b.detectedFontName}" dikunci identik asli PDF.`
        : 'Lock Font dibuka — Anda bebas mengubah jenis, ukuran & tebal font blok ini.',
      nextLocked ? 'success' : 'info'
    );
  }, [activePdfBlockObj, handleEditPdfBlock, addToast]);

  const hasImportedPdfBlocks = useMemo(
    () => Boolean(activeDoc?.pages.some((p) => p.isImportedPdf && p.textBlocks.length > 0)),
    [activeDoc]
  );

  const isDocFontLocked = useMemo(() => {
    if (activePdfBlockObj) return activePdfBlockObj.block.fontLocked;
    if (!activeDoc || !hasImportedPdfBlocks) return true;
    return activeDoc.pages.every((p) => !p.isImportedPdf || p.textBlocks.every((b) => b.fontLocked));
  }, [activeDoc, activePdfBlockObj, hasImportedPdfBlocks]);

  const handleToggleGlobalFontLock = useCallback(() => {
    if (!activeDoc || !hasImportedPdfBlocks) {
      addToast('Lock Font 100% aktif otomatis saat Anda mengimpor dokumen PDF.', 'info');
      return;
    }
    const nextLocked = !isDocFontLocked;
    updateActiveDoc(
      (doc) => ({
        ...doc,
        pages: doc.pages.map((p) =>
          !p.isImportedPdf
            ? p
            : {
                ...p,
                textBlocks: p.textBlocks.map((b) => ({
                  ...b,
                  fontLocked: nextLocked,
                  ...(nextLocked
                    ? {
                        fontFamily: b.origFontFamily,
                        fontSize: b.origFontSize,
                        fontWeight: b.origFontWeight,
                        fontStyle: b.origFontStyle,
                        scaleX: b.origScaleX,
                        wordSpacing: b.origWordSpacing ?? 0,
                        noSynthesis: Boolean(b.embeddedFontName),
                      }
                    : {}),
                })),
              }
        ),
      }),
      true
    );
    addToast(
      nextLocked
        ? 'Lock Font 100% AKTIF — jenis, ukuran & ketebalan font asli seluruh dokumen PDF dikunci identik!'
        : 'Lock Font DIBUKA — jenis, ukuran & ketebalan font dapat disesuaikan secara manual.',
      nextLocked ? 'success' : 'info'
    );
  }, [activeDoc, hasImportedPdfBlocks, isDocFontLocked, updateActiveDoc, addToast]);

  const handleResetOriginalFont = useCallback(() => {
    if (!activePdfBlockObj) return;
    const b = activePdfBlockObj.block;
    handleEditPdfBlock(activePdfBlockObj.pageIndex, b.id, {
      fontFamily: b.origFontFamily,
      fontWeight: b.origFontWeight,
      fontStyle: b.origFontStyle,
      fontSize: b.origFontSize,
      scaleX: b.origScaleX,
      letterSpacing: 0,
      wordSpacing: b.origWordSpacing ?? 0,
      color: b.origColor,
      noSynthesis: Boolean(b.embeddedFontName),
      fontLocked: true,
    });
    addToast(`Font asli "${b.detectedFontName}" berhasil dikembalikan`, 'success');
  }, [activePdfBlockObj, handleEditPdfBlock, addToast]);

  const handleSetEraseMode = useCallback(
    (mode: EraseMode) => {
      if (!activePdfBlockObj) return;
      handleEditPdfBlock(activePdfBlockObj.pageIndex, activePdfBlockObj.block.id, {
        eraseMode: mode,
        edited: true,
      });
    },
    [activePdfBlockObj, handleEditPdfBlock]
  );

  const handleRevertPdfBlock = useCallback(() => {
    if (!activePdfBlockObj) return;
    const { pageIndex, block } = activePdfBlockObj;
    handleEditPdfBlock(pageIndex, block.id, {
      text: block.origText,
      x: block.origX,
      y: block.origY,
      fontSize: block.origFontSize,
      scaleX: block.origScaleX,
      fontFamily: block.origFontFamily,
      fontWeight: block.origFontWeight,
      fontStyle: block.origFontStyle,
      noSynthesis: Boolean(block.embeddedFontName),
      textDecoration: 'none',
      textAlign: 'left',
      letterSpacing: 0,
      wordSpacing: block.origWordSpacing ?? 0,
      color: block.origColor,
      fontLocked: true,
      edited: false,
      deleted: false,
      eraseMode: 'auto',
    });
    addToast('Blok teks dikembalikan 100% ke tampilan asli PDF', 'success');
  }, [activePdfBlockObj, handleEditPdfBlock, addToast]);

  const handleDeleteActiveBlock = useCallback(() => {
    if (activePdfBlockObj) {
      handleEditPdfBlock(activePdfBlockObj.pageIndex, activePdfBlockObj.block.id, {
        text: '',
        edited: true,
        deleted: true,
      });
      setFloatingToolbarVisible(false);
      addToast('Teks dihapus — latar belakang asli tetap terjaga', 'info');
      return;
    }
    const el = activeEditableElRef.current;
    if (el) {
      const ov = el.closest('.overlay-item') as HTMLElement | null;
      if (ov) {
        const pIdx = parseInt(ov.dataset.pageIndex || '0', 10);
        const itemId = ov.dataset.itemId || '';
        updateActiveDoc(
          (doc) => ({
            ...doc,
            pages: doc.pages.map((p, idx) =>
              idx === pIdx ? { ...p, overlays: p.overlays.filter((x) => x.id !== itemId) } : p
            ),
          }),
          true
        );
      } else {
        el.remove();
      }
      setFloatingToolbarVisible(false);
    }
  }, [activePdfBlockObj, handleEditPdfBlock, updateActiveDoc, addToast]);

  // Place overlay item on page click
  const handlePlaceToolAt = useCallback(
    (pageIndex: number, x: number, y: number) => {
      const id = `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      let item: OverlayItem | null = null;

      if (activeTool === 'addText') {
        item = {
          id,
          type: 'text',
          x: Math.round(x),
          y: Math.round(y),
          width: 210,
          text: 'Ketik teks di sini...',
          color: toolProps.textColor,
          fontSize: toolProps.fontSize,
          fontFamily: toolProps.fontFamily,
        };
      } else if (activeTool === 'note') {
        item = {
          id,
          type: 'note',
          x: Math.round(x),
          y: Math.round(y),
          text: 'Tulis catatan review...',
        };
      } else if (activeTool === 'stamp') {
        item = {
          id,
          type: 'stamp',
          x: Math.round(x),
          y: Math.round(y),
          label: activeStamp,
        };
      } else if (activeTool === 'shape') {
        item = {
          id,
          type: 'shape',
          shape: activeShape,
          x: Math.round(x),
          y: Math.round(y),
          width: 140,
          height: activeShape === 'line' ? 24 : 80,
          color: toolProps.strokeColor,
          strokeWidth: toolProps.strokeWidth,
        };
      } else if (activeTool === 'signature' && pendingSignatureData) {
        item = {
          id,
          type: 'image',
          x: Math.round(x - 85),
          y: Math.round(y - 30),
          width: 170,
          src: pendingSignatureData,
        };
      } else if (activeTool === 'qrcode' && pendingQrDataUrl) {
        item = {
          id,
          type: 'image',
          x: Math.round(x - 55),
          y: Math.round(y - 55),
          width: 110,
          height: 110,
          src: pendingQrDataUrl,
        };
      }

      if (!item) return;

      updateActiveDoc(
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p, idx) => (idx === pageIndex ? { ...p, overlays: [...p.overlays, item!] } : p)),
        }),
        true
      );
      setActiveTool('edit');
    },
    [activeTool, activeStamp, activeShape, pendingSignatureData, pendingQrDataUrl, toolProps, updateActiveDoc]
  );

  // Page HTML / Canvas / Overlay callbacks
  const handleHtmlContentChange = useCallback(
    (pageIndex: number, newHtml: string) => {
      setDocuments((prev) =>
        prev.map((d) =>
          d.id !== activeDocId
            ? d
            : {
                ...d,
                pages: d.pages.map((p, idx) => (idx === pageIndex ? { ...p, html: newHtml } : p)),
              }
        )
      );
    },
    [activeDocId]
  );

  const handleUpdateCanvasData = useCallback(
    (pageIndex: number, dataUrl: string) => {
      updateActiveDoc(
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p, idx) => (idx === pageIndex ? { ...p, canvasData: dataUrl } : p)),
        }),
        true
      );
    },
    [updateActiveDoc]
  );

  const handleUpdateOverlay = useCallback(
    (pageIndex: number, itemId: string, patch: Partial<OverlayItem>) => {
      setDocuments((prev) =>
        prev.map((d) =>
          d.id !== activeDocId
            ? d
            : {
                ...d,
                pages: d.pages.map((p, idx) =>
                  idx === pageIndex
                    ? { ...p, overlays: p.overlays.map((o) => (o.id === itemId ? { ...o, ...patch } : o)) }
                    : p
                ),
              }
        )
      );
    },
    [activeDocId]
  );

  const handleDeleteOverlay = useCallback(
    (pageIndex: number, itemId: string) => {
      updateActiveDoc(
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p, idx) =>
            idx === pageIndex ? { ...p, overlays: p.overlays.filter((o) => o.id !== itemId) } : p
          ),
        }),
        true
      );
    },
    [updateActiveDoc]
  );

  // Image upload
  const handleImageUpload = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const src = ev.target?.result;
        if (typeof src !== 'string') return;
        const pageIdx = Math.max(0, currentPage - 1);
        updateActiveDoc(
          (doc) => ({
            ...doc,
            pages: doc.pages.map((p, idx) =>
              idx === pageIdx
                ? {
                    ...p,
                    overlays: [
                      ...p.overlays,
                      { id: `img-${Date.now()}`, type: 'image', x: 120, y: 140, width: 220, src },
                    ],
                  }
                : p
            ),
          }),
          true
        );
        addToast('Gambar ditambahkan — seret atau tarik sudut untuk mengatur ukuran', 'success');
      };
      reader.readAsDataURL(file);
    },
    [currentPage, updateActiveDoc, addToast]
  );

  // Organize Pages actions
  const handleAddPage = useCallback(() => {
    const num = (activeDoc?.pages.length || 0) + 1;
    updateActiveDoc(
      (doc) => ({
        ...doc,
        pages: [
          ...doc.pages,
          {
            id: `p-${Date.now()}`,
            isImportedPdf: false,
            width: 794,
            height: 1123,
            rotation: 0,
            html: createBlankPageHtml(num),
            bgImage: null,
            textBlocks: [],
            qrCodes: [],
            overlays: [],
            canvasData: null,
          },
        ],
      }),
      true
    );
    setCurrentPage(num);
    addToast(`Halaman ${num} ditambahkan`, 'success');
  }, [activeDoc, updateActiveDoc, addToast]);

  const handleDuplicatePage = useCallback(() => {
    if (!activeDoc) return;
    const idx = Math.max(0, currentPage - 1);
    const orig = activeDoc.pages[idx];
    if (!orig) return;

    const newId = `p-dup-${Date.now()}`;
    if (orig.isImportedPdf && pdfCanvasStore[orig.id]) {
      const src = pdfCanvasStore[orig.id];
      pdfCanvasStore[newId] = {
        fullCanvas: cloneCanvas(src.fullCanvas),
        cleanBgCanvas: cloneCanvas(src.cleanBgCanvas),
        displayCanvas: cloneCanvas(src.displayCanvas),
        renderScale: src.renderScale,
      };
    }

    const cloned: PdfPage = {
      ...JSON.parse(JSON.stringify(orig)),
      id: newId,
    };

    updateActiveDoc((doc) => {
      const nextPages = [...doc.pages];
      nextPages.splice(idx + 1, 0, cloned);
      return { ...doc, pages: nextPages };
    }, true);
    setCurrentPage(idx + 2);
    addToast(`Halaman ${currentPage} berhasil diduplikasi`, 'success');
  }, [activeDoc, currentPage, updateActiveDoc, addToast]);

  const handleRotatePage = useCallback(
    (deg: number) => {
      const idx = Math.max(0, currentPage - 1);
      updateActiveDoc(
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p, i) => (i === idx ? { ...p, rotation: ((p.rotation || 0) + deg + 360) % 360 } : p)),
        }),
        true
      );
      addToast(`Halaman ${currentPage} diputar ${deg > 0 ? '+90°' : '-90°'}`, 'info');
    },
    [currentPage, updateActiveDoc, addToast]
  );

  const handleMovePageByIndex = useCallback(
    (idx: number, dir: number) => {
      if (!activeDoc) return;
      const target = idx + dir;
      if (target < 0 || target >= activeDoc.pages.length) return;
      updateActiveDoc((doc) => {
        const next = [...doc.pages];
        const [moved] = next.splice(idx, 1);
        next.splice(target, 0, moved);
        return { ...doc, pages: next };
      }, true);
      setCurrentPage(target + 1);
      addToast(`Halaman dipindahkan ke posisi ${target + 1}`, 'info');
    },
    [activeDoc, updateActiveDoc, addToast]
  );

  const handleDeletePage = useCallback(() => {
    if (!activeDoc || activeDoc.pages.length <= 1) {
      addToast('Dokumen minimal harus memiliki 1 halaman', 'error');
      return;
    }
    const idx = Math.max(0, currentPage - 1);
    const removed = activeDoc.pages[idx];
    if (removed) delete pdfCanvasStore[removed.id];

    updateActiveDoc(
      (doc) => ({
        ...doc,
        pages: doc.pages.filter((_, i) => i !== idx),
      }),
      true
    );
    setCurrentPage((c) => Math.max(1, Math.min(c, activeDoc.pages.length - 1)));
    addToast(`Halaman ${idx + 1} dihapus`, 'info');
  }, [activeDoc, currentPage, updateActiveDoc, addToast]);

  const handleClearCanvas = useCallback(() => {
    const idx = Math.max(0, currentPage - 1);
    updateActiveDoc(
      (doc) => ({
        ...doc,
        pages: doc.pages.map((p, i) => (i === idx ? { ...p, canvasData: null } : p)),
      }),
      true
    );
    addToast(`Coretan pada halaman ${currentPage} dibersihkan`, 'info');
  }, [currentPage, updateActiveDoc, addToast]);

  // Signature Apply
  const handleApplySignature = useCallback(
    (dataUrl: string) => {
      setPendingSignatureData(dataUrl);
      setSavedSignatures((prev) => {
        const next = prev.includes(dataUrl) ? prev : [dataUrl, ...prev].slice(0, 6);
        try {
          localStorage.setItem(STORAGE_SIGS_KEY, JSON.stringify(next));
        } catch {
          // Ignore quota issues
        }
        return next;
      });
      setSigModalOpen(false);
      setActiveTool('signature');
      addToast('Tanda tangan siap — klik pada halaman untuk menempelkannya', 'success');
    },
    [addToast]
  );

  // New QR Code Apply
  const handleApplyNewQr = useCallback(
    (dataUrl: string) => {
      setPendingQrDataUrl(dataUrl);
      setQrModalOpen(false);
      setActiveTool('qrcode');
      addToast('QR Code siap — klik/ketuk area halaman untuk menempelkannya', 'success');
    },
    [addToast]
  );

  // Text Extractor & Direct Inline Editor
  const handleOpenTextExtractor = useCallback(() => {
    if (!activeDoc) return;
    if (!checkFeatureAccess('extract_text')) return;
    setTextExtractorOpen(true);
  }, [activeDoc, checkFeatureAccess]);

  // Cloud Save & Share handlers
  const handleOpenCloudSave = useCallback(() => {
    if (!activeDoc) return;
    if (!currentUser) {
      addToast('Silakan masuk atau daftar akun untuk menyimpan dokumen ke Cloud.', 'info');
      handleOpenAuthModal('login');
      return;
    }
    if (!checkFeatureAccess('cloud_save')) return;
    setCloudSaveDefaultPublic(false);
    setCloudSavedFile(null);
    setCloudSaveError(null);
    setCloudSaveModalOpen(true);
  }, [activeDoc, currentUser, checkFeatureAccess, handleOpenAuthModal, addToast]);

  const handleOpenShareModal = useCallback(() => {
    if (!activeDoc) return;
    if (!currentUser) {
      addToast('Silakan masuk atau daftar akun untuk membagikan dokumen lewat tautan & QR Code.', 'info');
      handleOpenAuthModal('login');
      return;
    }
    if (!checkFeatureAccess('cloud_save')) return;
    if (!checkFeatureAccess('share_pdf')) return;
    setCloudSaveDefaultPublic(true);
    setCloudSavedFile(null);
    setCloudSaveError(null);
    setCloudSaveModalOpen(true);
  }, [activeDoc, currentUser, checkFeatureAccess, handleOpenAuthModal, addToast]);

  const flashCloudSaveStatus = useCallback((status: 'saved' | 'error') => {
    setCloudSaveStatus(status);
    if (cloudSaveStatusTimerRef.current) {
      window.clearTimeout(cloudSaveStatusTimerRef.current);
    }
    cloudSaveStatusTimerRef.current = window.setTimeout(() => {
      setCloudSaveStatus('idle');
      cloudSaveStatusTimerRef.current = null;
    }, 3500);
  }, []);

  const flashCloudSessionStatus = useCallback((status: 'saved' | 'error') => {
    setCloudSessionStatus(status);
    if (cloudSessionStatusTimerRef.current) {
      window.clearTimeout(cloudSessionStatusTimerRef.current);
    }
    cloudSessionStatusTimerRef.current = window.setTimeout(() => {
      setCloudSessionStatus('idle');
      cloudSessionStatusTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (cloudSaveStatusTimerRef.current) window.clearTimeout(cloudSaveStatusTimerRef.current);
      if (cloudSessionStatusTimerRef.current) window.clearTimeout(cloudSessionStatusTimerRef.current);
    };
  }, []);

  const handleToggleCloudAutoSave = useCallback(
    (enabled: boolean) => {
      setCloudAutoSaveEnabled(enabled);
      try {
        localStorage.setItem(STORAGE_CLOUD_AUTOSAVE_KEY, String(enabled));
      } catch {
        // Ignore storage errors
      }
      if (enabled && currentUser) {
        setCloudNextAutoSaveAt(Date.now() + CLOUD_AUTOSAVE_INTERVAL_MS);
        addToast('Penyimpanan sesi otomatis ke Cloud aktif (setiap 2 menit).', 'success');
      } else {
        setCloudNextAutoSaveAt(null);
        addToast('Penyimpanan sesi otomatis ke Cloud dinonaktifkan.', 'info');
      }
    },
    [currentUser, addToast]
  );

  const handleToggleCloudAutoLoad = useCallback(
    (enabled: boolean) => {
      setCloudAutoLoadEnabled(enabled);
      try {
        localStorage.setItem(STORAGE_CLOUD_AUTOLOAD_KEY, String(enabled));
      } catch {
        // Ignore storage errors
      }
      if (enabled) {
        addToast('Auto-load sesi terakhir aktif saat aplikasi dibuka.', 'success');
      } else {
        addToast('Auto-load sesi terakhir dinonaktifkan.', 'info');
      }
    },
    [addToast]
  );

  // Track unsaved edits from document state changes (skip initial mount & restores)
  useEffect(() => {
    if (!hasMountedDocsRef.current) {
      hasMountedDocsRef.current = true;
      return;
    }
    if (skipNextDirtyRef.current) {
      skipNextDirtyRef.current = false;
      return;
    }
    changeVersionRef.current += 1;
    setHasUnsavedCloudChanges(true);
  }, [documents]);

  // Also mark dirty during active contenteditable typing before blur
  useEffect(() => {
    const container = pagesContainerRef.current;
    if (!container) return;
    const onInput = () => {
      changeVersionRef.current += 1;
      setHasUnsavedCloudChanges(true);
    };
    container.addEventListener('input', onInput);
    return () => container.removeEventListener('input', onInput);
  }, [route.view, activeDocId]);

  const canAutoSaveToCloudSilently = useCallback((): boolean => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    const flag = features.find((f) => f.featureKey === 'cloud_save');
    if (!flag) return true;
    if (!flag.enabled) return false;
    if (flag.tier === 'premium' && currentUser.plan !== 'premium') {
      const exp = featureUnlocks['cloud_save'] || 0;
      return exp > Date.now();
    }
    return true;
  }, [currentUser, features, featureUnlocks]);

  const latestAutoSaveStateRef = useRef({
    activeDoc,
    documents,
    activeDocId,
    currentPage,
    zoom,
    viewMode,
    cloudSessions,
    activeCloudSessionId,
    cloudSessionSaving,
    canAutoSaveToCloudSilently,
    flashCloudSessionStatus,
    addToast,
  });
  latestAutoSaveStateRef.current = {
    activeDoc,
    documents,
    activeDocId,
    currentPage,
    zoom,
    viewMode,
    cloudSessions,
    activeCloudSessionId,
    cloudSessionSaving,
    canAutoSaveToCloudSilently,
    flashCloudSessionStatus,
    addToast,
  };

  // Automatic Cloud Session Save every 2 minutes when logged in and dirty
  useEffect(() => {
    if (!cloudAutoSaveEnabled || !currentUser) {
      setCloudNextAutoSaveAt(null);
      return;
    }
    setCloudNextAutoSaveAt(Date.now() + CLOUD_AUTOSAVE_INTERVAL_MS);
    const intervalId = window.setInterval(() => {
      setCloudNextAutoSaveAt(Date.now() + CLOUD_AUTOSAVE_INTERVAL_MS);
      const snap = latestAutoSaveStateRef.current;
      if (!snap.activeDoc) return;
      if (!snap.canAutoSaveToCloudSilently()) return;
      if (snap.cloudSessionSaving || autoSaveBusyRef.current) return;
      if (changeVersionRef.current === lastSavedVersionRef.current) return;

      const versionBeingSaved = changeVersionRef.current;
      autoSaveBusyRef.current = true;
      setCloudSessionSaving(true);
      setCloudSessionStatus('saving');
      void (async () => {
        try {
          const payload = serializeWorkspaceSession({
            docs: snap.documents,
            activeDocId: snap.activeDocId,
            currentPage: snap.currentPage,
            zoom: snap.zoom,
            viewMode: snap.viewMode,
          });
          const sessionJson = JSON.stringify(payload);
          const totalPages = snap.documents.reduce((s, d) => s + d.pages.length, 0);
          const thumbnailDataUrl = buildDocumentThumbnail(snap.activeDoc);
          const cleanName = snap.activeDoc.name.replace(/\.pdf$/i, '').trim() || 'Sesi Kerja';
          const existingSession = snap.activeCloudSessionId
            ? snap.cloudSessions.find((s) => s.id === snap.activeCloudSessionId)
            : undefined;
          const res = await apiClient.saveCloudSession({
            sessionId: snap.activeCloudSessionId || undefined,
            title: existingSession?.title || `Sesi Otomatis — ${cleanName}`,
            tabCount: snap.documents.length,
            totalPages,
            thumbnailDataUrl,
            sessionJson,
          });
          lastSavedVersionRef.current = Math.max(lastSavedVersionRef.current, versionBeingSaved);
          setHasUnsavedCloudChanges(changeVersionRef.current !== lastSavedVersionRef.current);
          setActiveCloudSessionId(res.session.id);
          setCloudSessions((prev) => {
            const without = prev.filter((x) => x.id !== res.session.id);
            return [res.session, ...without];
          });
          const nowTs = Date.now();
          const timeLabel = new Date(nowTs).toLocaleTimeString('id-ID');
          setCloudLastAutoSavedAt(nowTs);
          setCloudLastSessionMsg(`Sesi otomatis tersimpan (${timeLabel})`);
          setSaveStatusText(`Sesi Cloud otomatis tersimpan (${timeLabel})`);
          snap.flashCloudSessionStatus('saved');
          snap.addToast('Sesi otomatis tersimpan ke Cloud', 'success');
        } catch {
          snap.flashCloudSessionStatus('error');
        } finally {
          autoSaveBusyRef.current = false;
          setCloudSessionSaving(false);
        }
      })();
    }, CLOUD_AUTOSAVE_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [cloudAutoSaveEnabled, currentUser]);

  // Auto-load latest Cloud session once per signed-in user when opening editor (without overwriting newer local or live edits)
  useEffect(() => {
    if (!cloudAutoLoadEnabled || !currentUser || bootstrapLoading) return;
    if (route.view !== 'editor') return;
    if (cloudAutoLoadAttemptedUserIdRef.current === currentUser.id) return;
    cloudAutoLoadAttemptedUserIdRef.current = currentUser.id;
    if (!canAutoSaveToCloudSilently()) return;
    if (changeVersionRef.current > 0) return;

    let cancelled = false;
    void (async () => {
      try {
        const listRes = await apiClient.listCloudSessions();
        if (cancelled) return;
        const list = listRes.sessions || [];
        setCloudSessions(list);
        const latest = list[0];
        if (!latest) return;

        const cloudUpdatedMs = parseCloudTimestampMs(latest.updatedAt);
        // Keep local IndexedDB session if user saved it more recently than Cloud
        if (localSavedAtRef.current > 0 && localSavedAtRef.current > cloudUpdatedMs) {
          return;
        }
        if (changeVersionRef.current > 0) return;

        setCloudSessionRestoringId(latest.id);
        setSaveStatusText('Memuat sesi terakhir dari Cloud...');
        const detailRes = await apiClient.getCloudSessionWithData(latest.id);
        if (cancelled || !detailRes.session.sessionJson) return;
        const parsed = JSON.parse(detailRes.session.sessionJson) as SerializedWorkspaceSession;
        const restored = await rehydrateWorkspaceSession(parsed);
        if (cancelled || restored.docs.length === 0) return;
        // Abort if user started editing while Cloud session was loading
        if (changeVersionRef.current > 0) return;

        skipNextDirtyRef.current = true;
        lastSavedVersionRef.current = changeVersionRef.current;
        setHasUnsavedCloudChanges(false);
        setDocuments(restored.docs);
        setActiveDocId(restored.activeDocId);
        setCurrentPage(restored.currentPage);
        setZoom(restored.zoom);
        setViewMode(restored.viewMode);
        setActiveTool('edit');
        setCompareMode(false);
        setSelectedQrRef(null);
        setUndoStack([]);
        setRedoStack([]);
        setActiveCloudSessionId(detailRes.session.id);
        setCloudLastAutoSavedAt(cloudUpdatedMs || Date.now());
        setCloudLastSessionMsg(`Sesi terakhir "${detailRes.session.title}" dimuat otomatis`);
        setSaveStatusText(`Sesi Cloud dimuat (${detailRes.session.title})`);
        flashCloudSessionStatus('saved');
        addToast(`Sesi terakhir "${detailRes.session.title}" dimuat otomatis dari Cloud!`, 'success');
      } catch {
        // Silent fail so editor remains usable offline/without interrupting user
      } finally {
        if (!cancelled) {
          setCloudSessionRestoringId(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    cloudAutoLoadEnabled,
    currentUser,
    bootstrapLoading,
    route.view,
    canAutoSaveToCloudSilently,
    flashCloudSessionStatus,
    addToast,
  ]);

  const handleExecuteCloudSave = useCallback(
    async (opts: { title: string; isPublic: boolean; allowDownload: boolean; overwriteExisting?: boolean }) => {
      if (!activeDoc) return;
      if (opts.isPublic && !checkFeatureAccess('share_pdf')) return;
      setCloudSaving(true);
      setCloudSaveStatus('saving');
      setCloudSaveError(null);
      try {
        const exported = await exportDocumentToBase64(activeDoc);
        const sessionJson = JSON.stringify(serializeDocumentPayload(activeDoc));
        const res = await apiClient.saveCloudFile({
          title: opts.title,
          fileName: exported.fileName,
          pageCount: exported.pageCount,
          pdfDataBase64: exported.pdfDataBase64,
          sessionJson,
          thumbnailDataUrl: exported.thumbnailDataUrl,
          isPublic: opts.isPublic,
          allowDownload: opts.allowDownload,
          fileId: opts.overwriteExisting && activeDoc.cloudFileId ? activeDoc.cloudFileId : undefined,
        });
        skipNextDirtyRef.current = true;
        setDocuments((prev) =>
          prev.map((d) => (d.id === activeDoc.id ? { ...d, cloudFileId: res.file.id } : d))
        );
        setCloudSavedFile(res.file);
        flashCloudSaveStatus('saved');
        setSaveStatusText(`Tersimpan ke Cloud (${new Date().toLocaleTimeString('id-ID')})`);
        addToast(`"${res.file.title}" berhasil disimpan ke Cloud Dashboard (siap diedit kembali)!`, 'success');
      } catch (err) {
        if (err instanceof ApiError && err.requiresPremium) {
          setCloudSaveModalOpen(false);
          setBlockedFeatureKey(err.featureKey || 'cloud_save');
          setPremiumModalOpen(true);
        }
        flashCloudSaveStatus('error');
        setCloudSaveError(err instanceof ApiError ? err.message : 'Gagal menyimpan PDF ke Cloud.');
      } finally {
        setCloudSaving(false);
      }
    },
    [activeDoc, checkFeatureAccess, flashCloudSaveStatus, addToast]
  );

  const handleOpenCloudFileInEditor = useCallback(
    async (file: CloudPdfFile) => {
      try {
        const res = await apiClient.getFileWithData(file.id);
        if (res.file.sessionJson) {
          try {
            const parsed = JSON.parse(res.file.sessionJson) as SerializedDocumentPayload;
            if (parsed && parsed.doc && Array.isArray(parsed.doc.pages) && parsed.doc.pages.length > 0) {
              const restoredDoc = await rehydrateDocumentPayload(parsed, {
                assignFreshIds: true,
                cloudFileId: res.file.id,
              });
              skipNextDirtyRef.current = true;
              setDocuments((prev) => [...prev, restoredDoc]);
              setActiveDocId(restoredDoc.id);
              setCurrentPage(1);
              setActiveTool('edit');
              setCompareMode(false);
              setSelectedQrRef(null);
              navigateTo('/');
              setSaveStatusText(`Dimuat dari Cloud (${res.file.title})`);
              addToast(`"${res.file.title}" dibuka dalam mode edit penuh!`, 'success');
              return;
            }
          } catch {
            // Fall through to PDF import fallback
          }
        }
        if (!res.file.pdfDataBase64) {
          addToast('Data PDF Cloud kosong atau rusak.', 'error');
          return;
        }
        const pdfFile = base64ToPdfFile(res.file.pdfDataBase64, res.file.fileName || `${res.file.title}.pdf`);
        navigateTo('/');
        await handleImportPdfFile(pdfFile);
      } catch (err) {
        addToast(err instanceof ApiError ? err.message : 'Gagal membuka file dari Cloud.', 'error');
      }
    },
    [navigateTo, handleImportPdfFile, addToast]
  );

  const handleRefreshCloudSessions = useCallback(async () => {
    if (!currentUser) return;
    setCloudSessionsLoading(true);
    setCloudSessionError(null);
    try {
      const res = await apiClient.listCloudSessions();
      setCloudSessions(res.sessions || []);
    } catch (err) {
      setCloudSessionError(err instanceof ApiError ? err.message : 'Gagal memuat daftar Sesi Cloud.');
    } finally {
      setCloudSessionsLoading(false);
    }
  }, [currentUser]);

  const handleOpenCloudSessionModal = useCallback(() => {
    if (!activeDoc) return;
    if (!currentUser) {
      addToast('Silakan masuk atau daftar akun untuk menyimpan Sesi Kerja ke Cloud.', 'info');
      handleOpenAuthModal('login');
      return;
    }
    if (!checkFeatureAccess('cloud_save')) return;
    setCloudSessionError(null);
    setCloudSessionModalOpen(true);
    void handleRefreshCloudSessions();
  }, [activeDoc, currentUser, checkFeatureAccess, handleOpenAuthModal, handleRefreshCloudSessions, addToast]);

  const handleSaveCloudSession = useCallback(
    async (opts: { title: string; updateExisting: boolean }) => {
      if (!activeDoc) return;
      if (!checkFeatureAccess('cloud_save')) return;
      const versionBeingSaved = changeVersionRef.current;
      setCloudSessionSaving(true);
      setCloudSessionStatus('saving');
      setCloudSessionError(null);
      try {
        const payload = serializeWorkspaceSession({
          docs: documents,
          activeDocId,
          currentPage,
          zoom,
          viewMode,
        });
        const sessionJson = JSON.stringify(payload);
        const totalPages = documents.reduce((s, d) => s + d.pages.length, 0);
        const thumbnailDataUrl = buildDocumentThumbnail(activeDoc);
        const res = await apiClient.saveCloudSession({
          sessionId: opts.updateExisting && activeCloudSessionId ? activeCloudSessionId : undefined,
          title: opts.title,
          tabCount: documents.length,
          totalPages,
          thumbnailDataUrl,
          sessionJson,
        });
        const nowTs = Date.now();
        const timeLabel = new Date(nowTs).toLocaleTimeString('id-ID');
        lastSavedVersionRef.current = Math.max(lastSavedVersionRef.current, versionBeingSaved);
        setHasUnsavedCloudChanges(changeVersionRef.current !== lastSavedVersionRef.current);
        setActiveCloudSessionId(res.session.id);
        setCloudLastAutoSavedAt(nowTs);
        setCloudLastSessionMsg(`Sesi "${res.session.title}" tersimpan (${timeLabel})`);
        if (cloudAutoSaveEnabled && currentUser) {
          setCloudNextAutoSaveAt(nowTs + CLOUD_AUTOSAVE_INTERVAL_MS);
        }
        setCloudSessions((prev) => {
          const without = prev.filter((x) => x.id !== res.session.id);
          return [res.session, ...without];
        });
        flashCloudSessionStatus('saved');
        setSaveStatusText(`Sesi Cloud tersimpan (${timeLabel})`);
        addToast(`Sesi "${res.session.title}" berhasil disimpan ke Cloud!`, 'success');
      } catch (err) {
        if (err instanceof ApiError && err.requiresPremium) {
          setCloudSessionModalOpen(false);
          setBlockedFeatureKey(err.featureKey || 'cloud_save');
          setPremiumModalOpen(true);
        }
        flashCloudSessionStatus('error');
        setCloudSessionError(err instanceof ApiError ? err.message : 'Gagal menyimpan Sesi Cloud.');
      } finally {
        setCloudSessionSaving(false);
      }
    },
    [
      activeDoc,
      documents,
      activeDocId,
      currentPage,
      zoom,
      viewMode,
      activeCloudSessionId,
      cloudAutoSaveEnabled,
      currentUser,
      checkFeatureAccess,
      flashCloudSessionStatus,
      addToast,
    ]
  );

  const handleRestoreCloudSession = useCallback(
    async (sessionItem: CloudSessionItem) => {
      setCloudSessionRestoringId(sessionItem.id);
      setCloudSessionError(null);
      try {
        const res = await apiClient.getCloudSessionWithData(sessionItem.id);
        if (!res.session.sessionJson) {
          throw new Error('Data sesi Cloud kosong.');
        }
        const parsed = JSON.parse(res.session.sessionJson) as SerializedWorkspaceSession;
        const restored = await rehydrateWorkspaceSession(parsed);
        if (restored.docs.length === 0) {
          throw new Error('Tidak ada dokumen di dalam sesi ini.');
        }
        skipNextDirtyRef.current = true;
        lastSavedVersionRef.current = changeVersionRef.current;
        setHasUnsavedCloudChanges(false);
        setDocuments(restored.docs);
        setActiveDocId(restored.activeDocId);
        setCurrentPage(restored.currentPage);
        setZoom(restored.zoom);
        setViewMode(restored.viewMode);
        setActiveTool('edit');
        setCompareMode(false);
        setSelectedQrRef(null);
        setUndoStack([]);
        setRedoStack([]);
        setActiveCloudSessionId(res.session.id);
        setCloudLastSessionMsg(`Sesi "${res.session.title}" dipulihkan`);
        setCloudSessionModalOpen(false);
        navigateTo('/');
        setSaveStatusText(`Sesi "${res.session.title}" dipulihkan`);
        addToast(`Sesi "${res.session.title}" dipulihkan (${restored.docs.length} tab, siap diedit)!`, 'success');
      } catch (err) {
        const msg = err instanceof ApiError || err instanceof Error ? err.message : 'Gagal memulihkan Sesi Cloud.';
        setCloudSessionError(msg);
        addToast(msg, 'error');
      } finally {
        setCloudSessionRestoringId(null);
      }
    },
    [navigateTo, addToast]
  );

  const handleDeleteCloudSession = useCallback(
    async (sessionId: string) => {
      try {
        await apiClient.deleteCloudSession(sessionId);
        setCloudSessions((prev) => prev.filter((x) => x.id !== sessionId));
        if (activeCloudSessionId === sessionId) setActiveCloudSessionId(null);
        addToast('Sesi Cloud dihapus.', 'success');
      } catch (err) {
        addToast(err instanceof ApiError ? err.message : 'Gagal menghapus Sesi Cloud.', 'error');
      }
    },
    [activeCloudSessionId, addToast]
  );

  const handleSaveLocalSession = useCallback(async () => {
    try {
      const payload = serializeWorkspaceSession({
        docs: documents,
        activeDocId,
        currentPage,
        zoom,
        viewMode,
      });
      await saveWorkspaceToLocalIdb(payload);
      setSaveStatusText(`Tersimpan (${new Date().toLocaleTimeString('id-ID')})`);
      addToast('Sesi kerja tersimpan di browser & siap dipulihkan.', 'success');
    } catch {
      setSaveStatusText(`Tersimpan ${new Date().toLocaleTimeString('id-ID')}`);
      addToast('Dokumen tersimpan pada sesi kerja saat ini.', 'success');
    }
  }, [documents, activeDocId, currentPage, zoom, viewMode, addToast]);

  const handleEditSharedFile = useCallback(
    async (file: SharedPdfFile) => {
      try {
        const pdfFile = base64ToPdfFile(file.pdfDataBase64, file.fileName || `${file.title}.pdf`);
        navigateTo('/');
        await handleImportPdfFile(pdfFile);
      } catch {
        addToast('Gagal memuat dokumen berbagi ke Editor.', 'error');
      }
    },
    [navigateTo, handleImportPdfFile, addToast]
  );

  const handleApplyExtractedEdits = useCallback(
    async (edits: ExtractedTextBatchEdit) => {
      if (!activeDoc) return;

      // Pre-generate crisp replacement QR images for any edited QR codes
      const qrDataUrlMap = new Map<string, string | null>();
      for (const qEdit of edits.qrUpdates) {
        const origQr = activeDoc.pages[qEdit.pageIndex]?.qrCodes?.find((q) => q.id === qEdit.qrId);
        if (!origQr) continue;
        const key = `${qEdit.pageIndex}:${qEdit.qrId}`;
        if (qEdit.data === origQr.origData) {
          qrDataUrlMap.set(key, null);
        } else {
          const url = await generateQrDataUrl(qEdit.data, 600, '#0f172a', '#ffffff');
          qrDataUrlMap.set(key, url);
        }
      }

      const textMap = new Map<string, string>();
      edits.textUpdates.forEach((u) => textMap.set(`${u.pageIndex}:${u.blockId}`, u.text));

      const htmlMapByPage = new Map<number, Array<{ elementIndex: number; text: string }>>();
      edits.htmlUpdates.forEach((u) => {
        const list = htmlMapByPage.get(u.pageIndex) || [];
        list.push({ elementIndex: u.elementIndex, text: u.text });
        htmlMapByPage.set(u.pageIndex, list);
      });

      const qrEditMap = new Map<string, string>();
      edits.qrUpdates.forEach((u) => qrEditMap.set(`${u.pageIndex}:${u.qrId}`, u.data));

      updateActiveDoc(
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p, pageIdx) => {
            let nextPage = p;

            // 1. Imported PDF text blocks — strictly preserve 100% original font, weight, size, scaleX, color & coords
            if (p.isImportedPdf && edits.textUpdates.some((u) => u.pageIndex === pageIdx)) {
              nextPage = {
                ...nextPage,
                textBlocks: nextPage.textBlocks.map((b) => {
                  const key = `${pageIdx}:${b.id}`;
                  if (!textMap.has(key)) return b;
                  const newText = textMap.get(key)!;
                  const isUnchangedFromOriginal =
                    newText === b.origText &&
                    b.x === b.origX &&
                    b.y === b.origY &&
                    b.fontSize === b.origFontSize &&
                    b.fontFamily === b.origFontFamily &&
                    b.fontWeight === b.origFontWeight &&
                    b.fontStyle === b.origFontStyle &&
                    b.color === b.origColor &&
                    b.letterSpacing === 0 &&
                    b.textDecoration === 'none';

                  return {
                    ...b,
                    text: newText,
                    edited: !isUnchangedFromOriginal,
                    deleted: false,
                  };
                }),
              };
            }

            // 2. Non-imported editable HTML blocks — preserve element styling & font
            const pageHtmlUpdates = htmlMapByPage.get(pageIdx);
            if (!p.isImportedPdf && pageHtmlUpdates && pageHtmlUpdates.length > 0) {
              try {
                const parser = new DOMParser();
                const parsed = parser.parseFromString(nextPage.html, 'text/html');
                const nodes = Array.from(parsed.querySelectorAll<HTMLElement>('[data-editable="true"]'));
                pageHtmlUpdates.forEach(({ elementIndex, text }) => {
                  if (nodes[elementIndex]) {
                    nodes[elementIndex].textContent = text;
                  }
                });
                nextPage = { ...nextPage, html: parsed.body.innerHTML };
              } catch {
                // Ignore parse issues
              }
            }

            // 3. Detected QR codes — replace crisply at exact original bounding box
            if (edits.qrUpdates.some((u) => u.pageIndex === pageIdx)) {
              nextPage = {
                ...nextPage,
                qrCodes: (nextPage.qrCodes || []).map((q) => {
                  const key = `${pageIdx}:${q.id}`;
                  if (!qrEditMap.has(key)) return q;
                  const newData = qrEditMap.get(key)!;
                  const isOriginal = newData === q.origData;
                  return {
                    ...q,
                    data: newData,
                    kind: classifyQrKind(newData),
                    edited: !isOriginal,
                    replacementDataUrl: isOriginal ? null : qrDataUrlMap.get(key) || null,
                  };
                }),
              };
            }

            return nextPage;
          }),
        }),
        true
      );

      const textTotal = edits.textUpdates.length + edits.htmlUpdates.length;
      const qrTotal = edits.qrUpdates.length;
      const parts: string[] = [];
      if (textTotal > 0) parts.push(`${textTotal} teks`);
      if (qrTotal > 0) parts.push(`${qrTotal} QR Code`);
      addToast(`${parts.join(' & ')} berhasil diperbarui — font & posisi asli tetap 100% identik!`, 'success');
    },
    [activeDoc, updateActiveDoc, addToast]
  );

  const handleCopyExtractedText = useCallback(
    async (textToCopy: string) => {
      try {
        await navigator.clipboard.writeText(textToCopy);
        addToast('Seluruh teks dokumen berhasil disalin ke clipboard', 'success');
      } catch {
        addToast('Gagal menyalin otomatis. Silakan blok dan salin manual.', 'error');
      }
    },
    [addToast]
  );

  // Find & Replace
  const clearFindHighlights = useCallback(() => {
    document.querySelectorAll('.search-match-highlight, .search-match-active').forEach((el) => {
      el.classList.remove('search-match-highlight', 'search-match-active');
    });
  }, []);

  const runFind = useCallback(
    (query: string) => {
      clearFindHighlights();
      const q = query.trim().toLowerCase();
      if (!q) {
        setFindMatches([]);
        setFindIndex(-1);
        return;
      }
      const matched: HTMLElement[] = [];
      document
        .querySelectorAll<HTMLElement>('[data-editable="true"], .pdf-text-block, .overlay-text-box')
        .forEach((el) => {
          const clone = el.cloneNode(true) as HTMLElement;
          clone.querySelectorAll('.pdf-text-drag-handle').forEach((h) => h.remove());
          if ((clone.innerText || '').toLowerCase().includes(q)) {
            el.classList.add('search-match-highlight');
            matched.push(el);
          }
        });
      setFindMatches(matched);
      if (matched.length > 0) {
        setFindIndex(0);
        matched[0].classList.add('search-match-active');
        matched[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        setFindIndex(-1);
      }
    },
    [clearFindHighlights]
  );

  const handleNavigateFind = useCallback(
    (dir: number) => {
      if (findMatches.length === 0) return;
      findMatches.forEach((el) => el.classList.remove('search-match-active'));
      const next = (findIndex + dir + findMatches.length) % findMatches.length;
      setFindIndex(next);
      findMatches[next].classList.add('search-match-active');
      findMatches[next].scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    [findMatches, findIndex]
  );

  const replaceInElement = useCallback(
    (el: HTMLElement, query: string, replacement: string): boolean => {
      const regex = new RegExp(escapeRegExp(query), 'gi');
      if (el.classList.contains('pdf-text-block')) {
        const pageIdx = parseInt(el.dataset.pageIndex || '0', 10);
        const blockId = el.dataset.blockId || '';
        const block = activeDoc?.pages[pageIdx]?.textBlocks.find((b) => b.id === blockId);
        if (!block || !regex.test(block.text)) return false;
        const updated = block.text.replace(new RegExp(escapeRegExp(query), 'gi'), replacement);
        handleEditPdfBlock(pageIdx, blockId, { text: updated, edited: true });
        return true;
      }
      if (!regex.test(el.innerText)) return false;
      el.innerText = el.innerText.replace(new RegExp(escapeRegExp(query), 'gi'), replacement);
      return true;
    },
    [activeDoc, handleEditPdfBlock]
  );

  const handleReplaceCurrent = useCallback(() => {
    const q = findQuery.trim();
    if (!q || findIndex < 0 || !findMatches[findIndex]) return;
    if (replaceInElement(findMatches[findIndex], q, replaceText)) {
      addToast('Teks berhasil diganti (font asli tetap 100% identik)', 'success');
      window.setTimeout(() => runFind(q), 60);
    }
  }, [findQuery, findIndex, findMatches, replaceText, replaceInElement, addToast, runFind]);

  const handleReplaceAll = useCallback(() => {
    const q = findQuery.trim();
    if (!q || findMatches.length === 0) return;
    let count = 0;
    findMatches.forEach((el) => {
      if (replaceInElement(el, q, replaceText)) count++;
    });
    if (count > 0) {
      addToast(`${count} blok teks berhasil diganti`, 'success');
      window.setTimeout(() => runFind(q), 60);
    }
  }, [findQuery, findMatches, replaceText, replaceInElement, addToast, runFind]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        pdfFileInputRef.current?.click();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSaveStatusText(`Tersimpan ${new Date().toLocaleTimeString('id-ID')}`);
        addToast('Dokumen tersimpan pada sesi kerja', 'success');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen((prev) => {
          if (prev) clearFindHighlights();
          return !prev;
        });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        const isEditable = (e.target as HTMLElement)?.isContentEditable;
        if (!isEditable && tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        const tag = (e.target as HTMLElement)?.tagName;
        const isEditable = (e.target as HTMLElement)?.isContentEditable;
        if (!isEditable && tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addToast, clearFindHighlights, handleUndo, handleRedo]);

  // Ctrl+Wheel smooth zoom inside workspace
  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoom((z) => Math.max(30, Math.min(350, z + (e.deltaY < 0 ? 12 : -12))));
      }
    };
    ws.addEventListener('wheel', onWheel, { passive: false });
    return () => ws.removeEventListener('wheel', onWheel);
  }, []);

  // Synchronously anchor scroll position right after zoom commits (zero jump on pinch / double-tap)
  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    const ws = workspaceRef.current;
    if (!anchor || !ws) return;
    pendingZoomAnchorRef.current = null;
    const pageEl = document.getElementById(anchor.pageElId);
    if (!pageEl) return;
    const rect = pageEl.getBoundingClientRect();
    const curScreenX = rect.left + anchor.normX * rect.width;
    const curScreenY = rect.top + anchor.normY * rect.height;
    ws.scrollLeft += curScreenX - anchor.screenX;
    ws.scrollTop += curScreenY - anchor.screenY;
  }, [zoom]);

  // Native-feeling 60fps Two-Finger Pinch-to-Zoom + Double-Tap Zoom on touch devices
  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws) return;

    const findAnchorOnPage = (clientX: number, clientY: number) => {
      const shells = Array.from(ws.querySelectorAll<HTMLElement>('.pdf-page-shell'));
      if (shells.length === 0) return null;
      let best = shells[0];
      let bestDist = Infinity;
      for (const sh of shells) {
        const r = sh.getBoundingClientRect();
        const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
        if (dy < bestDist) {
          bestDist = dy;
          best = sh;
        }
      }
      const rect = best.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        pageElId: best.id,
        normX: (clientX - rect.left) / rect.width,
        normY: (clientY - rect.top) / rect.height,
      };
    };

    let pinchActive = false;
    let startDist = 1;
    let startZoom = 100;
    let startMidX = 0;
    let startMidY = 0;
    let lastMidX = 0;
    let lastMidY = 0;
    let originX = 0;
    let originY = 0;
    let previewZoom = 100;
    let startAnchor: { pageElId: string; normX: number; normY: number } | null = null;
    let hudTimer: number | null = null;

    // Double-tap tracking
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    let singleTouchMoved = false;

    const showHud = (val: number) => {
      const hud = pinchHudRef.current;
      if (!hud) return;
      hud.textContent = `${val}%`;
      hud.style.opacity = '1';
      if (hudTimer) window.clearTimeout(hudTimer);
      hudTimer = window.setTimeout(() => {
        if (pinchHudRef.current) pinchHudRef.current.style.opacity = '0';
      }, 850);
    };

    const hideHud = () => {
      const hud = pinchHudRef.current;
      if (!hud) return;
      if (hudTimer) window.clearTimeout(hudTimer);
      hudTimer = window.setTimeout(() => {
        if (pinchHudRef.current) pinchHudRef.current.style.opacity = '0';
      }, 420);
    };

    const onTouchStart = (e: TouchEvent) => {
      const container = pagesContainerRef.current;
      if (!container) return;

      if (e.touches.length === 2) {
        e.preventDefault();
        panStateRef.current.active = false;
        singleTouchMoved = true;

        // Blur active editable element so virtual keyboard doesn't jump during pinch zoom
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && container.contains(activeEl) && activeEl.isContentEditable) {
          activeEl.blur();
        }

        const [t1, t2] = [e.touches[0], e.touches[1]];
        startDist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        startMidX = (t1.clientX + t2.clientX) / 2;
        startMidY = (t1.clientY + t2.clientY) / 2;
        lastMidX = startMidX;
        lastMidY = startMidY;
        startZoom = zoomRef.current;
        previewZoom = startZoom;

        const cRect = container.getBoundingClientRect();
        originX = startMidX - cRect.left;
        originY = startMidY - cRect.top;
        startAnchor = findAnchorOnPage(startMidX, startMidY);

        pinchActive = true;
        container.classList.add('is-pinching');
        container.style.willChange = 'transform';
        container.style.transformOrigin = `${originX}px ${originY}px`;
        showHud(previewZoom);
      } else if (e.touches.length === 1) {
        singleTouchMoved = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const container = pagesContainerRef.current;
      if (!container) return;

      if (pinchActive && e.touches.length === 2) {
        e.preventDefault();
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const curMidX = (t1.clientX + t2.clientX) / 2;
        const curMidY = (t1.clientY + t2.clientY) / 2;
        lastMidX = curMidX;
        lastMidY = curMidY;

        const rawZoom = startZoom * (dist / startDist);
        previewZoom = Math.max(30, Math.min(350, Math.round(rawZoom)));
        const effectiveRatio = previewZoom / startZoom;
        const dx = curMidX - startMidX;
        const dy = curMidY - startMidY;

        container.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${effectiveRatio})`;
        showHud(previewZoom);
      } else if (e.touches.length === 1) {
        singleTouchMoved = true;
      }
    };

    const finishPinch = () => {
      if (!pinchActive) return;
      pinchActive = false;
      const container = pagesContainerRef.current;
      if (container) {
        container.style.transform = '';
        container.style.transformOrigin = '';
        container.style.willChange = '';
        container.classList.remove('is-pinching');
      }
      hideHud();

      if (previewZoom !== startZoom && startAnchor) {
        pendingZoomAnchorRef.current = {
          ...startAnchor,
          screenX: lastMidX,
          screenY: lastMidY,
        };
        setZoom(previewZoom);
      } else if (previewZoom !== startZoom) {
        setZoom(previewZoom);
      } else {
        // Pure two-finger pan without zoom delta
        ws.scrollLeft -= lastMidX - startMidX;
        ws.scrollTop -= lastMidY - startMidY;
      }
      startAnchor = null;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinchActive && e.touches.length < 2) {
        finishPinch();
        return;
      }

      // Double-tap quick zoom on non-interactive canvas area (when not typing in a focused text block)
      if (!pinchActive && !singleTouchMoved && e.touches.length === 0 && e.changedTouches.length === 1) {
        const target = e.target as HTMLElement | null;
        const isInteractiveTarget = Boolean(
          target?.closest('button, input, textarea, select, .qr-code-box, .overlay-item, .pdf-text-drag-handle')
        );
        const isTypingFocused = Boolean(
          document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable
        );
        if (!isInteractiveTarget && !isTypingFocused && target?.closest('.pdf-page')) {
          const touch = e.changedTouches[0];
          const now = Date.now();
          const dist = Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY);
          if (now - lastTapTime < 280 && dist < 32) {
            lastTapTime = 0;
            const fitW = computeFitWidth();
            const cur = zoomRef.current;
            const nextZoom = cur <= fitW + 18 ? Math.min(240, Math.max(150, Math.round(fitW * 2.3))) : fitW;
            const anchor = findAnchorOnPage(touch.clientX, touch.clientY);
            if (anchor) {
              pendingZoomAnchorRef.current = {
                ...anchor,
                screenX: touch.clientX,
                screenY: touch.clientY,
              };
            }
            showHud(nextZoom);
            hideHud();
            setZoom(nextZoom);
          } else {
            lastTapTime = now;
            lastTapX = touch.clientX;
            lastTapY = touch.clientY;
          }
        }
      }
    };

    ws.addEventListener('touchstart', onTouchStart, { passive: false });
    ws.addEventListener('touchmove', onTouchMove, { passive: false });
    ws.addEventListener('touchend', onTouchEnd, { passive: true });
    ws.addEventListener('touchcancel', finishPinch, { passive: true });

    return () => {
      ws.removeEventListener('touchstart', onTouchStart);
      ws.removeEventListener('touchmove', onTouchMove);
      ws.removeEventListener('touchend', onTouchEnd);
      ws.removeEventListener('touchcancel', finishPinch);
      if (hudTimer) window.clearTimeout(hudTimer);
    };
  }, [computeFitWidth]);

  // Global drag & drop PDF import
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current += 1;
      setDragOver(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragOver(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragOver(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) void handleImportPdfFile(file);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleImportPdfFile]);

  // Workspace Hand Tool panning (Mouse + Touch)
  const beginPan = (pageX: number, pageY: number) => {
    if (activeTool !== 'hand' || !workspaceRef.current) return;
    panStateRef.current = {
      active: true,
      startX: pageX,
      startY: pageY,
      scrollLeft: workspaceRef.current.scrollLeft,
      scrollTop: workspaceRef.current.scrollTop,
    };
  };

  const movePan = (pageX: number, pageY: number) => {
    if (!panStateRef.current.active || !workspaceRef.current) return;
    workspaceRef.current.scrollLeft = panStateRef.current.scrollLeft - (pageX - panStateRef.current.startX);
    workspaceRef.current.scrollTop = panStateRef.current.scrollTop - (pageY - panStateRef.current.startY);
  };

  const endPan = () => {
    panStateRef.current.active = false;
  };

  // Workspace scroll -> track active page in continuous view
  const handleWorkspaceScroll = () => {
    if (viewMode !== 'continuous' || !workspaceRef.current || !activeDoc) return;
    const wsRect = workspaceRef.current.getBoundingClientRect();
    let bestPage = currentPage;
    let bestDist = Infinity;
    for (let i = 0; i < activeDoc.pages.length; i++) {
      const el = document.getElementById(`page-shell-${i + 1}`);
      if (!el) continue;
      const dist = Math.abs(el.getBoundingClientRect().top - wsRect.top - 32);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = i + 1;
      }
    }
    if (bestPage !== currentPage) setCurrentPage(bestPage);
  };

  const visiblePages = useMemo(() => {
    if (!activeDoc) return [];
    if (viewMode === 'single') {
      const idx = Math.max(0, Math.min(activeDoc.pages.length - 1, currentPage - 1));
      return [{ page: activeDoc.pages[idx], pageIndex: idx }];
    }
    return activeDoc.pages.map((page, pageIndex) => ({ page, pageIndex }));
  }, [activeDoc, viewMode, currentPage]);

  const workspaceCursor =
    activeTool === 'hand'
      ? 'cursor-hand'
      : ['addText', 'note', 'stamp', 'shape', 'signature', 'draw', 'highlight', 'redact', 'qrcode'].includes(activeTool)
        ? 'cursor-crosshair'
        : 'cursor-default';

  const sharedModalsAndToasts = (
    <>
      <AuthModal
        open={authModalOpen}
        initialTab={authInitialTab}
        googleOAuthConfigured={googleOAuthConfigured}
        emailDeliveryConfigured={emailDeliveryConfigured}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user, msg) => {
          setCurrentUser(user);
          setAuthModalOpen(false);
          addToast(msg, 'success');
          void refreshBootstrap();
        }}
        onRefreshBootstrap={refreshBootstrap}
      />

      <PremiumVoucherModal
        open={premiumModalOpen}
        user={currentUser}
        features={features}
        planSettings={planSettings}
        planPackages={planPackages}
        blockedFeatureKey={blockedFeatureKey}
        featureUnlocks={featureUnlocks}
        nowMs={nowMs}
        onWatchAdToUnlock={(feature) => {
          setPendingAdFeatureUnlock(feature);
        }}
        onClose={() => {
          setPremiumModalOpen(false);
          setBlockedFeatureKey(null);
        }}
        onOpenLogin={() => {
          setPremiumModalOpen(false);
          handleOpenAuthModal('login');
        }}
        onUserUpdated={(user, msg) => {
          setCurrentUser(user);
          addToast(msg, 'success');
        }}
      />

      <CloudSaveModal
        open={cloudSaveModalOpen}
        defaultTitle={activeDoc?.name || 'Dokumen PDF'}
        defaultPublic={cloudSaveDefaultPublic}
        existingCloudFileId={activeDoc?.cloudFileId || null}
        pageCount={activeDoc?.pages.length || 1}
        saving={cloudSaving}
        savedFile={cloudSavedFile}
        error={cloudSaveError}
        onClose={() => setCloudSaveModalOpen(false)}
        onSave={(opts) => void handleExecuteCloudSave(opts)}
        onOpenDashboard={() => {
          setCloudSaveModalOpen(false);
          navigateTo('/dashboard');
        }}
        onToast={addToast}
      />

      <CloudSessionModal
        open={cloudSessionModalOpen}
        defaultTitle={activeDoc?.name || 'Sesi Kerja PDF'}
        tabCount={documents.length}
        totalPages={documents.reduce((s, d) => s + d.pages.length, 0)}
        activeCloudSessionId={activeCloudSessionId}
        saving={cloudSessionSaving}
        loadingList={cloudSessionsLoading}
        restoringId={cloudSessionRestoringId}
        sessions={cloudSessions}
        error={cloudSessionError}
        autoSaveEnabled={cloudAutoSaveEnabled}
        autoLoadEnabled={cloudAutoLoadEnabled}
        autoSaveStatus={cloudSessionStatus}
        nextAutoSaveAt={cloudNextAutoSaveAt}
        lastAutoSavedAt={cloudLastAutoSavedAt}
        hasUnsavedChanges={hasUnsavedCloudChanges}
        lastActionMessage={cloudLastSessionMsg}
        onToggleAutoSave={handleToggleCloudAutoSave}
        onToggleAutoLoad={handleToggleCloudAutoLoad}
        onClose={() => setCloudSessionModalOpen(false)}
        onRefresh={() => void handleRefreshCloudSessions()}
        onSaveSession={(opts) => void handleSaveCloudSession(opts)}
        onRestoreSession={(ses) => void handleRestoreCloudSession(ses)}
        onDeleteSession={(id) => void handleDeleteCloudSession(id)}
        onOpenDashboardSessions={() => {
          setCloudSessionModalOpen(false);
          navigateTo('/dashboard');
        }}
      />

      <RewardedAdDownloadModal
        open={Boolean(pendingAdFeatureUnlock || pendingAdDownload)}
        mode={pendingAdFeatureUnlock ? 'unlock_feature' : 'download'}
        featureLabel={pendingAdFeatureUnlock?.label}
        unlockDurationText={
          pendingAdFeatureUnlock ? formatUnlockDurationText(pendingAdFeatureUnlock.adUnlockMinutes) : undefined
        }
        fileName={pendingAdDownload?.fileName || 'Dokumen.pdf'}
        seoAds={seoAds}
        onClose={() => {
          if (pendingAdFeatureUnlock) setPendingAdFeatureUnlock(null);
          else setPendingAdDownload(null);
        }}
        onCompleteDownload={() => {
          if (pendingAdFeatureUnlock) {
            void handleCompleteAdFeatureUnlock();
            return;
          }
          const action = pendingAdDownload?.proceed;
          setPendingAdDownload(null);
          if (action) action();
        }}
        onOpenUpgrade={() => {
          setBlockedFeatureKey(pendingAdFeatureUnlock?.featureKey || 'ad_free');
          setPendingAdFeatureUnlock(null);
          setPendingAdDownload(null);
          setPremiumModalOpen(true);
        }}
      />

      {/* Toast Stack */}
      <div className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-12 left-3 right-3 sm:left-auto sm:right-4 z-[60] flex flex-col gap-2 pointer-events-none sm:max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2 px-3.5 py-2.5 rounded-2xl shadow-lg text-xs font-medium border backdrop-blur-md ${
              t.type === 'success'
                ? 'bg-emerald-950/95 text-emerald-50 border-emerald-800'
                : t.type === 'error'
                  ? 'bg-red-950/95 text-red-50 border-red-800'
                  : 'bg-slate-900/95 text-slate-50 border-slate-700'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-foxit-400 shrink-0 mt-0.5" />
            )}
            <span className="leading-snug flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </>
  );

  if (route.view === 'share') {
    return (
      <>
        <ShareViewer
          token={route.token}
          branding={branding}
          onBackToEditor={() => navigateTo('/')}
          onEditSharedFile={handleEditSharedFile}
          onToast={addToast}
        />
        {sharedModalsAndToasts}
      </>
    );
  }

  if (route.view === 'dashboard') {
    return (
      <>
        <UserDashboard
          user={currentUser}
          authLoading={bootstrapLoading}
          features={features}
          planSettings={planSettings}
          planPackages={planPackages}
          branding={branding}
          emailDeliveryConfigured={emailDeliveryConfigured}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onNavigateEditor={() => navigateTo('/')}
          onNavigateAdmin={() => navigateTo('/admin')}
          onOpenLogin={() => handleOpenAuthModal('login')}
          onOpenPremiumModal={() => {
            setBlockedFeatureKey(null);
            setPremiumModalOpen(true);
          }}
          onOpenCloudSave={handleOpenCloudSave}
          onOpenCloudSessionModal={handleOpenCloudSessionModal}
          onOpenCloudFileInEditor={handleOpenCloudFileInEditor}
          onRestoreCloudSession={handleRestoreCloudSession}
          onUserUpdated={(u, msg) => {
            setCurrentUser(u);
            addToast(msg, 'success');
          }}
          onLogout={handleLogout}
          onToast={addToast}
        />
        {sharedModalsAndToasts}
      </>
    );
  }

  if (route.view === 'admin') {
    return (
      <>
        <AdminPanel
          user={currentUser}
          authLoading={bootstrapLoading}
          features={features}
          planSettings={planSettings}
          planPackages={planPackages}
          branding={branding}
          seoAds={seoAds}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onNavigateEditor={() => navigateTo('/')}
          onNavigateDashboard={() => navigateTo('/dashboard')}
          onOpenAdminLogin={() => handleOpenAuthModal('login')}
          onFeaturesUpdated={setFeatures}
          onPlanSettingsUpdated={setPlanSettings}
          onPlanPackagesUpdated={setPlanPackages}
          onBrandingUpdated={setBranding}
          onSeoAdsUpdated={setSeoAds}
          onLogout={handleLogout}
          onToast={addToast}
        />
        {sharedModalsAndToasts}
      </>
    );
  }

  if (route.view === 'info') {
    return (
      <>
        <InfoPagesView
          activePage={route.page}
          branding={branding}
          user={currentUser}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onSelectPage={(page: InfoPageKey) => navigateTo(`/${page}`)}
          onBackToEditor={() => navigateTo('/')}
          onOpenPremium={() => {
            setBlockedFeatureKey(null);
            setPremiumModalOpen(true);
          }}
          onToast={addToast}
        />
        {sharedModalsAndToasts}
      </>
    );
  }

  return (
    <div className="h-[100dvh] w-screen overflow-hidden flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-100">
      {/* Hidden File Inputs */}
      <input
        ref={pdfFileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportPdfFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={imgFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImageUpload(f);
          e.target.value = '';
        }}
      />

      {/* Top Header + Mobile Switcher + Ribbon */}
      <header className="no-print shrink-0 z-40 shadow-xs">
        <HeaderBar
          documents={documents}
          activeDocId={activeDocId}
          darkMode={darkMode}
          user={currentUser}
          branding={branding}
          activeAdUnlocks={activeAdUnlockList}
          nowMs={nowMs}
          isLoading={bootstrapLoading}
          onToggleLeftSidebar={() => {
            setLeftSidebarOpen((o) => !o);
            if (window.innerWidth < 1024) setRightSidebarOpen(false);
          }}
          onToggleFind={() => {
            setFindOpen((prev) => {
              if (prev) clearFindHighlights();
              return !prev;
            });
          }}
          onOpenScannerModal={() => {
            if (!checkFeatureAccess('camera_scanner')) return;
            setScannerModalOpen(true);
          }}
          onSwitchDoc={(id) => {
            setActiveDocId(id);
            setCurrentPage(1);
            setCompareMode(false);
            setHighlightedFontId(null);
            setSelectedQrRef(null);
            setActivePdfBlockRef(null);
            setFloatingToolbarVisible(false);
          }}
          onCloseDoc={handleCloseDoc}
          onCreateNewDoc={handleCreateNewDoc}
          onOpenCloudSave={handleOpenCloudSave}
          onOpenPremium={() => {
            setBlockedFeatureKey(null);
            setPremiumModalOpen(true);
          }}
          onOpenInfoPage={(page: InfoPageKey) => navigateTo(`/${page}`)}
          onOpenLogin={handleOpenAuthModal}
          onOpenDashboard={() => navigateTo('/dashboard')}
          onOpenAdmin={() => navigateTo('/admin')}
          onLogout={() => void handleLogout()}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
        />

        {/* Mobile / Tablet Document Switcher Strip (< lg) */}
        <div className="lg:hidden px-2.5 py-1.5 bg-slate-50/95 dark:bg-slate-900/95 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
          {bootstrapLoading ? (
            <>
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <div className="w-40 h-7 rounded-full skeleton-shimmer shrink-0" />
                <div className="w-7 h-7 rounded-full skeleton-shimmer shrink-0" />
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <div className="w-11 h-7 rounded-lg skeleton-shimmer" />
                <div className="w-11 h-7 rounded-lg skeleton-shimmer" />
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 flex-1">
                {documents.map((d) => {
                  const isActive = d.id === activeDocId;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setActiveDocId(d.id);
                        setCurrentPage(1);
                        setCompareMode(false);
                        setHighlightedFontId(null);
                        setSelectedQrRef(null);
                      }}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold shrink-0 max-w-[165px] transition-colors ${
                        isActive
                          ? 'bg-foxit-500/12 border-foxit-500/40 text-foxit-700 dark:text-foxit-300'
                          : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <FileText className="w-3 h-3 shrink-0" />
                      <span className="truncate">{d.name}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={handleCreateNewDoc}
                  title="Dokumen Baru"
                  className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setLeftTab('fonts');
                    setLeftSidebarOpen(true);
                    setRightSidebarOpen(false);
                  }}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 whitespace-nowrap"
                >
                  <Type className="w-3 h-3 text-foxit-500" />
                  <span className="tabular-nums">{activeDoc?.detectedFonts.length || 0}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLeftTab('qrcodes');
                    setLeftSidebarOpen(true);
                    setRightSidebarOpen(false);
                  }}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap"
                >
                  <QrCode className="w-3 h-3" />
                  <span className="tabular-nums">{totalQrCount}</span>
                </button>
              </div>
            </>
          )}
        </div>

        <RibbonBar
          activeRibbon={activeRibbon}
          activeTool={activeTool}
          activeStamp={activeStamp}
          activeShape={activeShape}
          hasWatermark={Boolean(activeDoc?.watermark.text)}
          hasSecurityActive={Boolean(
            activeDoc?.security?.enabled || activeDoc?.metadata?.stripMetadata
          )}
          hasPageFilter={
            !isDefaultPageFilter(activeDoc?.pages?.[Math.max(0, currentPage - 1)]?.pageFilter)
          }
          compareMode={compareMode}
          isFontLocked={isDocFontLocked}
          hasImportedPdfBlocks={hasImportedPdfBlocks}
          qrCount={totalQrCount}
          showQrOverlays={showQrOverlays}
          zoom={zoom}
          viewMode={viewMode}
          leftSidebarOpen={leftSidebarOpen}
          rightSidebarOpen={rightSidebarOpen}
          darkMode={darkMode}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          saveStatusText={saveStatusText}
          isLoading={bootstrapLoading}
          cloudSessionStatus={cloudSessionStatus}
          cloudSaveStatus={cloudSaveStatus}
          cloudAutoSaveActive={cloudAutoSaveEnabled && Boolean(currentUser)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSwitchRibbon={setActiveRibbon}
          onSetTool={(tool) => {
            if ((tool === 'redact' || tool === 'crop') && !checkFeatureAccess('redact_crop')) return;
            setActiveTool(tool);
            setFloatingToolbarVisible(false);
            if (tool === 'crop') {
              setCompareMode(false);
              addToast('Seret sudut bingkai untuk memotong halaman atau menyimpannya sebagai PNG.', 'info');
            }
          }}
          onSelectStamp={(stamp) => {
            setActiveStamp(stamp);
            setActiveTool('stamp');
            addToast(`Stempel "${stamp}" dipilih — klik halaman untuk menempelkannya`, 'info');
          }}
          onOpenCustomStamp={() => {
            setEditingCustomStamp(null);
            setCustomStampModalOpen(true);
          }}
          onSelectShape={(shape) => {
            setActiveShape(shape);
            setActiveTool('shape');
            addToast('Klik pada halaman untuk menambahkan bentuk', 'info');
          }}
          onImportPdf={() => pdfFileInputRef.current?.click()}
          onSave={() => void handleSaveLocalSession()}
          onOpenCloudSession={handleOpenCloudSessionModal}
          onOpenCloudSave={handleOpenCloudSave}
          onOpenPageFilter={() => setPageFilterModalOpen((v) => !v)}
          onOpenExportModal={() => setExportModalOpen(true)}
          onPrint={() => window.print()}
          onOpenShareModal={handleOpenShareModal}
          onOpenCompressModal={() => {
            if (!checkFeatureAccess('compress_pdf')) return;
            setCompressModalOpen(true);
          }}
          onToggleCompareMode={handleToggleCompareMode}
          onToggleGlobalFontLock={handleToggleGlobalFontLock}
          onOpenSignature={() => {
            if (!checkFeatureAccess('signature')) return;
            setSigModalOpen(true);
          }}
          onScanQrCodes={handleScanQrCodes}
          onOpenQrGenerator={() => {
            if (!checkFeatureAccess('qr_tools')) return;
            setQrModalOpen(true);
          }}
          onToggleQrOverlays={() => setShowQrOverlays((v) => !v)}
          onToggleFind={() => {
            setFindOpen((prev) => {
              if (prev) clearFindHighlights();
              return !prev;
            });
          }}
          onOpenTextExtractor={handleOpenTextExtractor}
          onUploadImage={() => imgFileInputRef.current?.click()}
          onClearCanvas={handleClearCanvas}
          onAddPage={handleAddPage}
          onDuplicatePage={handleDuplicatePage}
          onOpenMergeModal={() => {
            if (!checkFeatureAccess('merge_split')) return;
            setMergeModalOpen(true);
          }}
          onOpenSplitModal={() => {
            if (!checkFeatureAccess('merge_split')) return;
            setSplitModalOpen(true);
          }}
          onRotatePage={handleRotatePage}
          onMovePage={(dir) => handleMovePageByIndex(currentPage - 1, dir)}
          onOpenHeaderFooter={() => setHeaderFooterModalOpen(true)}
          onDeletePage={handleDeletePage}
          onOpenWatermark={() => {
            if (!checkFeatureAccess('watermark')) return;
            setWatermarkModalOpen(true);
          }}
          onOpenSecurityModal={() => {
            if (!checkFeatureAccess('security_encrypt')) return;
            setSecurityModalOpen(true);
          }}
          onFitWidth={handleFitWidth}
          onFitPage={handleFitPage}
          onSetZoom={(z) => setZoom(Math.max(30, Math.min(350, z)))}
          onSetViewMode={setViewMode}
          onToggleLeftSidebar={() => {
            setLeftSidebarOpen((o) => !o);
            if (window.innerWidth < 1024) setRightSidebarOpen(false);
          }}
          onToggleRightSidebar={() => {
            setRightSidebarOpen((o) => !o);
            if (window.innerWidth < 1024) setLeftSidebarOpen(false);
          }}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onOpenInfoPage={(page: InfoPageKey) => navigateTo(`/${page}`)}
        />
      </header>

      {/* Main Workspace Area */}
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {activeDoc && (
          <LeftSidebar
            doc={activeDoc}
            isOpen={leftSidebarOpen}
            activeTab={leftTab}
            currentPage={currentPage}
            highlightedFontId={highlightedFontId}
            selectedQrId={selectedQrRef?.qrId || null}
            onSelectTab={(tab) => {
              if (leftSidebarOpen && leftTab === tab && window.innerWidth >= 1024) {
                setLeftSidebarOpen(false);
              } else {
                setLeftTab(tab);
                setLeftSidebarOpen(true);
              }
            }}
            onClose={() => setLeftSidebarOpen(false)}
            onGoToPage={(num) => {
              handleGoToPage(num);
              if (window.innerWidth < 1024) setLeftSidebarOpen(false);
            }}
            onMovePage={handleMovePageByIndex}
            onDeleteOverlay={handleDeleteOverlay}
            onHighlightFont={(fontId) => {
              setHighlightedFontId(fontId);
              if (fontId) {
                addToast('Blok teks dengan font terpilih disorot di halaman', 'info');
              }
            }}
            onSelectQrCode={handleSelectQrCode}
            onCopyQrData={(data) => void handleCopyQrData(data)}
            onRescanQr={handleScanQrCodes}
            onOpenInfoPage={(page: InfoPageKey) => navigateTo(`/${page}`)}
          />
        )}

        {/* Scrollable Studio Dot-Grid Document Viewport (supports 2-finger pinch-to-zoom & full pan) */}
        <main
          ref={workspaceRef}
          id="workspace-scroll"
          onMouseDown={(e) => beginPan(e.pageX, e.pageY)}
          onMouseMove={(e) => {
            if (panStateRef.current.active) e.preventDefault();
            movePan(e.pageX, e.pageY);
          }}
          onMouseUp={endPan}
          onMouseLeave={endPan}
          onTouchStart={(e) => {
            if (e.touches.length === 1 && e.touches[0]) beginPan(e.touches[0].pageX, e.touches[0].pageY);
          }}
          onTouchMove={(e) => {
            if (panStateRef.current.active && e.touches.length === 1 && e.touches[0]) {
              movePan(e.touches[0].pageX, e.touches[0].pageY);
            }
          }}
          onTouchEnd={endPan}
          onScroll={handleWorkspaceScroll}
          className={`flex-1 overflow-auto studio-canvas-bg relative py-3.5 sm:py-6 px-2.5 sm:px-6 ${workspaceCursor}`}
        >
          {/* Live Pinch-to-Zoom HUD indicator (transient bottom-center pill inside workspace so it never overlaps toolbar or headings) */}
          <div
            ref={pinchHudRef}
            aria-hidden="true"
            className="no-print fixed left-1/2 bottom-40 lg:bottom-14 -translate-x-1/2 z-50 px-3 py-1 rounded-full bg-slate-900/85 text-white font-mono text-xs font-bold tabular-nums shadow-lg pointer-events-none transition-opacity duration-200"
            style={{ opacity: 0 }}
          >
            {zoom}%
          </div>

          {/* Before / After Comparison Quick Control Bar */}
          {compareMode && (
            <div className="no-print sticky top-2 z-30 w-full max-w-2xl mx-auto mb-3 px-3.5 py-2 rounded-2xl bg-slate-900/95 text-white backdrop-blur-md border border-slate-700/80 shadow-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Columns2 className="w-4 h-4 text-foxit-400 shrink-0" />
                <span className="font-semibold whitespace-nowrap">Bandingkan Asli vs Hasil Edit</span>
                <span className="hidden sm:inline text-slate-400 tabular-nums">({compareSplit}% Asli)</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setCompareSplit(100)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    compareSplit >= 95 ? 'bg-foxit-500 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  Asli 100%
                </button>
                <button
                  type="button"
                  onClick={() => setCompareSplit(50)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors tabular-nums ${
                    compareSplit > 35 && compareSplit < 65
                      ? 'bg-foxit-500 text-white'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  50 / 50
                </button>
                <button
                  type="button"
                  onClick={() => setCompareSplit(0)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    compareSplit <= 5 ? 'bg-foxit-500 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  Hasil Edit
                </button>
                <button
                  type="button"
                  onClick={() => setCompareMode(false)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white"
                >
                  Selesai
                </button>
              </div>
            </div>
          )}

          {/* Compact Detected Font + QR Code Info Strip on Imported PDFs */}
          {activeDoc && !compareMode && (activeDoc.detectedFonts.length > 0 || totalQrCount > 0) && (
            <div className="no-print w-full max-w-3xl mx-auto mb-4 px-3.5 py-2 rounded-2xl bg-white/95 dark:bg-slate-950/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-slate-700 dark:text-slate-200 font-medium truncate">
                  <strong className="tabular-nums">{activeDoc.detectedFonts.length}</strong> font terkalibrasi 100%
                  {totalQrCount > 0 && (
                    <>
                      {' '}
                      · <strong className="tabular-nums text-emerald-700 dark:text-emerald-400">{totalQrCount}</strong>{' '}
                      QR Code terdeteksi
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleGlobalFontLock}
                  className={`font-semibold whitespace-nowrap hover:underline ${
                    isDocFontLocked
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {isDocFontLocked ? 'Lock Font: Aktif' : 'Lock Font: Bebas'}
                </button>
                <button
                  type="button"
                  onClick={handleOpenTextExtractor}
                  className="text-foxit-600 dark:text-foxit-400 hover:underline font-semibold whitespace-nowrap"
                >
                  Edit Teks Cepat
                </button>
                <button
                  type="button"
                  onClick={handleToggleCompareMode}
                  className="text-slate-700 dark:text-slate-200 hover:underline font-semibold whitespace-nowrap"
                >
                  Bandingkan Asli
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLeftTab('fonts');
                    setLeftSidebarOpen(true);
                  }}
                  className="text-slate-600 dark:text-slate-300 hover:underline font-semibold whitespace-nowrap"
                >
                  Font
                </button>
                {totalQrCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setLeftTab('qrcodes');
                      setLeftSidebarOpen(true);
                    }}
                    className="text-emerald-700 dark:text-emerald-400 hover:underline font-semibold whitespace-nowrap"
                  >
                    QR ({totalQrCount})
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Quick Import Prompt Strip on Initial Template Doc */}
          {activeDoc && activeDoc.detectedFonts.length === 0 && !activeDoc.pages[0]?.isImportedPdf && (
            <div className="no-print w-full max-w-3xl mx-auto mb-4 px-3.5 py-2.5 rounded-2xl bg-white/95 dark:bg-slate-950/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
              <span className="text-slate-600 dark:text-slate-300">
                Seret file <strong>.PDF</strong> ke sini atau klik Import untuk edit font 100% identik &amp; pindai QR Code otomatis.
              </span>
              <button
                type="button"
                onClick={() => pdfFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Import PDF
              </button>
            </div>
          )}

          {/* Rendered Pages — w-max min-w-full guarantees centered normal view & unclipped full horizontal scroll when zoomed in */}
          <div
            ref={pagesContainerRef}
            id="pages-container"
            className={`w-max min-w-full mx-auto flex flex-col items-center gap-6 pb-8 lg:pb-12 overflow-x-clip ${
              activeTool === 'edit' && !compareMode ? 'edit-mode-active' : ''
            }`}
          >
            {activeDoc &&
              visiblePages.map(({ page, pageIndex }) => {
                const canvasEl = (
                  <PageCanvas
                    key={page.id}
                    page={page}
                    pageIndex={pageIndex}
                    totalPages={activeDoc.pages.length}
                    zoom={zoom}
                    activeTool={activeTool}
                    toolProps={toolProps}
                    watermark={activeDoc.watermark}
                    headerFooter={activeDoc.headerFooter}
                    highlightedFontId={highlightedFontId}
                    selectedQrId={selectedQrRef?.qrId || null}
                    showQrOverlays={showQrOverlays}
                    compareMode={compareMode}
                    compareSplit={compareSplit}
                    isCropTarget={activeTool === 'crop' && pageIndex === Math.max(0, currentPage - 1)}
                    onChangeCompareSplit={setCompareSplit}
                    onApplyCrop={(pIdx, rect) => void handleApplyCrop(pIdx, rect)}
                    onExportCropImage={(pIdx, rect) => void handleExportCropImage(pIdx, rect)}
                    onCancelCrop={() => setActiveTool('edit')}
                    onActivatePage={setCurrentPage}
                    onPlaceToolAt={handlePlaceToolAt}
                    onFocusEditable={handleFocusEditable}
                    onEditPdfBlock={handleEditPdfBlock}
                    onSelectQrCode={handleSelectQrCode}
                    onHtmlContentChange={handleHtmlContentChange}
                    onUpdateCanvasData={handleUpdateCanvasData}
                    onUpdateOverlay={handleUpdateOverlay}
                    onDeleteOverlay={handleDeleteOverlay}
                    onEditCustomStamp={(pIdx, item) => {
                      if (!item.stampConfig) return;
                      setEditingCustomStamp({
                        pageIndex: pIdx,
                        itemId: item.id,
                        config: item.stampConfig,
                      });
                      setCustomStampModalOpen(true);
                    }}
                  />
                );
                if (viewMode === 'single') {
                  const slideClass =
                    singleNavMeta.dir === 'next'
                      ? 'pdf-page-slide-next'
                      : singleNavMeta.dir === 'prev'
                        ? 'pdf-page-slide-prev'
                        : 'pdf-page-fade-in';
                  return (
                    <div key={`single-${page.id}`} className={slideClass}>
                      {canvasEl}
                    </div>
                  );
                }
                return canvasEl;
              })}
          </div>
        </main>

        {activeDoc && (
          <RightInspector
            doc={activeDoc}
            currentPage={currentPage}
            isOpen={rightSidebarOpen}
            toolProps={toolProps}
            activePdfBlock={activePdfBlockObj}
            selectedQrCode={selectedQrObj}
            onClose={() => setRightSidebarOpen(false)}
            onUpdateToolProps={(patch) => setToolProps((prev) => ({ ...prev, ...patch }))}
            onApplyTextFormat={handleApplyTextFormat}
            onSetActiveFontSize={handleSetActiveFontSize}
            onSetActiveLetterSpacing={handleSetActiveLetterSpacing}
            onSetActiveScaleX={handleSetActiveScaleX}
            isDocFontLocked={isDocFontLocked}
            onToggleFontLock={handleToggleFontLock}
            onToggleGlobalFontLock={handleToggleGlobalFontLock}
            onResetOriginalFont={handleResetOriginalFont}
            onSetEraseMode={handleSetEraseMode}
            onRevertPdfBlock={handleRevertPdfBlock}
            onUpdateQrCodeData={(pIdx, qrId, newData) => void handleUpdateQrCodeData(pIdx, qrId, newData)}
            onRevertQrCode={handleRevertQrCode}
            onCopyQrData={(data) => void handleCopyQrData(data)}
          />
        )}
      </div>

      {/* Clean Docked Mobile Zoom & Fit Strip (sits neatly above FreeAdBanner — zero overlap!) */}
      {activeDoc && (
        <MobileZoomBar
          currentPage={currentPage}
          totalPages={activeDoc.pages.length}
          zoom={zoom}
          isLoading={bootstrapLoading}
          onGoToPage={handleGoToPage}
          onFitWidth={handleFitWidth}
          onFitPage={handleFitPage}
          onChangeZoom={(d) => setZoom((z) => Math.max(30, Math.min(350, z + d)))}
        />
      )}

      {/* Free-User Ad Banner (hidden automatically for Premium & Admin when FreeAds is enabled) */}
      <FreeAdBanner
        seoAds={seoAds}
        isPremiumAdFree={isPremiumAdFree}
        compact
        onOpenUpgrade={() => {
          setBlockedFeatureKey('ad_free');
          setPremiumModalOpen(true);
        }}
      />

      {/* Desktop Status Bar + Smartphone Bottom Action Dock */}
      {activeDoc && (
        <StatusBar
          activeTool={activeTool}
          activeToolLabel={TOOL_LABELS[activeTool]}
          wordCount={wordCount}
          qrCount={totalQrCount}
          currentPage={currentPage}
          totalPages={activeDoc.pages.length}
          zoom={zoom}
          isLoading={bootstrapLoading}
          onToggleLeftSidebar={() => {
            setLeftSidebarOpen((o) => !o);
            if (window.innerWidth < 1024) setRightSidebarOpen(false);
          }}
          onToggleRightSidebar={() => {
            setRightSidebarOpen((o) => !o);
            if (window.innerWidth < 1024) setLeftSidebarOpen(false);
          }}
          onSelectEditTool={() => {
            setActiveTool('edit');
            addToast('Mode Edit Teks Aktif — klik teks mana saja untuk mengedit', 'info');
          }}
          onOpenTextExtractor={handleOpenTextExtractor}
          onOpenQrPanel={() => {
            setLeftTab('qrcodes');
            setLeftSidebarOpen(true);
            if (window.innerWidth < 1024) setRightSidebarOpen(false);
          }}
          onGoToPage={handleGoToPage}
          onFitWidth={handleFitWidth}
          onFitPage={handleFitPage}
          onSetZoom={(z) => setZoom(Math.max(30, Math.min(350, z)))}
          onChangeZoom={(d) => setZoom((z) => Math.max(30, Math.min(350, z + d)))}
          onOpenInfoPage={(page: InfoPageKey) => navigateTo(`/${page}`)}
        />
      )}

      {/* Floating Inline Text Toolbar */}
      <FloatingTextToolbar
        visible={floatingToolbarVisible}
        position={floatingToolbarPos}
        activePdfBlock={activePdfBlockObj?.block || null}
        onApplyFormat={handleApplyTextFormat}
        onNudgeFontSize={handleNudgeFontSize}
        onToggleFontLock={handleToggleFontLock}
        onRevertPdfBlock={handleRevertPdfBlock}
        onDeleteBlock={handleDeleteActiveBlock}
      />

      {/* Find & Replace Panel */}
      <FindReplacePanel
        visible={findOpen}
        query={findQuery}
        replaceText={replaceText}
        matchCount={findMatches.length}
        currentIndex={findIndex}
        onQueryChange={(q) => {
          setFindQuery(q);
          runFind(q);
        }}
        onReplaceTextChange={setReplaceText}
        onNavigate={handleNavigateFind}
        onReplaceCurrent={handleReplaceCurrent}
        onReplaceAll={handleReplaceAll}
        onClose={() => {
          setFindOpen(false);
          clearFindHighlights();
        }}
      />

      {/* Drag & Drop PDF Overlay */}
      {dragOver && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="w-full max-w-md p-8 rounded-2xl border-2 border-dashed border-foxit-400 bg-white dark:bg-slate-900 text-center space-y-3 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-foxit-500 text-white flex items-center justify-center mx-auto shadow-lg">
              <UploadCloud className="w-7 h-7" />
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Lepaskan File PDF di Sini</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Font asli, ketebalan, ukuran huruf, QR Code, dan latar belakang dokumen akan dideteksi &amp; dijaga 100% identik.
            </p>
          </div>
        </div>
      )}

      {/* Modals */}
      <SignatureModal
        open={sigModalOpen}
        savedSignatures={savedSignatures}
        onClose={() => setSigModalOpen(false)}
        onApply={handleApplySignature}
      />

      <CustomStampModal
        open={customStampModalOpen}
        editingConfig={editingCustomStamp?.config || null}
        savedStamps={savedCustomStamps}
        onClose={() => {
          setCustomStampModalOpen(false);
          setEditingCustomStamp(null);
        }}
        onApply={(config, rendered) => {
          if (editingCustomStamp) {
            const { pageIndex: pIdx, itemId } = editingCustomStamp;
            updateActiveDoc(
              (doc) => ({
                ...doc,
                pages: doc.pages.map((p, idx) =>
                  idx !== pIdx
                    ? p
                    : {
                        ...p,
                        overlays: p.overlays.map((ov) => {
                          if (ov.id !== itemId) return ov;
                          const prevW = ov.width || getDefaultOverlaySizeForStamp(config.style).width;
                          const nextH = Math.max(36, Math.round(prevW / Math.max(0.25, rendered.aspectRatio)));
                          return {
                            ...ov,
                            stampConfig: config,
                            src: rendered.dataUrl,
                            width: prevW,
                            height: nextH,
                          };
                        }),
                      }
                ),
              }),
              true
            );
            setCustomStampModalOpen(false);
            setEditingCustomStamp(null);
            addToast('Stempel berhasil diperbarui!', 'success');
            return;
          }

          const targetPageIdx = Math.max(0, Math.min((activeDoc?.pages.length || 1) - 1, currentPage - 1));
          const targetPage = activeDoc?.pages?.[targetPageIdx];
          const baseSize = getDefaultOverlaySizeForStamp(config.style);
          const width = baseSize.width;
          const height = Math.max(36, Math.round(width / Math.max(0.25, rendered.aspectRatio)));
          const pw = targetPage?.width || 794;
          const ph = targetPage?.height || 1123;
          const id = `ov-stamp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const newItem: OverlayItem = {
            id,
            type: 'stamp',
            x: Math.round((pw - width) / 2),
            y: Math.round(Math.max(40, ph * 0.62 - height / 2)),
            width,
            height,
            src: rendered.dataUrl,
            stampConfig: config,
          };
          updateActiveDoc(
            (doc) => ({
              ...doc,
              pages: doc.pages.map((p, idx) =>
                idx === targetPageIdx ? { ...p, overlays: [...p.overlays, newItem] } : p
              ),
            }),
            true
          );
          setActiveTool('edit');
          setCustomStampModalOpen(false);
          setEditingCustomStamp(null);
          addToast('Stempel ditempel! Geser untuk pindah atau klik ikon pensil untuk edit.', 'success');
        }}
        onSavePreset={(config, previewUrl, title) => {
          const entry: SavedCustomStamp = {
            id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title,
            config,
            previewUrl,
            createdAt: Date.now(),
          };
          setSavedCustomStamps((prev) => {
            const next = [entry, ...prev].slice(0, 20);
            persistSavedCustomStamps(next);
            return next;
          });
          addToast(`Stempel "${title}" disimpan ke favorit.`, 'success');
        }}
        onDeletePreset={(id) => {
          setSavedCustomStamps((prev) => {
            const next = prev.filter((item) => item.id !== id);
            persistSavedCustomStamps(next);
            return next;
          });
        }}
      />

      <QrGeneratorModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        onApply={(url) => handleApplyNewQr(url)}
      />

      {activeDoc && (
        <WatermarkModal
          open={watermarkModalOpen}
          config={activeDoc.watermark}
          onClose={() => setWatermarkModalOpen(false)}
          onApply={(cfg: WatermarkConfig) => {
            updateActiveDoc((doc) => ({ ...doc, watermark: cfg }), true);
            setWatermarkModalOpen(false);
            addToast(cfg.text ? `Watermark "${cfg.text}" diterapkan` : 'Watermark dihapus', 'success');
          }}
        />
      )}

      {activeDoc && (
        <HeaderFooterModal
          open={headerFooterModalOpen}
          config={activeDoc.headerFooter}
          onClose={() => setHeaderFooterModalOpen(false)}
          onApply={(cfg: HeaderFooterConfig) => {
            updateActiveDoc((doc) => ({ ...doc, headerFooter: cfg }), true);
            setHeaderFooterModalOpen(false);
            addToast('Header & Footer diterapkan ke semua halaman', 'success');
          }}
        />
      )}

      <TextExtractorModal
        open={textExtractorOpen}
        doc={activeDoc || null}
        onClose={() => setTextExtractorOpen(false)}
        onApplyEdits={handleApplyExtractedEdits}
        onCopy={(txt) => void handleCopyExtractedText(txt)}
      />

      <ExportModal
        open={exportModalOpen}
        doc={activeDoc || null}
        currentPage={currentPage}
        onClose={() => setExportModalOpen(false)}
        onExport={handleExecuteExport}
        onOpenSecurityModal={() => setSecurityModalOpen(true)}
      />

      <CompressPdfModal
        open={compressModalOpen}
        doc={activeDoc || null}
        onClose={() => setCompressModalOpen(false)}
        onOpenCompressedInEditor={(file) => void handleImportPdfFile(file)}
        onRequestDownload={runWithRewardedAdGate}
        onToast={addToast}
      />

      <CameraScannerModal
        open={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        onOpenScannedPdfInEditor={(file) => void handleImportPdfFile(file)}
        onRequestDownload={runWithRewardedAdGate}
        onToast={addToast}
      />

      <PageFilterModal
        open={pageFilterModalOpen && Boolean(activeDoc)}
        pageNumber={currentPage}
        totalPages={activeDoc?.pages.length || 0}
        filter={activeDoc?.pages?.[Math.max(0, currentPage - 1)]?.pageFilter}
        onChangeCurrent={(next: PageFilterConfig) => {
          const targetIdx = Math.max(0, Math.min((activeDoc?.pages.length || 1) - 1, currentPage - 1));
          updateActiveDoc((doc) => ({
            ...doc,
            pages: doc.pages.map((p, idx) =>
              idx === targetIdx
                ? { ...p, pageFilter: isDefaultPageFilter(next) ? undefined : next }
                : p
            ),
          }));
        }}
        onApplyToAll={(next: PageFilterConfig) => {
          const cleaned = isDefaultPageFilter(next) ? undefined : { ...next };
          updateActiveDoc(
            (doc) => ({
              ...doc,
              pages: doc.pages.map((p) => ({
                ...p,
                pageFilter: cleaned ? { ...cleaned } : undefined,
              })),
            }),
            true
          );
          addToast(
            cleaned
              ? `Filter diterapkan ke semua ${activeDoc?.pages.length || 1} halaman!`
              : 'Filter direset di semua halaman.',
            'success'
          );
        }}
        onClose={() => setPageFilterModalOpen(false)}
      />

      <MergePdfModal
        open={mergeModalOpen}
        activeDoc={activeDoc || null}
        allDocuments={documents}
        currentPage={currentPage}
        onClose={() => setMergeModalOpen(false)}
        onMerge={handleMergePdfs}
      />

      <SplitPdfModal
        open={splitModalOpen}
        doc={activeDoc || null}
        currentPage={currentPage}
        onClose={() => setSplitModalOpen(false)}
        onSplitToTab={handleSplitToTab}
        onSplitToDownload={handleSplitToDownload}
      />

      {activeDoc && (
        <SecurityMetadataModal
          open={securityModalOpen}
          metadata={activeDoc.metadata || createDefaultMetadata(activeDoc.name)}
          security={activeDoc.security || createDefaultSecurity()}
          onClose={() => setSecurityModalOpen(false)}
          onSave={handleSaveSecurityMetadata}
        />
      )}

      <ProgressModal progress={progress} />

      {sharedModalsAndToasts}
    </div>
  );
}
