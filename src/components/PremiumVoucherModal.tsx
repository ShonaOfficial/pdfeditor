import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  Lock,
  Play,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
import type { AppUser, FeatureFlag, PlanPackage, PlanSettings, VoucherPreview } from '../types/account';
import {
  apiClient,
  ApiError,
  calculatePackageSavings,
  formatDateId,
  formatIdr,
  formatRemainingCountdown,
  formatUnlockDurationText,
  getBaseReferencePackage,
} from '../utils/apiClient';

interface PremiumVoucherModalProps {
  open: boolean;
  user: AppUser | null;
  features: FeatureFlag[];
  planSettings: PlanSettings;
  planPackages: PlanPackage[];
  blockedFeatureKey?: string | null;
  featureUnlocks?: Record<string, number>;
  nowMs?: number;
  onWatchAdToUnlock?: (feature: FeatureFlag) => void;
  onClose: () => void;
  onOpenLogin: () => void;
  onUserUpdated: (user: AppUser, message: string) => void;
}

export const PremiumVoucherModal: React.FC<PremiumVoucherModalProps> = ({
  open,
  user,
  features,
  planSettings,
  planPackages,
  blockedFeatureKey,
  featureUnlocks = {},
  nowMs = Date.now(),
  onWatchAdToUnlock,
  onClose,
  onOpenLogin,
  onUserUpdated,
}) => {
  const [tierFilter, setTierFilter] = useState<'all' | 'premium' | 'free'>('all');
  const [voucherCode, setVoucherCode] = useState('');
  const [preview, setPreview] = useState<VoucherPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setSuccessMsg(null);
      setPreview(null);
    }
  }, [open, blockedFeatureKey]);

  if (!open) return null;

  const isPremium = user?.plan === 'premium' || user?.role === 'admin';
  const blockedFeature = blockedFeatureKey
    ? features.find((f) => f.featureKey === blockedFeatureKey) || null
    : null;

  const activePackages = planPackages
    .filter((p) => p.active)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const baseRef = getBaseReferencePackage(activePackages, planSettings.monthlyPriceIdr);

  const visiblePackages = activePackages.filter((p) =>
    tierFilter === 'all' ? true : p.tier === tierFilter
  );

  const handleCheckVoucher = async (codeOverride?: string) => {
    const code = (codeOverride ?? voucherCode).trim().toUpperCase();
    if (!code) {
      setError('Masukkan kode voucher terlebih dahulu.');
      return;
    }
    if (!user) {
      setError('Silakan masuk atau daftar akun terlebih dahulu untuk memeriksa dan menukarkan voucher.');
      return;
    }
    setError(null);
    setSuccessMsg(null);
    setChecking(true);
    try {
      const res = await apiClient.previewVoucher(code);
      setVoucherCode(code);
      setPreview(res);
    } catch (err) {
      setPreview(null);
      setError(err instanceof ApiError ? err.message : 'Kode voucher tidak valid.');
    } finally {
      setChecking(false);
    }
  };

  const handleRedeemVoucher = async () => {
    const code = voucherCode.trim().toUpperCase();
    if (!code) {
      setError('Masukkan kode voucher terlebih dahulu.');
      return;
    }
    if (!user) {
      onOpenLogin();
      return;
    }
    setError(null);
    setSuccessMsg(null);
    setRedeeming(true);
    try {
      const res = await apiClient.redeemVoucher(code);
      setSuccessMsg(res.message);
      setPreview(null);
      setVoucherCode('');
      onUserUpdated(res.user, res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menukarkan kode voucher.');
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="premium-modal-title"
    >
      <div className="w-full max-w-5xl my-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2 id="premium-modal-title" className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-500" />
              <span>Pilihan Paket &amp; Kode Voucher</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {user
                ? `Akun Anda: ${user.email} · Paket ${isPremium ? 'Premium' : 'Free'}${
                    isPremium
                      ? user.planExpiresAt
                        ? ` · Berlaku s/d ${formatDateId(user.planExpiresAt)}`
                        : ' · Permanen (Tanpa Batas Waktu)'
                      : ''
                  }`
                : 'Masuk untuk mengaktifkan paket Premium dengan kode voucher atau menyimpan PDF ke Cloud.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {/* Blocked feature notice + Watch Ad to Unlock */}
          {blockedFeature && !isPremium && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70">
                <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      Fitur "{blockedFeature.label}" termasuk dalam paket Premium.
                    </p>
                    <p className="text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                      {blockedFeature.description}.{' '}
                      {blockedFeature.unlockableViaAd
                        ? `Buka gratis selama ${formatUnlockDurationText(blockedFeature.adUnlockMinutes)} dengan menonton iklan, atau gunakan voucher di bawah.`
                        : 'Aktifkan Premium menggunakan kode voucher di bawah ini.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {blockedFeature.unlockableViaAd && onWatchAdToUnlock && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onWatchAdToUnlock(blockedFeature);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Tonton Iklan · Buka {formatUnlockDurationText(blockedFeature.adUnlockMinutes)}</span>
                    </button>
                  )}
                  {!user && (
                    <button
                      type="button"
                      onClick={onOpenLogin}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Masuk / Daftar
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Active Ad-Unlocked Features with Live Countdown */}
          {!isPremium &&
            Object.entries(featureUnlocks).some(([, exp]) => exp > nowMs) && (
              <div className="p-4 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Fitur Premium Sedang Terbuka via Iklan</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(featureUnlocks)
                    .filter(([, exp]) => exp > nowMs)
                    .sort((a, b) => a[1] - b[1])
                    .map(([fKey, exp]) => {
                      const feat = features.find((item) => item.featureKey === fKey);
                      return (
                        <div
                          key={fKey}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {feat?.label || fKey}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                            {formatRemainingCountdown(exp - nowMs)}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

          {/* Voucher Redemption Bar */}
          <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ticket className="w-4 h-4 text-foxit-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Punya Kode Voucher Promo atau Trial Premium?
                </h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Contoh kode bawaan: <strong className="font-mono text-slate-800 dark:text-slate-200">GRATISPRO</strong> ·{' '}
                <strong className="font-mono text-slate-800 dark:text-slate-200">DISKON50</strong> ·{' '}
                <strong className="font-mono text-slate-800 dark:text-slate-200">HEMAT20K</strong>
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={voucherCode}
                onChange={(e) => {
                  setVoucherCode(e.target.value.toUpperCase());
                  setPreview(null);
                  setError(null);
                }}
                placeholder="Ketik kode voucher (mis. GRATISPRO)"
                className="flex-1 px-3.5 py-2.5 rounded-xl text-xs font-mono uppercase bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
              />
              <button
                type="button"
                disabled={checking || redeeming}
                onClick={() => void handleCheckVoucher()}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {checking ? 'Memeriksa...' : 'Cek Voucher'}
              </button>
              <button
                type="button"
                disabled={redeeming || checking}
                onClick={() => void handleRedeemVoucher()}
                className="px-4 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {redeeming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{user ? 'Tukar & Aktifkan' : 'Masuk untuk Tukar'}</span>
              </button>
            </div>

            {preview && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Voucher {preview.voucher.code} valid · {preview.benefitLabel}
                  </p>
                  <p className="text-emerald-800/80 dark:text-emerald-300/80">
                    {preview.voucher.description}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <span className="line-through text-slate-400 mr-2">{formatIdr(preview.originalPriceIdr)}</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300 text-sm">
                    {preview.finalPriceIdr === 0 ? 'GRATIS' : formatIdr(preview.finalPriceIdr)}
                  </span>
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}
          </div>

          {/* Package Filter Header */}
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Daftar Paket, Keuntungan &amp; Perhitungan Hemat
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Seluruh paket, harga hemat, keuntungan, dan fitur dikelola langsung dari Panel Admin.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {(
                [
                  { id: 'all', label: `Semua (${activePackages.length})` },
                  { id: 'premium', label: 'Premium' },
                  { id: 'free', label: 'Free' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTierFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    tierFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Dynamic Packages Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visiblePackages.map((pkg) => {
              const sav = calculatePackageSavings(pkg, baseRef);
              const includedFeatures = features.filter(
                (f) => f.enabled && pkg.featureKeys.includes(f.featureKey)
              );
              const isProPkg = pkg.tier === 'premium';

              return (
                <div
                  key={pkg.id}
                  className={`p-5 rounded-xl bg-white dark:bg-slate-900 flex flex-col justify-between gap-4 ${
                    pkg.isPopular
                      ? 'border-2 border-foxit-500/80 ring-1 ring-foxit-500/20'
                      : 'border border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-3.5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-base font-bold text-slate-900 dark:text-white">{pkg.name}</h4>
                          {(pkg.badgeText || sav.savingsPercent > 0) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-foxit-500/12 text-foxit-700 dark:text-foxit-300 text-[10px] font-bold">
                              <Sparkles className="w-2.5 h-2.5" />
                              {pkg.badgeText || `Hemat ${sav.savingsPercent}%`}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          {pkg.tier}
                        </span>
                      </div>
                      {pkg.tagline && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{pkg.tagline}</p>
                      )}

                      <div className="mt-3 flex items-baseline justify-between gap-2 flex-wrap">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                            {isProPkg ? formatIdr(pkg.priceIdr) : 'Rp 0'}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            /{pkg.durationLabel}
                          </span>
                        </div>
                        {sav.savingsIdr > 0 && (
                          <span className="text-xs line-through font-mono tabular-nums text-slate-400">
                            {formatIdr(sav.referencePriceIdr)}
                          </span>
                        )}
                      </div>

                      {/* Savings & Effective Cost Box */}
                      {isProPkg && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                          {sav.savingsIdr > 0 && (
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-400 font-bold">
                              Hemat {formatIdr(sav.savingsIdr)} ({sav.savingsPercent}%)
                            </span>
                          )}
                          {pkg.durationDays > 0 && (
                            <span className="text-slate-500 dark:text-slate-400">
                              Setara {formatIdr(sav.pricePerMonthIdr)}/bulan
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Benefits */}
                    {pkg.benefits.length > 0 && (
                      <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-1.5">
                        <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          Keuntungan Utama:
                        </p>
                        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                          {pkg.benefits.map((b, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Included Features */}
                    <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        Termasuk {includedFeatures.length} Fitur:
                      </p>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {includedFeatures.map((f) => (
                          <li key={f.featureKey} className="flex items-start gap-1.5">
                            <Check
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                isProPkg ? 'text-foxit-500' : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            />
                            <span className="leading-snug">{f.label}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Card Footer Action */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                    {!isProPkg ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {user
                          ? isPremium
                            ? 'Anda sedang menggunakan paket Premium.'
                            : 'Paket aktif Anda saat ini.'
                          : 'Tersedia otomatis saat mendaftar.'}
                      </p>
                    ) : isPremium ? (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Paket Premium Aktif
                        {user?.planExpiresAt ? ` s/d ${formatDateId(user.planExpiresAt)}` : ' (Permanen)'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) {
                            onOpenLogin();
                          } else {
                            setVoucherCode('GRATISPRO');
                            void handleCheckVoucher('GRATISPRO');
                          }
                        }}
                        className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold transition-colors ${
                          pkg.isPopular
                            ? 'bg-foxit-500 hover:bg-foxit-600 text-white'
                            : 'bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-200 text-white dark:text-slate-900'
                        }`}
                      >
                        {user ? 'Aktifkan dengan Voucher Promo' : 'Masuk untuk Aktivasi Paket'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
