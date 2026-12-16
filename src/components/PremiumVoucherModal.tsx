import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Crown,
  Loader2,
  Lock,
  Ticket,
  X,
} from 'lucide-react';
import type { AppUser, FeatureFlag, PlanSettings, VoucherPreview } from '../types/account';
import { apiClient, ApiError, formatDateId, formatIdr } from '../utils/apiClient';

interface PremiumVoucherModalProps {
  open: boolean;
  user: AppUser | null;
  features: FeatureFlag[];
  planSettings: PlanSettings;
  blockedFeatureKey?: string | null;
  onClose: () => void;
  onOpenLogin: () => void;
  onUserUpdated: (user: AppUser, message: string) => void;
}

export const PremiumVoucherModal: React.FC<PremiumVoucherModalProps> = ({
  open,
  user,
  features,
  planSettings,
  blockedFeatureKey,
  onClose,
  onOpenLogin,
  onUserUpdated,
}) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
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
  const freeFeatures = features.filter((f) => f.enabled && f.tier === 'free');
  const premiumFeatures = features.filter((f) => f.enabled && f.tier === 'premium');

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

  const yearlySavings = Math.max(0, planSettings.monthlyPriceIdr * 12 - planSettings.yearlyPriceIdr);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="premium-modal-title"
    >
      <div className="w-full max-w-4xl my-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2 id="premium-modal-title" className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-500" />
              <span>Paket Free &amp; Premium · Kode Voucher</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {user
                ? `Akun Anda: ${user.email} · Paket ${isPremium ? 'Premium' : 'Free'}${
                    user.planExpiresAt ? ` · Berlaku s/d ${formatDateId(user.planExpiresAt)}` : ''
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

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Blocked feature notice */}
          {blockedFeature && !isPremium && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Fitur "{blockedFeature.label}" termasuk dalam paket Premium.
                  </p>
                  <p className="text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                    {blockedFeature.description}. Aktifkan Premium menggunakan kode voucher di bawah ini.
                  </p>
                </div>
              </div>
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

          {/* Billing Cycle Toggle */}
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Perbandingan Paket</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pengaturan tier fitur dan kuota dikelola langsung dari Panel Admin.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  billingCycle === 'monthly'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Bulanan
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  billingCycle === 'yearly'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Tahunan{yearlySavings > 0 ? ` · Hemat ${formatIdr(yearlySavings)}` : ''}
              </button>
            </div>
          </div>

          {/* Two Plan Columns */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Free Plan */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Untuk Kebutuhan Harian</p>
                  <div className="flex items-baseline justify-between mt-1">
                    <h4 className="text-lg font-bold text-slate-900 dark:text-white">Paket Free</h4>
                    <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                      Rp 0
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    Kuota Cloud hingga {planSettings.freeMaxFiles} file · Maks. {planSettings.freeMaxFileMb} MB/file
                  </p>
                </div>

                <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Termasuk {freeFeatures.length} fitur gratis:
                  </p>
                  <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                    {freeFeatures.map((f) => (
                      <li key={f.featureKey} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{f.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                {user ? (isPremium ? 'Anda sedang menggunakan paket lebih tinggi.' : 'Paket aktif Anda saat ini.') : 'Tersedia otomatis saat mendaftar.'}
              </div>
            </div>

            {/* Premium Plan */}
            <div className="p-5 rounded-xl border-2 border-foxit-500/70 bg-white dark:bg-slate-900 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold text-foxit-600 dark:text-foxit-400">Untuk Profesional &amp; Tim</p>
                  <div className="flex items-baseline justify-between mt-1 gap-2">
                    <h4 className="text-lg font-bold text-slate-900 dark:text-white">Paket Premium</h4>
                    <div className="text-right">
                      <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatIdr(billingCycle === 'monthly' ? planSettings.monthlyPriceIdr : planSettings.yearlyPriceIdr)}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        /{billingCycle === 'monthly' ? 'bulan' : 'tahun'}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    Kuota Cloud hingga {planSettings.premiumMaxFiles} file · Maks. {planSettings.premiumMaxFileMb} MB/file
                  </p>
                </div>

                <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Semua fitur Free + {premiumFeatures.length} fitur Pro:
                  </p>
                  <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-200">
                    {premiumFeatures.map((f) => (
                      <li key={f.featureKey} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-foxit-500 shrink-0 mt-0.5" />
                        <span>{f.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                {isPremium ? (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Paket Premium Aktif{user?.planExpiresAt ? ` s/d ${formatDateId(user.planExpiresAt)}` : ''}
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
                    className="w-full py-2.5 px-4 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors"
                  >
                    {user ? 'Coba Voucher GRATISPRO (30 Hari)' : 'Masuk untuk Aktivasi Premium'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
