import type { PdfDocument } from '../types/pdf';

export const SAMPLE_PAGE_1_HTML = `
  <div class="p-12 h-full flex flex-col justify-between text-slate-800 select-text" style="font-family: 'Plus Jakarta Sans', sans-serif;">
    <div>
      <div class="flex items-start justify-between border-b-2 border-foxit-500 pb-5 mb-8 gap-6">
        <div>
          <p data-editable="true" class="text-[11px] font-bold uppercase tracking-widest text-foxit-600 mb-2">Dokumen Proposal Resmi</p>
          <h1 data-editable="true" class="text-3xl font-extrabold tracking-tight text-slate-900 leading-tight">Proposal Proyek Transformasi Digital 2026</h1>
        </div>
        <div class="text-right text-xs text-slate-500 shrink-0">
          <p data-editable="true" class="font-bold text-slate-800">PT Nusantara Teknologi</p>
          <p data-editable="true">No. Ref: NT-2026/PR-084</p>
          <p data-editable="true">Jakarta, Desember 2026</p>
        </div>
      </div>

      <h2 data-editable="true" class="text-lg font-bold text-slate-900 mb-2">1. Ringkasan Eksekutif</h2>
      <p data-editable="true" class="text-[13.5px] leading-relaxed text-slate-600 mb-6">
        Dokumen ini memaparkan rencana strategis modernisasi infrastruktur dokumen digital perusahaan melalui implementasi sistem manajemen PDF terpadu. Klik <strong>Import PDF</strong> atau seret file PDF Anda ke layar ini untuk mengedit teks dengan deteksi font otomatis yang menjaga tampilan 100% identik dengan dokumen aslinya.
      </p>

      <div class="grid grid-cols-3 gap-4 mb-8">
        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <p data-editable="true" class="text-[11px] font-semibold uppercase text-slate-400">Target Efisiensi</p>
          <p data-editable="true" class="text-2xl font-extrabold text-foxit-600 mt-1 tabular-nums">+68%</p>
          <p data-editable="true" class="text-xs text-slate-500 mt-1">Penghematan waktu proses</p>
        </div>
        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <p data-editable="true" class="text-[11px] font-semibold uppercase text-slate-400">Estimasi Anggaran</p>
          <p data-editable="true" class="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">Rp 420 Jt</p>
          <p data-editable="true" class="text-xs text-slate-500 mt-1">Implementasi 2 Kuartal</p>
        </div>
        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <p data-editable="true" class="text-[11px] font-semibold uppercase text-slate-400">Presisi Font PDF</p>
          <p data-editable="true" class="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">100%</p>
          <p data-editable="true" class="text-xs text-slate-500 mt-1">Deteksi &amp; Kunci Otomatis</p>
        </div>
      </div>

      <h2 data-editable="true" class="text-lg font-bold text-slate-900 mb-2">2. Ruang Lingkup Pekerjaan</h2>
      <ul class="list-disc pl-5 space-y-2 text-[13.5px] text-slate-600 mb-6">
        <li data-editable="true">Digitalisasi arsip fisik menjadi dokumen PDF interaktif dengan lapisan teks dan deteksi jenis huruf asli.</li>
        <li data-editable="true">Pelestarian latar belakang dokumen, pola kartu, dan gradien tanpa kotak penutup putih saat teks diedit.</li>
        <li data-editable="true">Integrasi tanda tangan digital, stempel persetujuan, anotasi bebas, dan ekspor file PDF beresolusi tinggi.</li>
      </ul>
    </div>

    <div class="pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-400">
      <span data-editable="true">PDF Studio Pro — Proposal Transformasi Digital 2026</span>
      <span data-editable="true">Halaman 1</span>
    </div>
  </div>
`;

export const SAMPLE_PAGE_2_HTML = `
  <div class="p-12 h-full flex flex-col justify-between text-slate-800 select-text" style="font-family: 'Plus Jakarta Sans', sans-serif;">
    <div>
      <h2 data-editable="true" class="text-lg font-bold text-slate-900 mb-3 border-b border-slate-200 pb-2">3. Jadwal Implementasi &amp; Rincian Biaya</h2>
      <table class="w-full text-left border-collapse text-xs mb-8">
        <thead>
          <tr class="bg-slate-100 text-slate-700 border-b border-slate-300">
            <th data-editable="true" class="p-3 font-bold">Tahapan</th>
            <th data-editable="true" class="p-3 font-bold">Deliverable Utama</th>
            <th data-editable="true" class="p-3 font-bold">Durasi</th>
            <th data-editable="true" class="p-3 font-bold text-right">Biaya</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-200">
          <tr>
            <td data-editable="true" class="p-3 font-semibold">Fase 1: Audit</td>
            <td data-editable="true" class="p-3 text-slate-600">Pemetaan alur dokumen &amp; keamanan</td>
            <td data-editable="true" class="p-3">3 Minggu</td>
            <td data-editable="true" class="p-3 text-right font-mono tabular-nums">Rp 85.000.000</td>
          </tr>
          <tr>
            <td data-editable="true" class="p-3 font-semibold">Fase 2: Migrasi</td>
            <td data-editable="true" class="p-3 text-slate-600">Konversi arsip &amp; integrasi PDF Studio</td>
            <td data-editable="true" class="p-3">8 Minggu</td>
            <td data-editable="true" class="p-3 text-right font-mono tabular-nums">Rp 235.000.000</td>
          </tr>
          <tr>
            <td data-editable="true" class="p-3 font-semibold">Fase 3: Go-Live</td>
            <td data-editable="true" class="p-3 text-slate-600">Pelatihan pengguna &amp; dukungan penuh</td>
            <td data-editable="true" class="p-3">4 Minggu</td>
            <td data-editable="true" class="p-3 text-right font-mono tabular-nums">Rp 100.000.000</td>
          </tr>
        </tbody>
      </table>

      <div class="p-4 rounded-xl bg-foxit-50 border border-foxit-200 mb-14">
        <p data-editable="true" class="text-xs font-bold text-foxit-700 mb-1">Catatan Persetujuan</p>
        <p data-editable="true" class="text-xs text-slate-600 leading-relaxed">
          Anda dapat menambahkan tanda tangan digital melalui tab <strong>Home &rarr; Tanda Tangan</strong> atau menempelkan stempel <strong>APPROVED</strong> melalui tab <strong>Comment</strong> pada area di bawah ini.
        </p>
      </div>

      <div class="grid grid-cols-2 gap-10 mt-8">
        <div class="border-t border-slate-400 pt-3">
          <p data-editable="true" class="text-xs font-bold text-slate-800">Rendra Pratama</p>
          <p data-editable="true" class="text-[11px] text-slate-500">Direktur Transformasi Digital</p>
        </div>
        <div class="border-t border-slate-400 pt-3">
          <p data-editable="true" class="text-xs font-bold text-slate-800">Nadia Kusuma</p>
          <p data-editable="true" class="text-[11px] text-slate-500">VP Operasional &amp; Kepatuhan</p>
        </div>
      </div>
    </div>

    <div class="pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-400">
      <span data-editable="true">PDF Studio Pro — Proposal Transformasi Digital 2026</span>
      <span data-editable="true">Halaman 2</span>
    </div>
  </div>
`;

export function createBlankPageHtml(pageNum: number): string {
  return `
    <div class="p-12 h-full flex flex-col justify-between text-slate-800 select-text" style="font-family: 'Plus Jakarta Sans', sans-serif;">
      <div>
        <h2 data-editable="true" class="text-2xl font-bold text-slate-900 mb-4">Halaman Baru ${pageNum}</h2>
        <p data-editable="true" class="text-sm text-slate-600 leading-relaxed">
          Klik teks ini untuk mulai mengetik isi dokumen Anda, atau gunakan alat Anotasi, Gambar, Bentuk, dan Tanda Tangan di Ribbon atas.
        </p>
      </div>
      <div class="pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-400">
        <span data-editable="true">PDF Studio Pro</span>
        <span data-editable="true">Halaman ${pageNum}</span>
      </div>
    </div>
  `;
}

export function createDefaultMetadata(title = ''): PdfDocument['metadata'] {
  return {
    title,
    author: '',
    subject: '',
    keywords: '',
    creator: 'PDF Studio Pro',
    stripMetadata: false,
  };
}

export function createDefaultSecurity(): PdfDocument['security'] {
  return {
    enabled: false,
    userPassword: '',
    ownerPassword: '',
    allowPrint: true,
    allowCopy: true,
    allowModify: true,
  };
}

export function createInitialSampleDocument(): PdfDocument {
  return {
    id: 'doc-1',
    name: 'Proposal_Bisnis_2026.pdf',
    watermark: { text: '', size: 72, rotation: -45, opacity: 18, color: '#64748b' },
    headerFooter: { header: '', footer: '', showPageNum: false },
    metadata: createDefaultMetadata('Proposal Proyek Transformasi Digital 2026'),
    security: createDefaultSecurity(),
    detectedFonts: [],
    pages: [
      {
        id: 'p-init-1',
        isImportedPdf: false,
        width: 794,
        height: 1123,
        rotation: 0,
        html: SAMPLE_PAGE_1_HTML,
        bgImage: null,
        textBlocks: [],
        qrCodes: [],
        overlays: [],
        canvasData: null,
      },
      {
        id: 'p-init-2',
        isImportedPdf: false,
        width: 794,
        height: 1123,
        rotation: 0,
        html: SAMPLE_PAGE_2_HTML,
        bgImage: null,
        textBlocks: [],
        qrCodes: [],
        overlays: [],
        canvasData: null,
      },
    ],
  };
}
