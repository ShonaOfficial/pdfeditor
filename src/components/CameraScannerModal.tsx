import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Crop,
  Download,
  Eye,
  FilePlus2,
  Flashlight,
  Grid3X3,
  ImagePlus,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  SwitchCamera,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildPdfFromScannedPages,
  captureFrameFromVideo,
  DEFAULT_SCAN_ADJUSTMENTS,
  detectDocumentQuad,
  detectTextSkewAngle,
  FULL_SCAN_QUAD,
  isFullQuad,
  readImageFileAsScanDataUrl,
  renderProcessedScanDataUrl,
  renderRotatedRawPreviewUrl,
  rotateQuad,
  SCAN_FILTER_OPTIONS,
  type ScanAdjustments,
  type ScannedPageItem,
  type ScanFilterMode,
  type ScanPageSizeMode,
  type ScanQuad,
} from '../utils/cameraScanner';
import { downloadCompressedPdf } from '../utils/pdfCompressor';
import {
  buildGrayBufferFromDataUrl,
  estimateFrameShift,
  fusePhotoScanFrames,
  grabGrayBufferFromVideo,
  type GrayFrameBuffer,
  type PhotoScanCornerIndex,
} from '../utils/photoScanFusion';
import { ScanCornerEditor } from './ScanCornerEditor';

interface CameraScannerModalProps {
  open: boolean;
  onClose: () => void;
  onOpenScannedPdfInEditor: (file: File) => void;
  onRequestDownload?: (fileName: string, proceed: () => void) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

type ScannerViewMode = 'camera' | 'review';
type CaptureMode = 'photoscan' | 'quick';
type PhotoScanStage = 'base' | 'corners' | 'fusing';

const PHOTOSCAN_DOTS: Array<{
  idx: PhotoScanCornerIndex;
  label: string;
  leftPct: number;
  topPct: number;
  normX: number; // -1..1 target shift direction
  normY: number;
}> = [
  { idx: 0, label: 'Kiri Atas', leftPct: 24, topPct: 23, normX: -0.58, normY: -0.58 },
  { idx: 1, label: 'Kanan Atas', leftPct: 76, topPct: 23, normX: 0.58, normY: -0.58 },
  { idx: 2, label: 'Kanan Bawah', leftPct: 76, topPct: 77, normX: 0.58, normY: 0.58 },
  { idx: 3, label: 'Kiri Bawah', leftPct: 24, topPct: 77, normX: -0.58, normY: 0.58 },
];

export const CameraScannerModal: React.FC<CameraScannerModalProps> = ({
  open,
  onClose,
  onOpenScannedPdfInEditor,
  onRequestDownload,
  onToast,
}) => {
  const [viewMode, setViewMode] = useState<ScannerViewMode>('camera');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('photoscan');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [showGuideGrid, setShowGuideGrid] = useState(true);
  const [autoStraightenOnCapture, setAutoStraightenOnCapture] = useState(true);
  const [defaultFilter, setDefaultFilter] = useState<ScanFilterMode>('document');
  const [pageSizeMode, setPageSizeMode] = useState<ScanPageSizeMode>('a4');
  const [fileName, setFileName] = useState('');

  // PhotoScan 4-dot guided anti-glare state
  const [psStage, setPsStage] = useState<PhotoScanStage>('base');
  const [psBaseDataUrl, setPsBaseDataUrl] = useState<string | null>(null);
  const [psCornerShots, setPsCornerShots] = useState<Partial<Record<PhotoScanCornerIndex, string>>>({});
  const [psActiveDot, setPsActiveDot] = useState<PhotoScanCornerIndex>(0);
  const [psRingPos, setPsRingPos] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [psDwellPct, setPsDwellPct] = useState(0);
  const [psAligned, setPsAligned] = useState(false);
  const [psFuseProgress, setPsFuseProgress] = useState(0);
  const [psFuseStatus, setPsFuseStatus] = useState('');
  const psBaseGrayRef = useRef<GrayFrameBuffer | null>(null);
  const psDwellRef = useRef(0);
  const psAutoBusyRef = useRef(false);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const [pages, setPages] = useState<ScannedPageItem[]>([]);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [processingPageId, setProcessingPageId] = useState<string | null>(null);

  // Straighten / Compare / Fine-Tune state
  const [straightenMode, setStraightenMode] = useState(false);
  const [rawRotatedPreviewUrl, setRawRotatedPreviewUrl] = useState<string | null>(null);
  const [detectingEdges, setDetectingEdges] = useState(false);
  const [showBeforeOriginal, setShowBeforeOriginal] = useState(false);
  const [showFineTune, setShowFineTune] = useState(false);

  // Local slider draft for smooth dragging before debounced canvas render
  const [sliderSkew, setSliderSkew] = useState(0);
  const [sliderAdj, setSliderAdj] = useState<ScanAdjustments>(DEFAULT_SCAN_ADJUSTMENTS);
  const sliderDebounceRef = useRef<number | null>(null);

  const [buildingPdf, setBuildingPdf] = useState(false);
  const [buildProgress, setBuildProgress] = useState(0);
  const [buildStatus, setBuildStatus] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const stopCameraStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const startCameraStream = useCallback(
    async (targetFacing: 'environment' | 'user') => {
      stopCameraStream();
      setCameraError(null);
      setCameraStarting(true);

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setCameraStarting(false);
        setCameraError(
          'Browser tidak mendukung akses kamera langsung. Gunakan tombol "Kamera HP / Galeri" di bawah untuk memindai halaman.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: targetFacing },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps?.torch));
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch (err) {
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Izin kamera ditolak. Aktifkan izin kamera di browser atau gunakan tombol "Kamera HP / Galeri" untuk mengambil banyak foto dokumen.'
            : 'Kamera tidak ditemukan atau sedang dipakai aplikasi lain. Anda tetap bisa memindai lewat tombol "Kamera HP / Galeri".';
        setCameraError(msg);
      } finally {
        setCameraStarting(false);
      }
    },
    [stopCameraStream]
  );

  // Initialize modal state on open & clean up stream on close
  useEffect(() => {
    if (!open) {
      stopCameraStream();
      if (sliderDebounceRef.current) window.clearTimeout(sliderDebounceRef.current);
      return;
    }
    const today = new Date();
    const stamp = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(
      today.getDate()
    ).padStart(2, '0')}`;
    setViewMode('camera');
    setCaptureMode('photoscan');
    setFacingMode('environment');
    setDefaultFilter('document');
    setAutoStraightenOnCapture(true);
    setPageSizeMode('a4');
    setFileName(`Scan_Dokumen_${stamp}`);
    setPages([]);
    setSelectedPageId(null);
    setStraightenMode(false);
    setShowBeforeOriginal(false);
    setShowFineTune(false);
    setRawRotatedPreviewUrl(null);
    setPsStage('base');
    setPsBaseDataUrl(null);
    setPsCornerShots({});
    setPsActiveDot(0);
    setPsRingPos({ x: 50, y: 50 });
    setPsDwellPct(0);
    setPsAligned(false);
    psBaseGrayRef.current = null;
    psDwellRef.current = 0;
    psAutoBusyRef.current = false;
    setBuildingPdf(false);
    setBuildProgress(0);
    setBuildStatus('');
  }, [open, stopCameraStream]);

  // Start / stop live camera when switching between Camera & Review views
  useEffect(() => {
    if (!open) return;
    if (viewMode === 'camera') {
      void startCameraStream(facingMode);
    } else {
      stopCameraStream();
    }
    return () => {
      stopCameraStream();
    };
  }, [open, viewMode, facingMode, startCameraStream, stopCameraStream]);

  const selectedPage = pages.find((p) => p.id === selectedPageId) || pages[pages.length - 1] || null;
  const selectedIndex = selectedPage ? pages.findIndex((p) => p.id === selectedPage.id) : -1;

  // Sync slider drafts when switching selected page
  useEffect(() => {
    if (!selectedPage) return;
    setSliderSkew(selectedPage.skewAngle ?? 0);
    setSliderAdj(selectedPage.adjustments ?? DEFAULT_SCAN_ADJUSTMENTS);
    setShowBeforeOriginal(false);
  }, [selectedPage?.id]);

  // Build rotated raw photo preview whenever needed for 4-corner straighten editor or Before/After compare
  useEffect(() => {
    if (!open || viewMode !== 'review' || !selectedPage) return;
    if (!straightenMode && !showBeforeOriginal) return;

    let cancelled = false;
    void renderRotatedRawPreviewUrl(selectedPage.rawDataUrl, selectedPage.rotation, 1100)
      .then((res) => {
        if (!cancelled) setRawRotatedPreviewUrl(res.dataUrl);
      })
      .catch(() => {
        if (!cancelled) setRawRotatedPreviewUrl(selectedPage.rawDataUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [open, viewMode, selectedPage?.id, selectedPage?.rawDataUrl, selectedPage?.rotation, straightenMode, showBeforeOriginal]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const appendRawImageAsPage = async (rawDataUrl: string) => {
    let detectedQuad: ScanQuad | null = null;
    let detectedSkew = 0;
    if (autoStraightenOnCapture) {
      try {
        detectedQuad = await detectDocumentQuad(rawDataUrl, 0);
      } catch {
        detectedQuad = null;
      }
      try {
        detectedSkew = await detectTextSkewAngle(rawDataUrl, 0, detectedQuad);
      } catch {
        detectedSkew = 0;
      }
    }

    const processed = await renderProcessedScanDataUrl(rawDataUrl, defaultFilter, 0, 1150, 0.87, {
      cropQuad: detectedQuad,
      skewAngle: detectedSkew,
      adjustments: DEFAULT_SCAN_ADJUSTMENTS,
    });
    const id = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newPage: ScannedPageItem = {
      id,
      rawDataUrl,
      previewDataUrl: processed.dataUrl,
      filter: defaultFilter,
      rotation: 0,
      cropQuad: detectedQuad,
      skewAngle: detectedSkew,
      adjustments: { ...DEFAULT_SCAN_ADJUSTMENTS },
      width: processed.width,
      height: processed.height,
      capturedAt: Date.now(),
    };
    setPages((prev) => [...prev, newPage]);
    setSelectedPageId(id);
    const straightened = Boolean(
      (detectedQuad && !isFullQuad(detectedQuad)) || Math.abs(detectedSkew) >= 0.5
    );
    return { page: newPage, straightened };
  };

  const resetPhotoScanSession = useCallback(() => {
    setPsStage('base');
    setPsBaseDataUrl(null);
    setPsCornerShots({});
    setPsActiveDot(0);
    setPsRingPos({ x: 50, y: 50 });
    setPsDwellPct(0);
    setPsAligned(false);
    setPsFuseProgress(0);
    setPsFuseStatus('');
    psBaseGrayRef.current = null;
    psDwellRef.current = 0;
    psAutoBusyRef.current = false;
  }, []);

  const finalizePhotoScanFusion = useCallback(
    async (baseUrl: string, cornerShotsMap: Partial<Record<PhotoScanCornerIndex, string>>) => {
      const extras = ([0, 1, 2, 3] as PhotoScanCornerIndex[])
        .map((k) => cornerShotsMap[k])
        .filter((u): u is string => Boolean(u));

      setPsStage('fusing');
      setPsFuseProgress(6);
      setPsFuseStatus('Menyiapkan penggabungan anti-silau...');
      psAutoBusyRef.current = true;

      try {
        const fused = await fusePhotoScanFrames(
          baseUrl,
          extras,
          { maxDim: 1500, jpegQuality: 0.9 },
          (pct, status) => {
            setPsFuseProgress(pct);
            setPsFuseStatus(status);
          }
        );

        const { straightened } = await appendRawImageAsPage(fused.dataUrl);
        resetPhotoScanSession();
        const glareMsg =
          fused.glareRemovedPercent >= 0.4
            ? ` · ${fused.glareRemovedPercent}% area silau dibersihkan`
            : '';
        onToast(
          `PhotoScan selesai (${fused.usedFrames} sudut digabung${glareMsg}${
            straightened ? ' & otomatis diluruskan' : ''
          })!`,
          'success'
        );
      } catch (err) {
        onToast(
          err instanceof Error ? err.message : 'Gagal menggabungkan foto PhotoScan.',
          'error'
        );
        resetPhotoScanSession();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onToast, resetPhotoScanSession, autoStraightenOnCapture, defaultFilter]
  );

  const capturePhotoScanCorner = useCallback(
    async (cornerIdx: PhotoScanCornerIndex) => {
      const video = videoRef.current;
      if (!video || !cameraReady || !psBaseDataUrl || psStage !== 'corners' || psAutoBusyRef.current) {
        return;
      }
      psAutoBusyRef.current = true;
      setShutterFlash(true);
      window.setTimeout(() => setShutterFlash(false), 150);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(30);
        }
      } catch {
        // Ignore haptics unsupported
      }

      try {
        const shot = captureFrameFromVideo(video, 1600);
        const nextMap: Partial<Record<PhotoScanCornerIndex, string>> = {
          ...psCornerShots,
          [cornerIdx]: shot,
        };
        setPsCornerShots(nextMap);
        psDwellRef.current = 0;
        setPsDwellPct(0);
        setPsAligned(false);

        const remaining = ([0, 1, 2, 3] as PhotoScanCornerIndex[]).filter((k) => !nextMap[k]);
        if (remaining.length === 0) {
          await finalizePhotoScanFusion(psBaseDataUrl, nextMap);
        } else {
          setPsActiveDot(remaining[0]);
          psAutoBusyRef.current = false;
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Gagal memotret sudut.', 'error');
        psAutoBusyRef.current = false;
      }
    },
    [cameraReady, psBaseDataUrl, psStage, psCornerShots, finalizePhotoScanFusion, onToast]
  );

  // Real-time lightweight grayscale motion tracking during PhotoScan 4-dot corner stage
  useEffect(() => {
    if (!open || viewMode !== 'camera' || captureMode !== 'photoscan' || psStage !== 'corners') {
      return;
    }
    if (!cameraReady || !psBaseGrayRef.current) return;

    let cancelled = false;
    const intervalId = window.setInterval(() => {
      if (cancelled || psAutoBusyRef.current || !videoRef.current || !psBaseGrayRef.current) return;
      const liveGray = grabGrayBufferFromVideo(videoRef.current, 80, 108);
      if (!liveGray) return;

      const est = estimateFrameShift(psBaseGrayRef.current, liveGray, 0.28);
      // Map camera shift (-1..1) onto the viewfinder coordinates (centered 50,50, span ±30%)
      const rx = Math.max(12, Math.min(88, 50 + est.dx * 46));
      const ry = Math.max(12, Math.min(88, 50 + est.dy * 48));
      setPsRingPos({ x: rx, y: ry });

      const targetDot = PHOTOSCAN_DOTS[psActiveDot];
      const dist = Math.hypot(est.dx - targetDot.normX, est.dy - targetDot.normY);
      const isClose = est.confidence >= 0.2 && dist <= 0.56;
      setPsAligned(isClose);

      if (isClose) {
        psDwellRef.current = Math.min(100, psDwellRef.current + 28);
        setPsDwellPct(psDwellRef.current);
        if (psDwellRef.current >= 100) {
          void capturePhotoScanCorner(psActiveDot);
        }
      } else {
        psDwellRef.current = Math.max(0, psDwellRef.current - 18);
        setPsDwellPct(psDwellRef.current);
      }
    }, 125);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [open, viewMode, captureMode, psStage, cameraReady, psActiveDot, capturePhotoScanCorner]);

  if (!open) return null;

  const handleShutterCapture = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady || capturing || psStage === 'fusing') return;

    if (captureMode === 'photoscan') {
      if (psStage === 'base') {
        setCapturing(true);
        setShutterFlash(true);
        window.setTimeout(() => setShutterFlash(false), 180);
        try {
          const rawDataUrl = captureFrameFromVideo(video, 1600);
          setPsBaseDataUrl(rawDataUrl);
          psBaseGrayRef.current = await buildGrayBufferFromDataUrl(rawDataUrl, 80, 108);
          setPsCornerShots({});
          setPsActiveDot(0);
          setPsRingPos({ x: 50, y: 50 });
          setPsDwellPct(0);
          setPsAligned(false);
          psDwellRef.current = 0;
          psAutoBusyRef.current = false;
          setPsStage('corners');
          onToast('Langkah 2: Arahkan lingkaran tengah ke 4 titik sudut untuk hapus silau!', 'info');
        } catch (err) {
          onToast(err instanceof Error ? err.message : 'Gagal mengambil foto utama.', 'error');
        } finally {
          setCapturing(false);
        }
      } else if (psStage === 'corners') {
        await capturePhotoScanCorner(psActiveDot);
      }
      return;
    }

    setCapturing(true);
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);

    try {
      const rawDataUrl = captureFrameFromVideo(video, 1920);
      const { straightened } = await appendRawImageAsPage(rawDataUrl);
      onToast(
        straightened
          ? `Halaman ${pages.length + 1} dipindai & otomatis diluruskan!`
          : `Halaman ${pages.length + 1} berhasil dipindai!`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mengambil gambar dari kamera.', 'error');
    } finally {
      setCapturing(false);
    }
  };

  const handleFuseGalleryPagesAntiGlare = async () => {
    if (pages.length < 2 || !selectedPage) return;
    const basePage = selectedPage;
    const extras = pages
      .filter((p) => p.id !== basePage.id)
      .slice(0, 4)
      .map((p) => p.rawDataUrl);
    if (extras.length === 0) return;

    setProcessingPageId('FUSE');
    try {
      const fused = await fusePhotoScanFrames(basePage.rawDataUrl, extras, {
        maxDim: 1500,
        jpegQuality: 0.9,
      });
      const detectedQuad = autoStraightenOnCapture
        ? await detectDocumentQuad(fused.dataUrl, 0).catch(() => null)
        : null;
      const detectedSkew = autoStraightenOnCapture
        ? await detectTextSkewAngle(fused.dataUrl, 0, detectedQuad).catch(() => 0)
        : 0;
      const processed = await renderProcessedScanDataUrl(fused.dataUrl, basePage.filter, 0, 1150, 0.87, {
        cropQuad: detectedQuad,
        skewAngle: detectedSkew,
        adjustments: basePage.adjustments ?? DEFAULT_SCAN_ADJUSTMENTS,
      });
      const newId = `scan_ps_${Date.now()}`;
      const newItem: ScannedPageItem = {
        id: newId,
        rawDataUrl: fused.dataUrl,
        previewDataUrl: processed.dataUrl,
        filter: basePage.filter,
        rotation: 0,
        cropQuad: detectedQuad,
        skewAngle: detectedSkew,
        adjustments: { ...(basePage.adjustments ?? DEFAULT_SCAN_ADJUSTMENTS) },
        width: processed.width,
        height: processed.height,
        capturedAt: Date.now(),
      };
      setPages([newItem]);
      setSelectedPageId(newId);
      onToast(
        `PhotoScan berhasil menggabungkan ${fused.usedFrames} foto (${
          fused.glareRemovedPercent >= 0.4
            ? `${fused.glareRemovedPercent}% silau dibersihkan`
            : 'tampilan lebih rata & bebas bintik'
        })!`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menggabungkan foto anti-silau.', 'error');
    } finally {
      setProcessingPageId(null);
    }
  };

  const handleImportImageFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setCapturing(true);
    let added = 0;
    let straightenedCount = 0;
    try {
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/')) continue;
        const rawUrl = await readImageFileAsScanDataUrl(file, 1920);
        const res = await appendRawImageAsPage(rawUrl);
        added++;
        if (res.straightened) straightenedCount++;
      }
      if (added > 0) {
        onToast(
          straightenedCount > 0
            ? `${added} halaman ditambahkan (${straightenedCount} otomatis diluruskan)!`
            : `${added} halaman dokumen berhasil ditambahkan!`,
          'success'
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal membaca foto dokumen.', 'error');
    } finally {
      setCapturing(false);
    }
  };

  const handleUpdatePage = async (
    pageId: string,
    patch: Partial<Pick<ScannedPageItem, 'filter' | 'rotation' | 'cropQuad' | 'skewAngle' | 'adjustments'>>
  ) => {
    const target = pages.find((p) => p.id === pageId);
    if (!target) return;
    const nextFilter = patch.filter ?? target.filter;
    const nextRotation = patch.rotation ?? target.rotation;
    const nextQuad = patch.cropQuad !== undefined ? patch.cropQuad : target.cropQuad;
    const nextSkew = patch.skewAngle !== undefined ? patch.skewAngle : target.skewAngle ?? 0;
    const nextAdj = patch.adjustments ?? target.adjustments ?? DEFAULT_SCAN_ADJUSTMENTS;

    setProcessingPageId(pageId);
    try {
      const processed = await renderProcessedScanDataUrl(
        target.rawDataUrl,
        nextFilter,
        nextRotation,
        1150,
        0.87,
        {
          cropQuad: nextQuad,
          skewAngle: nextSkew,
          adjustments: nextAdj,
        }
      );
      setPages((prev) =>
        prev.map((p) =>
          p.id === pageId
            ? {
                ...p,
                filter: nextFilter,
                rotation: nextRotation,
                cropQuad: nextQuad,
                skewAngle: nextSkew,
                adjustments: nextAdj,
                previewDataUrl: processed.dataUrl,
                width: processed.width,
                height: processed.height,
              }
            : p
        )
      );
    } finally {
      setProcessingPageId(null);
    }
  };

  const scheduleSliderUpdate = (pageId: string, skew: number, adj: ScanAdjustments) => {
    if (sliderDebounceRef.current) window.clearTimeout(sliderDebounceRef.current);
    sliderDebounceRef.current = window.setTimeout(() => {
      void handleUpdatePage(pageId, { skewAngle: skew, adjustments: adj });
    }, 120);
  };

  const handleApplyFilterAndToneToAll = async (filter: ScanFilterMode, includeTone = false) => {
    setDefaultFilter(filter);
    if (pages.length === 0) return;
    setProcessingPageId('ALL');
    try {
      const updated = await Promise.all(
        pages.map(async (p) => {
          const nextAdj = includeTone ? { ...sliderAdj } : p.adjustments ?? DEFAULT_SCAN_ADJUSTMENTS;
          const processed = await renderProcessedScanDataUrl(
            p.rawDataUrl,
            filter,
            p.rotation,
            1150,
            0.87,
            {
              cropQuad: p.cropQuad,
              skewAngle: p.skewAngle ?? 0,
              adjustments: nextAdj,
            }
          );
          return {
            ...p,
            filter,
            adjustments: nextAdj,
            previewDataUrl: processed.dataUrl,
            width: processed.width,
            height: processed.height,
          };
        })
      );
      setPages(updated);
      const label = SCAN_FILTER_OPTIONS.find((f) => f.id === filter)?.label || filter;
      onToast(
        includeTone
          ? `Filter "${label}" & setelan warna diterapkan ke semua ${updated.length} halaman.`
          : `Filter "${label}" diterapkan ke semua ${updated.length} halaman.`,
        'success'
      );
    } finally {
      setProcessingPageId(null);
    }
  };

  const handleAutoDetectOnSelected = async (applyImmediately = false) => {
    if (!selectedPage) return;
    setDetectingEdges(true);
    try {
      const detected = await detectDocumentQuad(selectedPage.rawDataUrl, selectedPage.rotation);
      if (applyImmediately) {
        let detectedSkew = 0;
        try {
          detectedSkew = await detectTextSkewAngle(
            selectedPage.rawDataUrl,
            selectedPage.rotation,
            detected || selectedPage.cropQuad
          );
        } catch {
          detectedSkew = 0;
        }
        if (!detected && Math.abs(detectedSkew) < 0.5) {
          onToast('Tepi kertas kurang kontras — silakan geser 4 titik sudut secara manual.', 'info');
          if (!straightenMode) setStraightenMode(true);
          return;
        }
        setSliderSkew(detectedSkew);
        await handleUpdatePage(selectedPage.id, {
          ...(detected ? { cropQuad: detected } : {}),
          skewAngle: detectedSkew,
        });
        const skewText =
          Math.abs(detectedSkew) >= 0.5
            ? ` (kemiringan teks ${detectedSkew > 0 ? `+${detectedSkew.toFixed(1)}` : detectedSkew.toFixed(1)}°)`
            : '';
        onToast(
          detected
            ? `Dokumen berhasil dideteksi & diluruskan otomatis${skewText}!`
            : `Teks dokumen otomatis diluruskan${skewText}!`,
          'success'
        );
        return;
      }

      if (!detected) {
        onToast('Tepi kertas kurang kontras — silakan geser 4 titik sudut secara manual.', 'info');
        if (!straightenMode) setStraightenMode(true);
        return;
      }
      setPages((prev) =>
        prev.map((p) => (p.id === selectedPage.id ? { ...p, cropQuad: detected } : p))
      );
      onToast('Sudut kertas terdeteksi! Geser titik jika perlu lalu klik Terapkan Lurus.', 'success');
    } finally {
      setDetectingEdges(false);
    }
  };

  const handleAutoDeskewSelected = async () => {
    if (!selectedPage) return;
    setDetectingEdges(true);
    try {
      const detectedSkew = await detectTextSkewAngle(
        selectedPage.rawDataUrl,
        selectedPage.rotation,
        selectedPage.cropQuad
      );
      setSliderSkew(detectedSkew);
      await handleUpdatePage(selectedPage.id, { skewAngle: detectedSkew });
      if (Math.abs(detectedSkew) < 0.4) {
        onToast('Baris teks sudah tampak lurus.', 'info');
      } else {
        onToast(
          `Baris teks diluruskan otomatis (${detectedSkew > 0 ? `+${detectedSkew.toFixed(1)}` : detectedSkew.toFixed(1)}°)!`,
          'success'
        );
      }
    } catch {
      onToast('Gagal mendeteksi kemiringan teks.', 'error');
    } finally {
      setDetectingEdges(false);
    }
  };

  const handleApplyStraightenQuad = async (quad: ScanQuad) => {
    if (!selectedPage) return;
    const normalized = isFullQuad(quad) ? null : quad;
    await handleUpdatePage(selectedPage.id, { cropQuad: normalized });
    setStraightenMode(false);
    onToast(
      normalized ? 'Dokumen berhasil diluruskan & dipotong rapi!' : 'Batas dokumen dikembalikan ke ukuran penuh.',
      'success'
    );
  };

  const handleRotateSelected = (delta: 90 | -90) => {
    if (!selectedPage) return;
    const nextRot = ((((selectedPage.rotation + delta) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    const nextQuad =
      selectedPage.cropQuad && !isFullQuad(selectedPage.cropQuad)
        ? rotateQuad(selectedPage.cropQuad, delta)
        : selectedPage.cropQuad;
    void handleUpdatePage(selectedPage.id, { rotation: nextRot, cropQuad: nextQuad });
  };

  const handleMovePage = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleDeletePage = (pageId: string) => {
    setPages((prev) => {
      const next = prev.filter((p) => p.id !== pageId);
      if (selectedPageId === pageId) {
        setSelectedPageId(next[next.length - 1]?.id || null);
      }
      if (next.length === 0) {
        setViewMode('camera');
        setStraightenMode(false);
      }
      return next;
    });
  };

  const handleFinalize = async (action: 'editor' | 'download') => {
    if (pages.length === 0 || buildingPdf) return;
    setBuildingPdf(true);
    setBuildProgress(5);
    setBuildStatus('Menyiapkan dokumen hasil scan...');
    try {
      const built = await buildPdfFromScannedPages(
        pages,
        {
          fileName: fileName.trim() || undefined,
          pageSizeMode,
          jpegQuality: 0.9,
        },
        (pct, status) => {
          setBuildProgress(pct);
          setBuildStatus(status);
        }
      );

      if (action === 'download') {
        const doDownload = () => {
          downloadCompressedPdf(built.blob, built.fileName);
          onToast(`PDF hasil scan (${built.pageCount} halaman) berhasil diunduh!`, 'success');
        };
        if (onRequestDownload) {
          onRequestDownload(built.fileName, doDownload);
        } else {
          doDownload();
        }
      } else {
        stopCameraStream();
        onOpenScannedPdfInEditor(built.file);
        onClose();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menyusun PDF hasil scan.', 'error');
    } finally {
      setBuildingPdf(false);
    }
  };

  const isSelectedStraightened = Boolean(
    (selectedPage?.cropQuad && !isFullQuad(selectedPage.cropQuad)) ||
      Math.abs(selectedPage?.skewAngle ?? 0) >= 0.5
  );

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-scanner-title"
    >
      {/* Hidden native camera & gallery pickers */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleImportImageFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleImportImageFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl overflow-hidden flex flex-col max-h-[95dvh] sm:max-h-[92dvh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-foxit-500/12 text-foxit-600 dark:text-foxit-400 flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="camera-scanner-title" className="font-bold text-sm text-slate-900 dark:text-white truncate">
                Scanner Dokumen PDF
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Luruskan 4 sudut otomatis, hapus bayangan &amp; pilih filter tajam
              </p>
            </div>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px]">
              <button
                type="button"
                disabled={buildingPdf}
                onClick={() => {
                  setStraightenMode(false);
                  setViewMode('camera');
                }}
                className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors ${
                  viewMode === 'camera'
                    ? 'bg-white dark:bg-slate-900 text-foxit-600 dark:text-foxit-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Kamera</span>
              </button>
              <button
                type="button"
                disabled={pages.length === 0 || buildingPdf}
                onClick={() => setViewMode('review')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors disabled:opacity-40 ${
                  viewMode === 'review'
                    ? 'bg-white dark:bg-slate-900 text-foxit-600 dark:text-foxit-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Atur ({pages.length})</span>
              </button>
            </div>
            <button
              type="button"
              disabled={buildingPdf}
              onClick={() => {
                stopCameraStream();
                onClose();
              }}
              aria-label="Tutup"
              className="w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* MAIN CONTENT */}
        {viewMode === 'camera' ? (
          <div className="flex-1 flex flex-col min-h-0 overflow-y-auto bg-slate-950">
            {/* Live Camera Stage */}
            <div className="relative flex-1 min-h-[290px] sm:min-h-[370px] bg-black flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover max-h-[52dvh] ${cameraReady ? 'opacity-100' : 'opacity-0'}`}
              />

              {/* Shutter Flash Effect */}
              {shutterFlash && <div className="absolute inset-0 bg-white/80 pointer-events-none transition-opacity" />}

              {/* Document Framing Guide Overlay (Base Shot / Quick Mode) */}
              {cameraReady && showGuideGrid && (captureMode === 'quick' || psStage === 'base') && (
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-5 sm:p-8">
                  <div className="w-full max-w-[330px] aspect-[1/1.414] max-h-full relative border border-white/30 rounded-lg">
                    <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-3 border-l-3 border-foxit-400 rounded-tl-md" />
                    <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-3 border-r-3 border-foxit-400 rounded-tr-md" />
                    <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-3 border-l-3 border-foxit-400 rounded-bl-md" />
                    <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-3 border-r-3 border-foxit-400 rounded-br-md" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
                    <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
                  </div>
                </div>
              )}

              {/* PhotoScan Base Hint Pill */}
              {cameraReady && captureMode === 'photoscan' && psStage === 'base' && (
                <div className="absolute bottom-3 inset-x-3 flex justify-center pointer-events-none z-10">
                  <span className="px-3 py-1.5 rounded-full bg-slate-950/80 backdrop-blur-xs border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 shadow-lg">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Langkah 1: Posisikan seluruh dokumen di bingkai, lalu jepret</span>
                  </span>
                </div>
              )}

              {/* PhotoScan 4-Dot Guided Anti-Glare Stage */}
              {cameraReady && captureMode === 'photoscan' && psStage === 'corners' && psBaseDataUrl && (
                <div className="absolute inset-0 flex items-center justify-center p-4 sm:p-7 z-10">
                  <div className="w-full max-w-[330px] aspect-[1/1.414] max-h-full relative rounded-xl overflow-hidden border-2 border-dashed border-white/55 shadow-2xl">
                    {/* Ghost base shot so user aligns shifted angles effortlessly */}
                    <img
                      src={psBaseDataUrl}
                      alt="Panduan foto utama"
                      className="absolute inset-0 w-full h-full object-cover opacity-28 pointer-events-none select-none"
                    />

                    {/* Subtle connecting rectangle across the 4 dots */}
                    <div
                      className="absolute border border-white/35 rounded-md pointer-events-none"
                      style={{ left: '24%', right: '24%', top: '23%', bottom: '23%' }}
                    />

                    {/* 4 Iconic PhotoScan Target Dots */}
                    {PHOTOSCAN_DOTS.map((dot) => {
                      const done = Boolean(psCornerShots[dot.idx]);
                      const isActive = psActiveDot === dot.idx && !done;
                      return (
                        <button
                          key={dot.idx}
                          type="button"
                          onClick={() => {
                            if (!done) {
                              setPsActiveDot(dot.idx);
                              void capturePhotoScanCorner(dot.idx);
                            }
                          }}
                          title={done ? `${dot.label} selesai` : `Jepret sudut ${dot.label}`}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                            done
                              ? 'bg-emerald-500 border-2 border-white text-white shadow-lg scale-95'
                              : isActive
                                ? 'bg-white/95 border-3 border-emerald-400 text-slate-900 shadow-[0_0_24px_rgba(255,255,255,0.85)] scale-110'
                                : 'bg-white/65 border-2 border-white/90 text-slate-900 hover:bg-white'
                          }`}
                          style={{ left: `${dot.leftPct}%`, top: `${dot.topPct}%` }}
                        >
                          {done ? (
                            <Check className="w-5 h-5 stroke-[3]" />
                          ) : (
                            <span
                              className={`w-3 h-3 rounded-full ${
                                isActive ? 'bg-emerald-500 animate-ping' : 'bg-slate-900/60'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}

                    {/* Live Moving Aiming Ring (tracks camera shift relative to base frame) */}
                    <div
                      className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-[left,top] duration-100 ease-out"
                      style={{ left: `${psRingPos.x}%`, top: `${psRingPos.y}%` }}
                    >
                      <div
                        className={`w-14 h-14 rounded-full border-3 flex items-center justify-center ${
                          psAligned
                            ? 'border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.9)]'
                            : 'border-white/90 shadow-[0_0_12px_rgba(0,0,0,0.45)]'
                        }`}
                        style={{
                          background:
                            psDwellPct > 0
                              ? `conic-gradient(rgba(16,185,129,0.85) ${psDwellPct * 3.6}deg, transparent 0deg)`
                              : 'transparent',
                        }}
                      >
                        <div className="w-11 h-11 rounded-full bg-slate-950/35 border border-white/50 flex items-center justify-center">
                          <span className="w-2 h-2 rounded-full bg-white" />
                        </div>
                      </div>
                    </div>

                    {/* Floating step instruction */}
                    <div className="absolute bottom-2.5 inset-x-2 flex justify-center pointer-events-none">
                      <span className="px-2.5 py-1 rounded-full bg-slate-950/85 text-[10px] font-bold text-white text-center">
                        Arahkan lingkaran ke {PHOTOSCAN_DOTS[psActiveDot].label} atau ketuk titiknya
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* PhotoScan Glare-Removal Fusion Progress Overlay */}
              {psStage === 'fusing' && (
                <div className="absolute inset-0 z-20 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-3 text-white">
                  <Loader2 className="w-9 h-9 animate-spin text-emerald-400" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold">Menggabungkan PhotoScan Anti-Silau</p>
                    <p className="text-xs text-slate-300">{psFuseStatus}</p>
                  </div>
                  <div className="w-56 h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 rounded-full transition-all duration-200"
                      style={{ width: `${Math.max(5, Math.min(100, psFuseProgress))}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-emerald-300">
                    {psFuseProgress}%
                  </span>
                </div>
              )}

              {/* Camera Top Floating Controls */}
              <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 z-10">
                <div className="flex items-center gap-1.5 min-w-0">
                  {/* PhotoScan vs Quick Mode Switcher */}
                  {psStage === 'base' ? (
                    <div className="inline-flex items-center p-0.5 rounded-full bg-slate-950/80 backdrop-blur-xs border border-white/15 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setCaptureMode('photoscan')}
                        className={`px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1 transition-colors ${
                          captureMode === 'photoscan'
                            ? 'bg-emerald-500 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>PhotoScan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCaptureMode('quick')}
                        className={`px-2.5 py-1 rounded-full font-semibold transition-colors ${
                          captureMode === 'quick'
                            ? 'bg-foxit-500 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Cepat
                      </button>
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-600/90 backdrop-blur-xs border border-emerald-300/60 text-[11px] font-bold text-white tabular-nums">
                      Sudut {Object.keys(psCornerShots).length} / 4
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAutoStraightenOnCapture((v) => !v)}
                    title="Auto-Deteksi & Luruskan Tepi Kertas"
                    className={`px-2.5 py-1.5 rounded-full backdrop-blur-xs border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      autoStraightenOnCapture
                        ? 'bg-emerald-600/90 border-emerald-400 text-white'
                        : 'bg-slate-950/70 border-white/15 text-slate-200 hover:bg-slate-800/80'
                    }`}
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Auto-Lurus</span>
                  </button>
                  {torchSupported && (
                    <button
                      type="button"
                      onClick={() => void handleToggleTorch()}
                      title="Lampu Flash"
                      className={`p-2 rounded-full backdrop-blur-xs border text-white transition-colors ${
                        torchOn
                          ? 'bg-amber-500 border-amber-400'
                          : 'bg-slate-950/70 border-white/15 hover:bg-slate-800/80'
                      }`}
                    >
                      <Flashlight className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowGuideGrid((v) => !v)}
                    title="Panduan Bingkai A4"
                    className={`p-2 rounded-full backdrop-blur-xs border text-white transition-colors ${
                      showGuideGrid
                        ? 'bg-foxit-500/85 border-foxit-400'
                        : 'bg-slate-950/70 border-white/15 hover:bg-slate-800/80'
                    }`}
                  >
                    <Grid3X3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                    title="Ganti Kamera Depan / Belakang"
                    className="p-2 rounded-full bg-slate-950/70 backdrop-blur-xs border border-white/15 text-white hover:bg-slate-800/80"
                  >
                    <SwitchCamera className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Camera Loading / Error Overlay */}
              {cameraStarting && !cameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/90 text-xs">
                  <Loader2 className="w-7 h-7 animate-spin text-foxit-400" />
                  <span>Menghubungkan ke kamera...</span>
                </div>
              )}

              {cameraError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-950/90">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <p className="text-xs text-slate-200 max-w-sm leading-relaxed">{cameraError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void startCameraStream(facingMode)}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Coba Kamera Lagi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Buka Kamera HP</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Pilih Banyak Foto</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Filter Preset Strip */}
            <div className="px-4 py-2 bg-slate-900 border-t border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
                Filter:
              </span>
              {SCAN_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDefaultFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                    defaultFilter === opt.id
                      ? 'bg-foxit-500 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                    style={{ background: opt.swatch }}
                  />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>

            {/* Shutter Action Bar */}
            <div className="px-4 py-3 bg-slate-950 flex items-center justify-between gap-3 shrink-0">
              {psStage === 'corners' ? (
                <>
                  <button
                    type="button"
                    onClick={resetPhotoScanSession}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Ulangi</span>
                  </button>

                  <button
                    type="button"
                    disabled={!cameraReady || capturing}
                    onClick={() => void handleShutterCapture()}
                    aria-label="Jepret sudut aktif"
                    className="w-16 h-16 rounded-full border-4 border-emerald-400 p-1 flex items-center justify-center active:scale-95 transition-transform disabled:opacity-40 shrink-0"
                  >
                    <span className="w-full h-full rounded-full bg-emerald-500 hover:bg-emerald-400 flex flex-col items-center justify-center text-white shadow-lg leading-none">
                      <Camera className="w-5 h-5" />
                      <span className="text-[9px] font-bold font-mono mt-0.5">
                        {Object.keys(psCornerShots).length}/4
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!psBaseDataUrl}
                    onClick={() =>
                      psBaseDataUrl && void finalizePhotoScanFusion(psBaseDataUrl, psCornerShots)
                    }
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-35"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {Object.keys(psCornerShots).length === 0
                        ? 'Lewati'
                        : `Gabung (${Object.keys(psCornerShots).length + 1})`}
                    </span>
                  </button>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={capturing || psStage === 'fusing'}
                      onClick={() => galleryInputRef.current?.click()}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ImagePlus className="w-4 h-4 text-foxit-400" />
                      <span className="hidden sm:inline">Galeri</span>
                    </button>
                    <button
                      type="button"
                      disabled={capturing || psStage === 'fusing'}
                      onClick={() => nativeCameraInputRef.current?.click()}
                      title="Ambil foto dengan kamera bawaan HP"
                      className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap sm:hidden"
                    >
                      <FilePlus2 className="w-4 h-4 text-emerald-400" />
                      <span>Foto</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!cameraReady || capturing || psStage === 'fusing'}
                    onClick={() => void handleShutterCapture()}
                    aria-label="Jepret halaman dokumen"
                    className={`w-16 h-16 rounded-full border-4 p-1 flex items-center justify-center active:scale-95 transition-transform disabled:opacity-40 shrink-0 ${
                      captureMode === 'photoscan' ? 'border-emerald-400' : 'border-white/90'
                    }`}
                  >
                    <span
                      className={`w-full h-full rounded-full flex items-center justify-center text-white shadow-lg ${
                        captureMode === 'photoscan'
                          ? 'bg-emerald-500 hover:bg-emerald-400'
                          : 'bg-foxit-500 hover:bg-foxit-400'
                      }`}
                    >
                      {capturing ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : captureMode === 'photoscan' ? (
                        <Sparkles className="w-6 h-6" />
                      ) : (
                        <Camera className="w-6 h-6" />
                      )}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={pages.length === 0 || psStage === 'fusing'}
                    onClick={() => setViewMode('review')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-35"
                  >
                    <span>Lanjut ({pages.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

            {/* Captured Multi-Page Live Thumbnail Strip */}
            {pages.length > 0 && (
              <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
                {pages.map((p, idx) => (
                  <div
                    key={p.id}
                    className="relative shrink-0 w-14 h-18 rounded-lg overflow-hidden border-2 border-slate-700 hover:border-foxit-400 group bg-white cursor-pointer"
                    onClick={() => {
                      setSelectedPageId(p.id);
                      setViewMode('review');
                    }}
                  >
                    <img
                      src={p.previewDataUrl}
                      alt={`Halaman ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-0.5 left-0.5 px-1.5 py-0.2 rounded bg-slate-950/80 text-[10px] font-bold font-mono text-white">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeletePage(p.id);
                      }}
                      title="Hapus halaman"
                      className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-600/90 text-white flex items-center justify-center"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* REVIEW, STRAIGHTEN & ENHANCE VIEW */
          <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
            {/* Page Strip + Add More */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar shrink-0">
              {pages.map((p, idx) => {
                const active = selectedPage?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPageId(p.id)}
                    className={`relative shrink-0 w-16 h-20 rounded-xl overflow-hidden border-2 transition-all bg-white ${
                      active
                        ? 'border-foxit-500 ring-2 ring-foxit-500/25'
                        : 'border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={p.previewDataUrl} alt={`Hal ${idx + 1}`} className="w-full h-full object-cover" />
                    <span
                      className={`absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${
                        active ? 'bg-foxit-500 text-white' : 'bg-slate-900/75 text-white'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    {((p.cropQuad && !isFullQuad(p.cropQuad)) || Math.abs(p.skewAngle ?? 0) >= 0.5) && (
                      <span
                        title="Sudah diluruskan"
                        className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs"
                      >
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={buildingPdf}
                onClick={() => {
                  setStraightenMode(false);
                  setViewMode('camera');
                }}
                className="shrink-0 w-16 h-20 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-foxit-500 text-slate-500 dark:text-slate-400 hover:text-foxit-600 dark:hover:text-foxit-400 flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <Camera className="w-4 h-4" />
                <span className="text-[10px] font-semibold">+ Scan</span>
              </button>
              <button
                type="button"
                disabled={buildingPdf}
                onClick={() => galleryInputRef.current?.click()}
                className="shrink-0 w-16 h-20 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <ImagePlus className="w-4 h-4" />
                <span className="text-[10px] font-semibold">+ Foto</span>
              </button>
              {pages.length >= 2 && (
                <button
                  type="button"
                  disabled={buildingPdf || Boolean(processingPageId)}
                  onClick={() => void handleFuseGalleryPagesAntiGlare()}
                  title="Gabungkan beberapa foto dokumen yang sama untuk menghapus pantulan silau (PhotoScan)"
                  className="shrink-0 px-3 h-20 rounded-xl border-2 border-dashed border-emerald-400 dark:border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/35 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex flex-col items-center justify-center gap-1 transition-colors disabled:opacity-45"
                >
                  <Sparkles className="w-4 h-4" />
                  <span className="text-[10px] font-bold leading-tight text-center">
                    Gabung
                    <br />
                    Anti-Silau
                  </span>
                </button>
              )}
            </div>

            {/* Selected Page Preview / 4-Corner Straightener + Controls */}
            {selectedPage && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                {/* Preview / Straighten Column */}
                <div className="md:col-span-6 space-y-2.5">
                  {/* View Switcher: Hasil Scan vs Luruskan (4 Sudut) */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setStraightenMode(false)}
                        className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors ${
                          !straightenMode
                            ? 'bg-white dark:bg-slate-900 text-foxit-600 dark:text-foxit-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Hasil Scan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStraightenMode(true)}
                        className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors ${
                          straightenMode
                            ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Crop className="w-3 h-3" />
                        <span>Luruskan (4 Sudut)</span>
                      </button>
                    </div>

                    {!straightenMode && (
                      <button
                        type="button"
                        onClick={() => setShowBeforeOriginal((v) => !v)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors ${
                          showBeforeOriginal
                            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        <span>{showBeforeOriginal ? 'Foto Asli' : 'Bandingkan'}</span>
                      </button>
                    )}
                  </div>

                  {straightenMode ? (
                    <ScanCornerEditor
                      imageSrc={rawRotatedPreviewUrl || selectedPage.rawDataUrl}
                      initialQuad={selectedPage.cropQuad || FULL_SCAN_QUAD}
                      detecting={detectingEdges}
                      applying={Boolean(processingPageId)}
                      onAutoDetect={() => void handleAutoDetectOnSelected(false)}
                      onApply={(quad) => void handleApplyStraightenQuad(quad)}
                      onCancel={() => setStraightenMode(false)}
                    />
                  ) : (
                    <div className="space-y-2">
                      <div className="rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 flex flex-col items-center justify-center min-h-[260px] max-h-[380px] relative overflow-hidden">
                        <img
                          src={showBeforeOriginal ? rawRotatedPreviewUrl || selectedPage.rawDataUrl : selectedPage.previewDataUrl}
                          alt={`Preview halaman ${selectedIndex + 1}`}
                          className="max-h-[330px] max-w-full object-contain rounded-sm shadow-md bg-white"
                        />
                        {(processingPageId || detectingEdges) && (
                          <div className="absolute inset-0 bg-slate-950/45 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 text-white text-[11px] font-semibold">
                            <Loader2 className="w-6 h-6 animate-spin" />
                            <span>{detectingEdges ? 'Mendeteksi tepi kertas...' : 'Memproses hasil scan...'}</span>
                          </div>
                        )}
                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-bold font-mono">
                          {showBeforeOriginal
                            ? `Asli · Hal ${selectedIndex + 1}`
                            : `Hal ${selectedIndex + 1} / ${pages.length}`}
                        </span>
                        {!showBeforeOriginal && isSelectedStraightened && (
                          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold inline-flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" />
                            <span>Sudah Lurus</span>
                          </span>
                        )}
                      </div>

                      {/* Quick Straighten Shortcut Bar */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={detectingEdges || Boolean(processingPageId)}
                          onClick={() => void handleAutoDetectOnSelected(true)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <ScanLine className="w-3.5 h-3.5" />
                          <span>Deteksi &amp; Luruskan Otomatis</span>
                        </button>
                        <button
                          type="button"
                          disabled={detectingEdges || Boolean(processingPageId)}
                          onClick={() => void handleAutoDeskewSelected()}
                          className="px-2.5 py-1.5 rounded-lg bg-foxit-50 dark:bg-foxit-500/15 border border-foxit-200 dark:border-foxit-500/35 text-foxit-700 dark:text-foxit-300 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Luruskan Teks</span>
                        </button>
                        <button
                          type="button"
                          disabled={detectingEdges || Boolean(processingPageId)}
                          onClick={() => setStraightenMode(true)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Crop className="w-3.5 h-3.5" />
                          <span>Atur Sudut Manual</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Page Tools Column */}
                <div className="md:col-span-6 space-y-3.5">
                  {/* Rotate & Reorder & Delete */}
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-slate-700 dark:text-slate-200">
                      Posisi &amp; Urutan Halaman {selectedIndex + 1}
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(processingPageId)}
                        onClick={() => handleRotateSelected(-90)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Kiri</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(processingPageId)}
                        onClick={() => handleRotateSelected(90)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold inline-flex items-center gap-1"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>Kanan</span>
                      </button>
                      <button
                        type="button"
                        disabled={selectedIndex <= 0}
                        onClick={() => handleMovePage(selectedIndex, -1)}
                        title="Geser halaman ke sebelumnya"
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-35"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={selectedIndex < 0 || selectedIndex >= pages.length - 1}
                        onClick={() => handleMovePage(selectedIndex, 1)}
                        title="Geser halaman ke berikutnya"
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-35"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePage(selectedPage.id)}
                        className="ml-auto px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/70 font-semibold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>

                  {/* Per-page Filter Selection (7 CamScanner-grade filters) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-semibold text-slate-700 dark:text-slate-200">
                        Filter Dokumen PDF
                      </label>
                      {pages.length > 1 && (
                        <button
                          type="button"
                          disabled={Boolean(processingPageId)}
                          onClick={() => void handleApplyFilterAndToneToAll(selectedPage.filter, true)}
                          className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline"
                        >
                          Terapkan ke Semua ({pages.length})
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SCAN_FILTER_OPTIONS.map((opt) => {
                        const active = selectedPage.filter === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={Boolean(processingPageId)}
                            onClick={() => void handleUpdatePage(selectedPage.id, { filter: opt.id })}
                            className={`px-2.5 py-2 rounded-xl border text-left transition-colors ${
                              active
                                ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-bold text-[11px]">
                              <span className="inline-flex items-center gap-1.5 truncate">
                                <span
                                  className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                                  style={{ background: opt.swatch }}
                                />
                                <span className="truncate">{opt.label}</span>
                              </span>
                              {active && <Check className="w-3 h-3 shrink-0" />}
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                              {opt.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fine Adjustments Accordion (Skew, Brightness, Contrast, Sharpness) */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowFineTune((v) => !v)}
                      className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-foxit-500" />
                        <span>Atur Halus (Miring, Terang, Kontras, Noise, Tajam)</span>
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {showFineTune ? 'Tutup' : 'Buka'}
                      </span>
                    </button>

                    {showFineTune && (
                      <div className="px-3 pb-3 pt-1.5 space-y-2.5 border-t border-slate-200/70 dark:border-slate-800">
                        <label className="block space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">
                              Kemiringan Halus (Deskew)
                            </span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {sliderSkew > 0 ? `+${sliderSkew.toFixed(1)}°` : `${sliderSkew.toFixed(1)}°`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-15}
                            max={15}
                            step={0.5}
                            value={sliderSkew}
                            onChange={(e) => {
                              const nextSkew = parseFloat(e.target.value);
                              setSliderSkew(nextSkew);
                              scheduleSliderUpdate(selectedPage.id, nextSkew, sliderAdj);
                            }}
                            className="w-full accent-foxit-500"
                          />
                        </label>

                        <label className="block space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">Kecerahan</span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {sliderAdj.brightness > 0 ? `+${sliderAdj.brightness}` : sliderAdj.brightness}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-40}
                            max={40}
                            step={2}
                            value={sliderAdj.brightness}
                            onChange={(e) => {
                              const nextAdj = { ...sliderAdj, brightness: parseInt(e.target.value, 10) };
                              setSliderAdj(nextAdj);
                              scheduleSliderUpdate(selectedPage.id, sliderSkew, nextAdj);
                            }}
                            className="w-full accent-foxit-500"
                          />
                        </label>

                        <label className="block space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">Kontras</span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {sliderAdj.contrast > 0 ? `+${sliderAdj.contrast}` : sliderAdj.contrast}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-40}
                            max={40}
                            step={2}
                            value={sliderAdj.contrast}
                            onChange={(e) => {
                              const nextAdj = { ...sliderAdj, contrast: parseInt(e.target.value, 10) };
                              setSliderAdj(nextAdj);
                              scheduleSliderUpdate(selectedPage.id, sliderSkew, nextAdj);
                            }}
                            className="w-full accent-foxit-500"
                          />
                        </label>

                        <label className="block space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">Ketajaman Teks</span>
                            <span className="font-mono tabular-nums text-slate-500">{sliderAdj.sharpness}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={sliderAdj.sharpness}
                            onChange={(e) => {
                              const nextAdj = { ...sliderAdj, sharpness: parseInt(e.target.value, 10) };
                              setSliderAdj(nextAdj);
                              scheduleSliderUpdate(selectedPage.id, sliderSkew, nextAdj);
                            }}
                            className="w-full accent-foxit-500"
                          />
                        </label>

                        <label className="block space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">
                              Hapus Noise (Denoise)
                            </span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {sliderAdj.denoise ?? 0}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={sliderAdj.denoise ?? 0}
                            onChange={(e) => {
                              const nextAdj = { ...sliderAdj, denoise: parseInt(e.target.value, 10) };
                              setSliderAdj(nextAdj);
                              scheduleSliderUpdate(selectedPage.id, sliderSkew, nextAdj);
                            }}
                            className="w-full accent-foxit-500"
                          />
                        </label>

                        <div className="flex justify-end pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              const resetAdj = { ...DEFAULT_SCAN_ADJUSTMENTS };
                              setSliderSkew(0);
                              setSliderAdj(resetAdj);
                              void handleUpdatePage(selectedPage.id, { skewAngle: 0, adjustments: resetAdj });
                            }}
                            className="text-[11px] font-semibold text-slate-500 hover:text-foxit-600 dark:hover:text-foxit-400"
                          >
                            Reset ke Standar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Output Settings */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Nama File PDF
                      </label>
                      <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden">
                        <input
                          type="text"
                          value={fileName}
                          onChange={(e) => setFileName(e.target.value)}
                          placeholder="Scan_Dokumen"
                          className="flex-1 min-w-0 h-9 px-3 bg-transparent text-xs focus:outline-none"
                        />
                        <span className="px-2.5 py-2 text-[11px] font-mono text-slate-500 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800">
                          .pdf
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">Ukuran Kertas</span>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setPageSizeMode('a4')}
                          className={`px-2.5 py-1 rounded-md font-semibold ${
                            pageSizeMode === 'a4'
                              ? 'bg-white dark:bg-slate-900 text-foxit-600 dark:text-foxit-400 shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          A4 Otomatis
                        </button>
                        <button
                          type="button"
                          onClick={() => setPageSizeMode('fit')}
                          className={`px-2.5 py-1 rounded-md font-semibold ${
                            pageSizeMode === 'fit'
                              ? 'bg-white dark:bg-slate-900 text-foxit-600 dark:text-foxit-400 shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          Sesuai Scan
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Build PDF Progress */}
            {buildingPdf && (
              <div className="p-3 rounded-xl bg-foxit-50/70 dark:bg-foxit-500/10 border border-foxit-200 dark:border-foxit-500/30 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-foxit-700 dark:text-foxit-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{buildStatus}</span>
                  </span>
                  <span className="font-mono tabular-nums">{buildProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-foxit-200/70 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-foxit-500 rounded-full transition-all duration-200"
                    style={{ width: `${Math.max(5, Math.min(100, buildProgress))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer CTA Bar */}
        {pages.length > 0 && (
          <div className="px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {pages.length} halaman siap dijadikan 1 PDF
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={buildingPdf}
                onClick={() => void handleFinalize('download')}
                className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                disabled={buildingPdf}
                onClick={() => void handleFinalize('editor')}
                className="h-9 px-4 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                {buildingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Buka di Editor ({pages.length} Hal)</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
