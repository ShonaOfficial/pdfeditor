import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  HelpCircle,
  Lock,
  Mail,
  MessageSquare,
  Moon,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { AppUser, InfoPageKey, SiteBranding } from '../types/account';
import { apiClient } from '../utils/apiClient';

interface InfoPagesViewProps {
  activePage: InfoPageKey;
  branding: SiteBranding;
  user: AppUser | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSelectPage: (page: InfoPageKey) => void;
  onBackToEditor: () => void;
  onOpenPremium: () => void;
  onToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface PageNavItem {
  key: InfoPageKey;
  label: string;
  shortLabel: string;
  title: string;
  subtitle: string;
}

export const INFO_PAGE_META: Record<InfoPageKey, PageNavItem> = {
  about: {
    key: 'about',
    label: 'Tentang Kami',
    shortLabel: 'Tentang',
    title: 'Tentang Platform',
    subtitle: 'Mengenal arsitektur editor PDF visual yang cepat, ringkas, dan mengutamakan privasi.',
  },
  faq: {
    key: 'faq',
    label: 'FAQ',
    shortLabel: 'FAQ',
    title: 'Pertanyaan Umum (FAQ)',
    subtitle: 'Jawaban cepat seputar penyuntingan PDF, QR Code, penyimpanan cloud, voucher, dan paket.',
  },
  contact: {
    key: 'contact',
    label: 'Hubungi Kami',
    shortLabel: 'Kontak',
    title: 'Hubungi Kami',
    subtitle: 'Kirim pertanyaan teknis, laporan kendala, permintaan penghapusan data, atau kerja sama.',
  },
  tos: {
    key: 'tos',
    label: 'Syarat & Ketentuan (TOS)',
    shortLabel: 'TOS',
    title: 'Syarat & Ketentuan Layanan',
    subtitle: 'Aturan penggunaan layanan, hak kekayaan intelektual, akun, dan batasan tanggung jawab.',
  },
  privacy: {
    key: 'privacy',
    label: 'Kebijakan Privasi',
    shortLabel: 'Privasi',
    title: 'Kebijakan Privasi',
    subtitle: 'Penjelasan transparan mengenai pemrosesan dokumen lokal, data akun, cookie, dan periklanan.',
  },
  disclaimer: {
    key: 'disclaimer',
    label: 'Disclaimer',
    shortLabel: 'Disclaimer',
    title: 'Disclaimer & Pengungkapan Iklan',
    subtitle: 'Penyangkalan akurasi teknis dokumen serta keterbukaan iklan dan tautan afiliasi.',
  },
};

const NAV_ORDER: InfoPageKey[] = ['about', 'faq', 'contact', 'tos', 'privacy', 'disclaimer'];

interface FaqItem {
  id: string;
  category: 'Editor PDF' | 'Privasi & Cloud' | 'Akun & Paket' | 'Iklan & Voucher';
  q: string;
  a: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'local-processing',
    category: 'Privasi & Cloud',
    q: 'Apakah file PDF saya otomatis diunggah ke server saat diedit?',
    a: 'Tidak. Seluruh proses membuka, membaca, mengedit teks, menggambar, scan QR, dan mengekspor PDF berjalan langsung di browser perangkat Anda. File hanya dikirim ke server apabila Anda secara sadar menekan tombol Simpan Cloud atau Bagikan & QR.',
  },
  {
    id: 'font-lock',
    category: 'Editor PDF',
    q: 'Mengapa saat edit teks PDF font terlihat terkunci atau berubah?',
    a: 'Secara default, fitur Lock Font menjaga tampilan asli dokumen PDF agar ukuran, jenis huruf, dan tata letak tidak bergeser. Jika Anda ingin mengganti jenis huruf secara bebas, nonaktifkan tombol "Lock Font" menjadi "Font Bebas" di toolbar Home atau Edit.',
  },
  {
    id: 'qr-edit',
    category: 'Editor PDF',
    q: 'Bagaimana cara memindai dan mengganti QR Code di dalam PDF?',
    a: 'Buka tab Home atau Edit lalu klik "Scan QR" untuk mendeteksi seluruh QR Code di halaman PDF. Klik salah satu QR Code pada panel kiri untuk mengedit isi datanya atau membuat QR baru lewat tombol "Tambah QR".',
  },
  {
    id: 'camera-scan',
    category: 'Editor PDF',
    q: 'Bisakah memindai dokumen kertas dari kamera HP menjadi PDF?',
    a: 'Ya. Tekan ikon Kamera di bagian kanan atas (header). Anda dapat memotret beberapa halaman sekaligus, meluruskan otomatis 4 sudut & kemiringan teks, menambahkan filter cerah/koreksi warna/hapus noise, lalu menyimpannya sebagai dokumen PDF baru.',
  },
  {
    id: 'free-vs-premium',
    category: 'Akun & Paket',
    q: 'Apa perbedaan akun Free dan akun Premium?',
    a: 'Akun Free sudah mencakup penyuntingan teks inti, pencarian teks, ekspor PDF, dan fitur dasar lainnya dengan dukungan tayangan iklan. Akun Premium membuka seluruh fitur pro tanpa iklan (FreeAds), kuota penyimpanan Cloud lebih besar, batas ukuran file lebih tinggi, serta fitur lanjutan seperti Gabung/Pisah PDF, Sensor/Crop, Watermark, dan Enkripsi Password.',
  },
  {
    id: 'ad-unlock',
    category: 'Iklan & Voucher',
    q: 'Apakah fitur Premium bisa dicoba gratis tanpa berlangganan?',
    a: 'Jika diaktifkan oleh pengelola situs, fitur Premium tertentu memiliki opsi "Buka lewat Iklan" dengan durasi waktu sementara (misalnya 30–60 menit). Timer hitung mundur aktif akan tampil langsung di bagian header selama akses masih berlaku.',
  },
  {
    id: 'voucher-redeem',
    category: 'Iklan & Voucher',
    q: 'Bagaimana cara menukarkan kode voucher atau promo?',
    a: 'Masuk ke akun Anda lalu klik label FREE/PREMIUM di samping nama aplikasi atau buka menu Akun -> Paket Premium & Voucher. Masukkan kode voucher pada kolom penukaran untuk langsung mengaktifkan diskon atau masa aktif Premium gratis.',
  },
  {
    id: 'delete-cloud',
    category: 'Privasi & Cloud',
    q: 'Bagaimana cara menghapus file PDF yang sudah disimpan di Cloud Dashboard?',
    a: 'Buka Dashboard Cloud melalui menu akun di pojok kanan atas. Setiap file yang tersimpan memiliki tombol hapus dan pengaturan privasi (Publik atau Privat) yang dapat diubah kapan saja.',
  },
];

export const InfoPagesView: React.FC<InfoPagesViewProps> = ({
  activePage,
  branding,
  user,
  darkMode,
  onToggleDarkMode,
  onSelectPage,
  onBackToEditor,
  onOpenPremium,
  onToast,
}) => {
  const brandName = branding.siteName?.trim() || 'PurrPDF';
  const [logoFailed, setLogoFailed] = useState(false);

  // FAQ state
  const [faqSearch, setFaqSearch] = useState('');
  const [faqCategory, setFaqCategory] = useState<'Semua' | FaqItem['category']>('Semua');
  const [openFaqId, setOpenFaqId] = useState<string>(FAQ_ITEMS[0].id);

  // Contact form state
  const [contactName, setContactName] = useState(user?.name || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactTopic, setContactTopic] = useState('Dukungan Teknis & Bug');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactSentId, setContactSentId] = useState<string | null>(null);

  useEffect(() => {
    setLogoFailed(false);
  }, [branding.logoUrl]);

  useEffect(() => {
    if (user?.name && !contactName) setContactName(user.name);
    if (user?.email && !contactEmail) setContactEmail(user.email);
  }, [user?.name, user?.email, contactName, contactEmail]);

  const supportEmail = useMemo(() => {
    if (typeof window === 'undefined') return 'support@purrpdf.my.id';
    const host = window.location.hostname.replace(/^www\./, '');
    if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.endsWith('.run.app')) {
      return 'support@purrpdf.my.id';
    }
    return `support@${host}`;
  }, []);

  const filteredFaqs = useMemo(() => {
    const q = faqSearch.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (faqCategory !== 'Semua' && item.category !== faqCategory) return false;
      if (!q) return true;
      return item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    });
  }, [faqSearch, faqCategory]);

  const handleSubmitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactName.trim().length < 2) {
      onToast('Masukkan nama lengkap minimal 2 karakter.', 'warning');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      onToast('Masukkan alamat email yang valid.', 'warning');
      return;
    }
    if (contactMessage.trim().length < 10) {
      onToast('Tuliskan pesan minimal 10 karakter.', 'warning');
      return;
    }
    setContactSending(true);
    try {
      const res = await apiClient.submitContactMessage({
        name: contactName.trim(),
        email: contactEmail.trim(),
        topic: contactTopic,
        message: contactMessage.trim(),
      });
      setContactSentId(res.id || 'SENT');
      setContactMessage('');
      onToast(res.message || 'Pesan berhasil dikirim!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim pesan saat ini.';
      onToast(msg, 'error');
    } finally {
      setContactSending(false);
    }
  };

  const currentMeta = INFO_PAGE_META[activePage];
  const updatedDateLabel = '18 Desember 2026';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/85 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToEditor}
              className="p-2 -ml-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors shrink-0"
              title="Kembali ke Editor"
              aria-label="Kembali ke Editor"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              {branding.logoUrl && !logoFailed ? (
                <img
                  src={branding.logoUrl}
                  alt={brandName}
                  onError={() => setLogoFailed(true)}
                  className="w-7 h-7 rounded-xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-xl bg-foxit-500 text-white flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
              )}
              <span className="font-extrabold text-sm tracking-tight text-slate-900 dark:text-white truncate">
                {brandName}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onBackToEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors"
            >
              <span>Buka Editor</span>
            </button>
          </div>
        </div>

        {/* Sub-Navigation Pills for Info Pages */}
        <div className="border-t border-slate-100 dark:border-slate-900 bg-slate-50/80 dark:bg-slate-900/60">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {NAV_ORDER.map((key) => {
              const item = INFO_PAGE_META[key];
              const isActive = key === activePage;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectPage(key)}
                  className={`px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors shrink-0 ${
                    isActive
                      ? 'bg-foxit-500 text-white font-bold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 font-semibold'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Page Body */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {/* Hero Banner Card */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-7 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-foxit-600 dark:text-foxit-400">
              <BookOpen className="w-3.5 h-3.5" />
              Pusat Informasi &amp; Kebijakan {brandName}
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              Diperbarui: {updatedDateLabel}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {currentMeta.title}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            {currentMeta.subtitle}
          </p>
        </section>

        {/* ABOUT */}
        {activePage === 'about' && (
          <div className="space-y-5">
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-7 space-y-4 leading-relaxed text-sm text-slate-700 dark:text-slate-300">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Mengapa {brandName} Dibuat?
              </h2>
              <p>
                {brandName} hadir untuk mempermudah siapa saja menyunting dokumen PDF tanpa harus menginstal
                perangkat lunak berat atau mengunggah dokumen sensitif ke server pihak ketiga. Seluruh penyuntingan
                inti—mulai dari mengedit teks dengan deteksi font otomatis, menempelkan tanda tangan, memindai QR Code,
                hingga menggabungkan atau memisahkan halaman—dirancang agar berjalan secepat mungkin langsung di browser
                desktop maupun smartphone.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-500" />
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">Privasi Client-Side</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Dokumen PDF diproses secara lokal di perangkat Anda kecuali saat Anda memilih fitur Simpan Cloud atau Bagikan.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <Sparkles className="w-5 h-5 text-foxit-500" />
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">Alat PDF Lengkap</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Edit teks presisi, kompres PDF, scanner kamera multi-halaman, anotasi, redaksi sensor, hingga QR editor.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <Lock className="w-5 h-5 text-amber-500" />
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">Akses Fleksibel</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Gratis untuk kebutuhan harian, dapat dibuka sementara lewat tayangan iklan, atau bebas iklan lewat paket Premium.
                  </p>
                </div>
              </div>
              <div className="pt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onBackToEditor}
                  className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors"
                >
                  Mulai Edit PDF Sekarang
                </button>
                <button
                  type="button"
                  onClick={onOpenPremium}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
                >
                  Lihat Paket Premium &amp; Voucher
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPage('contact')}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
                >
                  Hubungi Tim Kami
                </button>
              </div>
            </section>
          </div>
        )}

        {/* FAQ */}
        {activePage === 'faq' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={faqSearch}
                  onChange={(e) => setFaqSearch(e.target.value)}
                  placeholder="Cari pertanyaan (mis. cloud, font, QR, voucher, iklan)..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm focus:outline-none focus:border-foxit-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['Semua', 'Editor PDF', 'Privasi & Cloud', 'Akun & Paket', 'Iklan & Voucher'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFaqCategory(cat)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                      faqCategory === cat
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {filteredFaqs.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
                  <HelpCircle className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Pertanyaan tidak ditemukan
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Coba kata kunci lain atau kirim pertanyaan langsung lewat halaman Hubungi Kami.
                  </p>
                </div>
              ) : (
                filteredFaqs.map((item) => {
                  const isOpen = openFaqId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-foxit-600 dark:text-foxit-400">
                            {item.category}
                          </span>
                          <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                            {item.q}
                          </p>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                            isOpen ? 'rotate-180 text-foxit-500' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-5 pb-4 pt-1 border-t border-slate-100 dark:border-slate-800/80 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* CONTACT */}
        {activePage === 'contact' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
            <form
              onSubmit={handleSubmitContact}
              className="lg:col-span-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-foxit-500" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Kirim Pesan Langsung</h2>
              </div>

              {contactSentId && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Pesan berhasil terkirim!</p>
                    <p className="mt-0.5 opacity-90">
                      Referensi tiket: <span className="font-mono font-semibold">{contactSentId.slice(0, 8).toUpperCase()}</span>. Kami akan merespons ke email Anda secepatnya.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Nama Anda"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm focus:outline-none focus:border-foxit-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Email Balasan
                  </label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm focus:outline-none focus:border-foxit-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Topik Pertanyaan
                </label>
                <select
                  value={contactTopic}
                  onChange={(e) => setContactTopic(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm focus:outline-none focus:border-foxit-500"
                >
                  <option value="Dukungan Teknis & Bug">Dukungan Teknis &amp; Laporan Bug</option>
                  <option value="Paket Premium & Voucher">Paket Premium &amp; Voucher</option>
                  <option value="Penghapusan Akun / Privasi">Penghapusan Akun / Data Privasi</option>
                  <option value="Kerja Sama & Iklan">Kerja Sama &amp; Pemasangan Iklan</option>
                  <option value="Saran Fitur">Saran Pengembangan Fitur</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Pesan / Detail Kendala
                </label>
                <textarea
                  required
                  rows={5}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Jelaskan pertanyaan atau kendala yang Anda alami (minimal 10 karakter)..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm focus:outline-none focus:border-foxit-500 resize-y"
                />
              </div>

              <button
                type="submit"
                disabled={contactSending}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>{contactSending ? 'Mengirim Pesan...' : 'Kirim Pesan'}</span>
              </button>
            </form>

            <aside className="lg:col-span-2 space-y-4">
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Informasi Kontak Resmi</h3>
                <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-start gap-2.5">
                    <Mail className="w-4 h-4 text-foxit-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-100">Email Dukungan</p>
                      <a
                        href={`mailto:${supportEmail}`}
                        className="text-foxit-600 dark:text-foxit-400 hover:underline break-all"
                      >
                        {supportEmail}
                      </a>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-100">Waktu Respons</p>
                      <p>Senin – Jumat (09.00 – 17.00 WIB). Pesan diproses maksimal 1×24 jam kerja.</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Scale className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-100">Laporan DMCA &amp; Privasi</p>
                      <p>
                        Untuk permintaan penghapusan file publik yang dibagikan atau penghapusan akun Cloud, cantumkan tautan share terkait dalam pesan Anda.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                <p className="font-bold text-slate-800 dark:text-slate-100">Butuh jawaban instan?</p>
                <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                  Sebagian besar pertanyaan seputar edit font, QR Code, dan voucher sudah terjawab di halaman FAQ.
                </p>
                <button
                  type="button"
                  onClick={() => onSelectPage('faq')}
                  className="text-foxit-600 dark:text-foxit-400 font-semibold hover:underline"
                >
                  Buka Halaman FAQ →
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* TERMS OF SERVICE */}
        {activePage === 'tos' && (
          <article className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-8 space-y-6 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Penerimaan Ketentuan</h2>
              <p>
                Dengan mengakses atau menggunakan layanan {brandName}, Anda menyetujui untuk terikat oleh Syarat &amp;
                Ketentuan Layanan ini serta Kebijakan Privasi kami. Jika Anda tidak menyetujui bagian mana pun dari
                ketentuan ini, harap hentikan penggunaan layanan.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Penggunaan Layanan Editor PDF</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  {brandName} menyediakan alat penyuntingan dokumen PDF berbasis web untuk keperluan produktivitas
                  pribadi, pendidikan, maupun bisnis yang sah menurut hukum.
                </li>
                <li>
                  Anda bertanggung jawab penuh atas keabsahan, isi, serta hak cipta dokumen yang Anda buka, sunting,
                  simpan, atau bagikan menggunakan platform ini.
                </li>
                <li>
                  Dilarang keras menggunakan layanan untuk memalsukan dokumen resmi negara, ijazah, faktur pajak,
                  atau menyebarkan konten ilegal, malware, maupun pelanggaran hak pihak ketiga.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Akun Pengguna &amp; Penyimpanan Cloud</h2>
              <p>
                Anda bertanggung jawab menjaga kerahasiaan kredensial akun Anda. Penyimpanan Cloud disediakan sesuai
                kuota paket masing-masing (Free atau Premium). Kami berhak menonaktifkan tautan berbagi publik atau
                menghapus berkas yang melanggar ketentuan layanan atau dilaporkan melanggar hukum.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">4. Paket Premium, Voucher &amp; Akses Iklan</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Status Premium dapat diperoleh melalui paket berlangganan atau penukaran kode voucher resmi yang
                  berlaku selama durasi yang tertera pada akun Anda.
                </li>
                <li>
                  Fitur buka akses sementara lewat iklan bersifat opsional dengan durasi batas waktu tertentu dan dapat
                  berubah sewaktu-waktu sesuai kebijakan pengelola layanan.
                </li>
                <li>
                  Upaya manipulasi sistem kuota, penyalahgunaan voucher, atau pemblokiran skrip sistem secara tidak
                  wajar dapat mengakibatkan pembatasan akses akun.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">5. Batasan Tanggung Jawab</h2>
              <p>
                Layanan disediakan sebagaimana adanya (&ldquo;as is&rdquo;). Meskipun kami berupaya menjaga presisi
                ekspor PDF, font, serta ketersediaan sistem, {brandName} tidak bertanggung jawab atas kehilangan data
                lokal atau kerugian tidak langsung akibat gangguan browser, perangkat, atau koneksi internet pengguna.
                Selalu simpan cadangan dokumen penting Anda.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">6. Perubahan Ketentuan</h2>
              <p>
                Kami dapat memperbarui Syarat &amp; Ketentuan ini sewaktu-waktu. Tanggal pembaruan terbaru tercantum di
                bagian atas halaman ini. Pertanyaan mengenai TOS dapat dikirimkan melalui halaman{' '}
                <button
                  type="button"
                  onClick={() => onSelectPage('contact')}
                  className="text-foxit-600 dark:text-foxit-400 font-semibold hover:underline"
                >
                  Hubungi Kami
                </button>
                .
              </p>
            </section>
          </article>
        )}

        {/* PRIVACY POLICY */}
        {activePage === 'privacy' && (
          <article className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-8 space-y-6 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Pemrosesan Dokumen Lokal vs Cloud</h2>
              <p>
                Saat Anda mengimpor atau menyunting PDF di editor utama {brandName}, berkas tersebut diproses di memori
                browser Anda sendiri. Kami tidak membaca atau menyimpan berkas lokal tersebut di server kami, kecuali
                Anda secara eksplisit memilih fitur <strong>Simpan Cloud</strong> atau <strong>Bagikan &amp; QR</strong>.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Data yang Kami Kumpulkan</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Informasi Akun:</strong> Nama, alamat email, foto profil (jika masuk lewat Google OAuth), dan
                  status paket akun Anda.
                </li>
                <li>
                  <strong>Berkas Cloud:</strong> Dokumen PDF beserta judul dan pengaturan visibilitas (Publik/Privat)
                  yang Anda simpan secara sadar ke Dashboard Cloud.
                </li>
                <li>
                  <strong>Pesan Kontak:</strong> Nama, email, dan isi pesan saat Anda menghubungi kami melalui formulir
                  kontak.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Cookie, LocalStorage &amp; Preferensi</h2>
              <p>
                Kami menggunakan cookie sesi yang aman untuk menjaga status login Anda, serta penyimpanan lokal browser
                (LocalStorage) untuk menyimpan preferensi tampilan (seperti Mode Gelap/Terang, daftar tanda tangan lokal,
                serta sisa waktu fitur yang dibuka lewat iklan).
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                4. Layanan Iklan &amp; Analitik Pihak Ketiga (Google AdSense / Ad Manager)
              </h2>
              <p>
                Untuk mendukung operasional layanan gratis, {brandName} dapat menayangkan iklan melalui mitra seperti
                Google AdSense, Google Ad Manager, atau jaringan afiliasi terverifikasi bagi pengguna paket Free:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Vendor pihak ketiga termasuk Google menggunakan cookie untuk menayangkan iklan berdasarkan kunjungan
                  pengguna sebelumnya ke situs ini maupun situs lain di internet.
                </li>
                <li>
                  Pengguna dapat menonaktifkan iklan yang dipersonalisasi dengan mengunjungi halaman{' '}
                  <a
                    href="https://adssettings.google.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-foxit-600 dark:text-foxit-400 underline"
                  >
                    Setelan Iklan Google
                  </a>
                  .
                </li>
                <li>
                  Pengguna paket <strong>Premium</strong> memperoleh pengalaman bebas iklan sesuai kebijakan FreeAds yang
                  berlaku.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">5. Hak Anda atas Data</h2>
              <p>
                Anda berhak mengakses, memperbarui, atau menghapus berkas Cloud langsung melalui Dashboard Cloud, serta
                meminta penghapusan akun beserta data terkait melalui halaman{' '}
                <button
                  type="button"
                  onClick={() => onSelectPage('contact')}
                  className="text-foxit-600 dark:text-foxit-400 font-semibold hover:underline"
                >
                  Hubungi Kami
                </button>{' '}
                atau email ke <span className="font-semibold">{supportEmail}</span>.
              </p>
            </section>
          </article>
        )}

        {/* DISCLAIMER */}
        {activePage === 'disclaimer' && (
          <article className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-8 space-y-6 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Penyangkalan Teknis PDF</h2>
              <p>
                {brandName} berupaya mempertahankan kesesuaian huruf, tata letak, dan grafis dokumen PDF seakurat
                mungkin. Namun karena variasi standar encoding font di dalam berbagai file PDF sumber, hasil pratinjau
                atau ekspor pada dokumen tertentu dapat memiliki perbedaan tipis. Harap selalu tinjau kembali dokumen hasil
                ekspor sebelum dicetak atau dikirimkan secara resmi.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Keamanan Tanda Tangan &amp; QR Code</h2>
              <p>
                Fitur Tanda Tangan dan Generator/Editor QR Code ditujukan untuk membantu kebutuhan penyuntingan visual.
                Keabsahan hukum suatu tanda tangan digital elektronik atau validitas kode QR pada sistem eksternal
                sepenuhnya bergantung pada otoritas penerbit dokumen maupun ketentuan perundang-undangan setempat.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Pengungkapan Iklan &amp; Tautan Afiliasi</h2>
              <p>
                Beberapa area pada antarmuka pengguna Free dapat menampilkan unit iklan (termasuk Google AdSense / Google
                Ad Manager) serta kartu promosi atau tautan afiliasi (misalnya tautan afiliasi Shopee atau mitra sponsor
                resmi). Jika Anda mengklik tautan produk afiliasi dan melakukan transaksi pada platform mitra terkait,
                pengelola {brandName} berpotensi menerima komisi tanpa biaya tambahan bagi Anda.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">4. Tautan Eksternal</h2>
              <p>
                Tautan menuju situs pihak ketiga berada di luar kendali {brandName}. Kami tidak bertanggung jawab atas
                isi, kebijakan privasi, maupun keamanan transaksi di situs eksternal tersebut.
              </p>
            </section>
          </article>
        )}
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-5 px-4 sm:px-6 mt-auto">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <p>
            &copy; {new Date().getFullYear()} {brandName}. Semua hak dilindungi.
          </p>
          <nav aria-label="Tautan informasi dan legal" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
            {NAV_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => onSelectPage(key)}
                className={`hover:text-foxit-600 dark:hover:text-foxit-400 transition-colors ${
                  activePage === key ? 'font-bold text-foxit-600 dark:text-foxit-400' : ''
                }`}
              >
                {INFO_PAGE_META[key].shortLabel}
              </button>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
};
