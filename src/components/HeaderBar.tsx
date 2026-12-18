import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  CloudUpload,
  Crown,
  Download,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  Printer,
  Redo2,
  Save,
  Search,
  Shield,
  Sun,
  Ticket,
  Undo2,
  X,
} from 'lucide-react';
import type { AppUser, SiteBranding } from '../types/account';
import type { PdfDocument } from '../types/pdf';
import { formatRemainingCountdown } from '../utils/apiClient';

export interface ActiveAdUnlockSummary {
  featureKey: string;
  label: string;
  expiresAt: number;
}

interface HeaderBarProps {
  documents: PdfDocument[];
  activeDocId: string;
  canUndo: boolean;
  canRedo: boolean;
  darkMode: boolean;
  user: AppUser | null;
  branding: SiteBranding;
  activeAdUnlocks?: ActiveAdUnlockSummary[];
  nowMs?: number;
  isLoading?: boolean;
  onToggleLeftSidebar: () => void;
  onImportPdf: () => void;
  onSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleFind: () => void;
  onPrint: () => void;
  onSwitchDoc: (id: string) => void;
  onCloseDoc: (id: string) => void;
  onCreateNewDoc: () => void;
  onExportPdf: () => void;
  onOpenCloudSave: () => void;
  onOpenPremium: () => void;
  onOpenLogin: (tab?: 'login' | 'register') => void;
  onOpenDashboard: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
  onToggleDarkMode: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  documents,
  activeDocId,
  canUndo,
  canRedo,
  darkMode,
  user,
  branding,
  activeAdUnlocks = [],
  nowMs = Date.now(),
  isLoading = false,
  onToggleLeftSidebar,
  onImportPdf,
  onSave,
  onUndo,
  onRedo,
  onToggleFind,
  onPrint,
  onSwitchDoc,
  onCloseDoc,
  onCreateNewDoc,
  onExportPdf,
  onOpenCloudSave,
  onOpenPremium,
  onOpenLogin,
  onOpenDashboard,
  onOpenAdmin,
  onLogout,
  onToggleDarkMode,
}) => {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [unlockPopoverOpen, setUnlockPopoverOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const unlockMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatarUrl]);

  useEffect(() => {
    setLogoFailed(false);
  }, [branding.logoUrl]);

  useEffect(() => {
    if (!accountMenuOpen && !unlockPopoverOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (accountMenuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
      if (unlockPopoverOpen && unlockMenuRef.current && !unlockMenuRef.current.contains(e.target as Node)) {
        setUnlockPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [accountMenuOpen, unlockPopoverOpen]);

  const isPremium = user?.plan === 'premium' || user?.role === 'admin';
  const liveUnlocks = !isPremium ? activeAdUnlocks.filter((u) => u.expiresAt > nowMs) : [];
  const primaryUnlock = liveUnlocks[0] || null;
  const userInitial = (user?.name || user?.email || 'U').trim().charAt(0).toUpperCase();

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Memuat menu header"
        className="h-12 px-2 sm:px-4 flex items-center justify-between gap-1 sm:gap-2 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 select-none"
      >
        {/* Left Skeleton: Mobile Menu, Brand & Quick Action Menus */}
        <div className="flex items-center gap-1 sm:gap-2.5 min-w-0">
          <div className="lg:hidden w-7 h-7 sm:w-8 sm:h-8 rounded-xl skeleton-shimmer shrink-0" />

          <div className="flex items-center gap-2 pr-1 sm:pr-3 sm:border-r border-slate-200 dark:border-slate-800 shrink-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl skeleton-shimmer shrink-0" />
            <div className="hidden sm:block w-24 h-3.5 rounded-full skeleton-shimmer" />
          </div>

          <div className="flex items-center gap-1 min-w-0">
            <div className="w-8 sm:w-[74px] h-7 sm:h-8 rounded-xl skeleton-shimmer shrink-0" />
            <div className="hidden sm:block w-8 h-8 rounded-xl skeleton-shimmer shrink-0" />
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl skeleton-shimmer shrink-0" />
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl skeleton-shimmer shrink-0" />
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl skeleton-shimmer shrink-0" />
            <div className="hidden xl:block w-8 h-8 rounded-xl skeleton-shimmer shrink-0" />
          </div>
        </div>

        {/* Center Skeleton: Desktop Multi-Document Tabs */}
        <div className="hidden lg:flex items-center gap-1.5 max-w-md min-w-0 px-1">
          <div className="w-36 h-7 rounded-full skeleton-shimmer shrink-0" />
          <div className="w-16 h-7 rounded-full skeleton-shimmer shrink-0" />
        </div>

        {/* Right Skeleton: Cloud, Premium, Export, Profile Avatar Pill & Theme */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <div className="hidden sm:block w-9 xl:w-28 h-8 rounded-xl skeleton-shimmer shrink-0" />
          <div className="w-8 md:w-22 h-8 rounded-xl skeleton-shimmer shrink-0" />
          <div className="w-9 sm:w-20 h-8 rounded-xl skeleton-shimmer shrink-0" />
          <div className="flex items-center gap-1.5 pl-1 pr-2 py-1 h-8 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 shrink-0">
            <div className="w-6 h-6 rounded-lg skeleton-shimmer shrink-0" />
            <div className="hidden xl:block w-16 h-3 rounded-full skeleton-shimmer" />
            <div className="w-3 h-3 rounded-full skeleton-shimmer shrink-0" />
          </div>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl skeleton-shimmer shrink-0" />
        </div>
      </div>
    );
  }

  return (
    <div className="h-12 px-2 sm:px-4 flex items-center justify-between gap-1 sm:gap-2 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 select-none">
      {/* Left: Mobile Menu, Brand & Quick Actions */}
      <div className="flex items-center gap-1 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleLeftSidebar}
          title="Halaman, Font & QR Code"
          className="lg:hidden p-1.5 sm:p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 pr-1 sm:pr-3 sm:border-r border-slate-200 dark:border-slate-800 shrink-0">
          {branding.logoUrl && !logoFailed ? (
            <img
              src={branding.logoUrl}
              alt={branding.siteName}
              onError={() => setLogoFailed(true)}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl object-contain bg-white border border-slate-200/80 dark:border-slate-700/80 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-foxit-500 text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          )}
          <span className="font-extrabold text-sm tracking-tight text-slate-900 dark:text-white whitespace-nowrap hidden sm:inline">
            {branding.siteName}
          </span>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
          <button
            type="button"
            onClick={onImportPdf}
            title="Import PDF (Ctrl+O)"
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl bg-foxit-50 dark:bg-foxit-500/15 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-foxit-600 dark:text-foxit-400 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Import</span>
          </button>
          <button
            type="button"
            onClick={onSave}
            title="Simpan Sesi (Ctrl+S)"
            className="hidden sm:inline-flex p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <Save className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 sm:p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-35 shrink-0"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-1.5 sm:p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-35 shrink-0"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleFind}
            title="Cari & Ganti (Ctrl+F)"
            className="p-1.5 sm:p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors shrink-0"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onPrint}
            title="Cetak (Ctrl+P)"
            className="hidden xl:inline-flex p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center: Multi-Document Tabs (Desktop) */}
      <div className="hidden lg:flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-md min-w-0 px-1">
        {documents.map((doc) => {
          const isActive = doc.id === activeDocId;
          return (
            <div
              key={doc.id}
              onClick={() => onSwitchDoc(doc.id)}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSwitchDoc(doc.id);
              }}
              className={`group flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border transition-colors max-w-[175px] cursor-pointer shrink-0 ${
                isActive
                  ? 'bg-foxit-500/12 dark:bg-foxit-500/20 border-foxit-500/40 text-foxit-700 dark:text-foxit-300 font-semibold'
                  : 'bg-slate-100/80 dark:bg-slate-800/70 border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 font-medium'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate" title={doc.name}>
                {doc.name}
              </span>
              {documents.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseDoc(doc.id);
                  }}
                  title="Tutup tab"
                  className="p-0.5 rounded-full hover:bg-slate-300/60 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 opacity-60 group-hover:opacity-100"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={onCreateNewDoc}
          title="Dokumen Baru"
          className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-foxit-600 dark:hover:text-foxit-400 transition-colors shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Baru</span>
        </button>
      </div>

      {/* Right: Ad Unlock Countdown, Cloud Save, Premium/Voucher, Export, Account & Theme */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {primaryUnlock && (
          <div className="relative" ref={unlockMenuRef}>
            <button
              type="button"
              onClick={() => setUnlockPopoverOpen((o) => !o)}
              title="Fitur terbuka lewat iklan beserta sisa waktunya"
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border border-emerald-300/80 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="hidden lg:inline max-w-[110px] truncate">{primaryUnlock.label}</span>
              <span className="font-mono font-bold tabular-nums">
                {formatRemainingCountdown(primaryUnlock.expiresAt - nowMs)}
              </span>
              {liveUnlocks.length > 1 && (
                <span className="px-1 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold leading-none">
                  +{liveUnlocks.length - 1}
                </span>
              )}
            </button>

            {unlockPopoverOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-3 z-50 space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-500" />
                    Akses Iklan Aktif
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {liveUnlocks.length} fitur
                  </span>
                </div>
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {liveUnlocks.map((item) => (
                    <div
                      key={item.featureKey}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200/70 dark:border-emerald-800/60 text-xs"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.label}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300 shrink-0">
                        {formatRemainingCountdown(item.expiresAt - nowMs)}
                      </span>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUnlockPopoverOpen(false);
                    onOpenPremium();
                  }}
                  className="w-full py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  Upgrade Permanen / Tukar Voucher
                </button>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenCloudSave}
          title="Simpan PDF ke Cloud Dashboard"
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <CloudUpload className="w-3.5 h-3.5 text-foxit-500" />
          <span className="hidden xl:inline">Simpan Cloud</span>
        </button>

        <button
          type="button"
          onClick={onOpenPremium}
          title="Paket Premium & Tukar Voucher"
          className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            isPremium
              ? 'border-amber-300/80 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
          }`}
        >
          <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="hidden md:inline">{isPremium ? 'Premium' : 'Upgrade'}</span>
        </button>

        <button
          type="button"
          onClick={onExportPdf}
          title="Ekspor ke PDF, PNG, atau JPG"
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Ekspor</span>
        </button>

        {/* Auth / User Account Menu */}
        {user ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setAccountMenuOpen((o) => !o)}
              className="flex items-center gap-1 sm:gap-1.5 pl-1 pr-1.5 sm:pl-1.5 sm:pr-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              {user.avatarUrl && !avatarFailed ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-6 h-6 rounded-lg object-cover shrink-0"
                />
              ) : (
                <span className="w-6 h-6 rounded-lg bg-slate-900 dark:bg-foxit-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {userInitial}
                </span>
              )}
              <span className="hidden xl:inline max-w-[96px] truncate">{user.name}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {accountMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-2 z-50">
                <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
                  <p className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 mt-1">
                    Paket {isPremium ? 'Premium' : 'Free'} · {user.role === 'admin' ? 'Admin' : 'Pengguna'}
                  </p>
                </div>

                <div className="p-1.5 space-y-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenDashboard();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-left"
                  >
                    <LayoutDashboard className="w-4 h-4 text-slate-500" />
                    <span>Dashboard Cloud</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenCloudSave();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-left sm:hidden"
                  >
                    <CloudUpload className="w-4 h-4 text-slate-500" />
                    <span>Simpan ke Cloud</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenPremium();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-left"
                  >
                    <Ticket className="w-4 h-4 text-amber-500" />
                    <span>Paket Premium &amp; Voucher</span>
                  </button>

                  {user.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onOpenAdmin();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-foxit-700 dark:text-foxit-300 hover:bg-foxit-50 dark:hover:bg-foxit-500/15 font-semibold text-left"
                    >
                      <Shield className="w-4 h-4 text-foxit-500" />
                      <span>Admin Panel</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 font-medium text-left"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenLogin('login')}
            title="Masuk atau Daftar Akun"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Masuk</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleDarkMode}
          title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
          className="p-1.5 sm:p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors shrink-0"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
