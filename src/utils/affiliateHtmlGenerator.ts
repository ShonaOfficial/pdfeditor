import type { AffiliateAdItem } from '../types/account';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttps(url: string): string {
  const trimmed = (url || '').trim();
  return trimmed.startsWith('https://') ? trimmed : 'https://shopee.co.id';
}

function safeImg(url: string): string {
  const trimmed = (url || '').trim();
  if (
    trimmed.startsWith('https://') ||
    (trimmed.startsWith('/assets/') && !trimmed.includes('..') && !trimmed.startsWith('//')) ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

export interface ParsedShopeeShareInfo {
  title: string;
  description: string;
  priceText: string;
  originalPriceText: string;
  affiliateUrl: string;
  badgeText: string;
  ctaText: string;
  detectedFields: Array<'title' | 'description' | 'price' | 'url'>;
}

function parseIdrNumeric(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

function formatIdrCompact(raw: string): string {
  const cleaned = raw.trim().replace(/^rp\.?\s*/i, '');
  if (!cleaned) return '';
  return `Rp${cleaned}`;
}

/**
 * Smart 1-Click Parser for Shopee Affiliate share captions, e.g.:
 * "Cek TEKIRO SOLDER 60 WATT / SOLDERING / TOOLS / PERKAKAS dengan harga Rp85.555. Dapatkan di Shopee sekarang! https://s.shopee.co.id/4VfCu4lnOt"
 */
export function parseShopeeShareText(rawText: string): ParsedShopeeShareInfo {
  const text = (rawText || '').replace(/\r/g, '\n').trim();
  const detectedFields: Array<'title' | 'description' | 'price' | 'url'> = [];

  // 1. Extract HTTPS URL (prefer Shopee domains if multiple URLs exist)
  const urlMatches = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
  let affiliateUrl = '';
  for (const candidate of urlMatches) {
    const cleanUrl = candidate.replace(/[.,!?;:)]+$/, '');
    const normalized = cleanUrl.startsWith('http://') ? `https://${cleanUrl.slice(7)}` : cleanUrl;
    if (/shopee|shp\.ee/i.test(normalized)) {
      affiliateUrl = normalized;
      break;
    }
    if (!affiliateUrl) affiliateUrl = normalized;
  }
  if (affiliateUrl) detectedFields.push('url');

  // Remove URLs from working text
  let withoutUrl = text;
  for (const u of urlMatches) {
    withoutUrl = withoutUrl.replace(u, ' ');
  }
  withoutUrl = withoutUrl.replace(/[ \t]+/g, ' ').trim();

  // 2. Extract prices (Rp85.555, Rp 120.000, IDR 99.000, etc.)
  const priceRegex = /(?:Rp\.?|IDR)\s*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|(?:Rp\.?|IDR)\s*\d{4,9}/gi;
  const rawPriceMatches = withoutUrl.match(priceRegex) || [];
  const uniquePrices: Array<{ formatted: string; numeric: number }> = [];
  for (const pm of rawPriceMatches) {
    const numeric = parseIdrNumeric(pm);
    if (numeric <= 0) continue;
    if (!uniquePrices.some((p) => p.numeric === numeric)) {
      uniquePrices.push({ formatted: formatIdrCompact(pm.replace(/^idr\s*/i, 'Rp')), numeric });
    }
  }
  uniquePrices.sort((a, b) => a.numeric - b.numeric);
  const priceText = uniquePrices[0]?.formatted || '';
  const originalPriceText = uniquePrices.length >= 2 ? uniquePrices[uniquePrices.length - 1].formatted : '';
  if (priceText) detectedFields.push('price');

  // 3. Extract Title & Descriptive Subtitle
  let title = '';
  let description = '';

  // Pattern A: Standard Shopee Indonesia share text:
  // "Cek <JUDUL> dengan harga RpXX.XXX. <DESKRIPSI / CTA>"
  const shopeePattern = withoutUrl.match(
    /^(?:cek|beli|lihat|temukan|promo|dapatkan)\s+(.+?)\s+(?:dengan\s+harga|seharga|harga|cuma|hanya|mulai(?:\s+dari)?)\s+(?:Rp\.?|IDR)\s*[\d.,]+[.!?-]*(.*)$/is,
  );

  if (shopeePattern) {
    title = (shopeePattern[1] || '').trim();
    const trailing = (shopeePattern[2] || '').trim();
    if (trailing) {
      description = trailing.replace(/^[-–—•:|.,!\s]+/, '').trim();
    }
  } else {
    // Pattern B: General caption / multi-line share text
    const cleanedLines = withoutUrl
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (cleanedLines.length >= 2) {
      title = cleanedLines[0]
        .replace(/^(?:cek|beli|lihat|promo|rekomendasi|🔥|⚡|✨|🛒)+\s*/i, '')
        .replace(priceRegex, '')
        .replace(/\b(?:dengan\s+harga|seharga|harga)\s*$/i, '')
        .trim();
      description = cleanedLines
        .slice(1)
        .join(' • ')
        .trim();
    } else if (cleanedLines.length === 1) {
      const single = cleanedLines[0];
      const sentenceSplit = single.split(/(?<=[.!?])\s+/);
      const firstSentence = (sentenceSplit[0] || single)
        .replace(/^(?:cek|beli|lihat|promo|rekomendasi)\s+/i, '')
        .replace(/\s*(?:dengan\s+harga|seharga|harga|cuma|hanya)\s+(?:Rp\.?|IDR)\s*[\d.,]+.*$/i, '')
        .replace(priceRegex, '')
        .replace(/[.!?]+$/, '')
        .trim();
      title = firstSentence;
      const restSentences = sentenceSplit.slice(1).join(' ').trim();
      if (restSentences) description = restSentences;
    }
  }

  // Clean trailing punctuation on title
  title = title.replace(/^[-–—•:|.,\s]+|[-–—•:|.,\s]+$/g, '').slice(0, 140);

  // If title has slash-separated keywords like "TEKIRO SOLDER 60 WATT / SOLDERING / TOOLS / PERKAKAS",
  // build a richer, helpful description when none or only a generic CTA was provided.
  if (title) {
    detectedFields.push('title');
  }

  if (!description && title) {
    description = priceText
      ? `Promo spesial harga ${priceText}. Dapatkan langsung di Shopee sekarang!`
      : 'Produk pilihan berkualitas. Cek stok & promo terbarunya di Shopee sekarang!';
  } else if (description && priceText && !/rp\.?\s*\d/i.test(description)) {
    // Enrich short Shopee default phrase like "Dapatkan di Shopee sekarang!" with price highlight
    if (description.length < 48) {
      description = `Harga spesial ${priceText} • ${description}`;
    }
  }

  description = description.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (description) detectedFields.push('description');

  // 4. Smart Badge detection
  let badgeText = 'Promo Shopee';
  if (/flash\s*sale/i.test(text)) badgeText = 'Flash Sale';
  else if (/diskon|hemat|potongan|%\s*off/i.test(text) || originalPriceText) badgeText = 'Diskon Shopee';
  else if (/mall|official|ori(?:ginal)?/i.test(text)) badgeText = 'Shopee Ori';
  else if (/tekiro|tools|perkakas|elektronik|gadget/i.test(text)) badgeText = 'Shopee Pilihan';

  return {
    title,
    description,
    priceText,
    originalPriceText,
    affiliateUrl,
    badgeText,
    ctaText: 'Beli di Shopee',
    detectedFields,
  };
}

/**
 * 1-Click Generator: Produces an animated, eye-catching horizontal Shopee Affiliate HTML Banner
 * (with Product Image, Badge, Title, Descriptive Subtitle, Price, Link & Glossy Animated CTA).
 */
export function buildAffiliateBannerHtml(item: Partial<AffiliateAdItem>): string {
  const title = escapeHtml((item.title || 'Promo Produk Pilihan Shopee').trim());
  const desc = escapeHtml(
    (item.description || 'Dapatkan promo spesial & pengiriman cepat langsung di Shopee sekarang!').trim(),
  );
  const price = escapeHtml((item.priceText || '').trim());
  const origPrice = escapeHtml((item.originalPriceText || '').trim());
  const badge = escapeHtml((item.badgeText || 'Promo Shopee').trim());
  const cta = escapeHtml((item.ctaText || 'Beli di Shopee').trim());
  const href = escapeHtml(safeHttps(item.affiliateUrl || ''));
  const img = safeImg(item.imageUrl || '');

  const imgHtml = img
    ? `<div class="sp-thumb"><img src="${escapeHtml(img)}" alt="${title}" /></div>`
    : `<div class="sp-thumb sp-thumb-fallback">S</div>`;

  const priceHtml = price
    ? `<span class="sp-price">${price}</span>${origPrice ? `<span class="sp-orig">${origPrice}</span>` : ''}`
    : '';

  return `<style>
  @keyframes spEnter { 0% { opacity:0; transform:translateY(8px) scale(0.985); } 100% { opacity:1; transform:translateY(0) scale(1); } }
  @keyframes spShine { 0%, 62% { transform:translateX(-140%) skewX(-24deg); } 100% { transform:translateX(260%) skewX(-24deg); } }
  @keyframes spPulse { 0%, 100% { box-shadow:0 2px 8px rgba(238,77,45,0.28); transform:scale(1); } 50% { box-shadow:0 3px 14px rgba(238,77,45,0.52); transform:scale(1.03); } }
  @keyframes spBadge { 0%, 100% { opacity:1; } 50% { opacity:0.78; } }
  .sp-card { display:flex; align-items:center; gap:8px; width:100%; height:100%; box-sizing:border-box; padding:4px 8px; background:linear-gradient(95deg,#fff7ed 0%,#ffffff 55%,#fff1eb 100%); text-decoration:none; color:#0f172a; font-family:system-ui,-apple-system,sans-serif; animation:spEnter .45s cubic-bezier(.22,1,.36,1) both; }
  .sp-thumb { width:40px; height:40px; border-radius:8px; background:#fff; border:1px solid #fed7aa; padding:2px; flex-shrink:0; display:flex; align-items:center; justify-content:center; box-shadow:0 2px 6px rgba(238,77,45,0.12); overflow:hidden; }
  .sp-thumb img { width:100%; height:100%; object-fit:contain; border-radius:5px; }
  .sp-thumb-fallback { background:#ee4d2d; color:#fff; font-weight:900; font-size:16px; border-color:#ee4d2d; }
  .sp-body { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
  .sp-top { display:flex; align-items:center; gap:4px; min-width:0; }
  .sp-badge { background:#ee4d2d; color:#fff; font-size:8px; line-height:1.1; font-weight:800; padding:1px 4px; border-radius:3px; text-transform:uppercase; letter-spacing:0.2px; flex-shrink:0; animation:spBadge 2.2s ease-in-out infinite; }
  .sp-title { font-size:11.5px; font-weight:800; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .sp-meta { display:flex; align-items:center; gap:5px; min-width:0; }
  .sp-price { color:#ee4d2d; font-weight:900; font-size:11px; flex-shrink:0; }
  .sp-orig { color:#94a3b8; font-size:9.5px; text-decoration:line-through; flex-shrink:0; }
  .sp-desc { font-size:10px; color:#475569; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .sp-cta { position:relative; overflow:hidden; background:linear-gradient(135deg,#f97316,#ee4d2d); color:#fff; font-size:10px; font-weight:800; padding:6px 9px; border-radius:8px; white-space:nowrap; flex-shrink:0; animation:spPulse 2.8s ease-in-out infinite; }
  .sp-cta::after { content:''; position:absolute; top:0; left:0; width:45%; height:100%; background:linear-gradient(90deg,transparent,rgba(255,255,255,0.48),transparent); animation:spShine 3.2s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) { .sp-card, .sp-badge, .sp-cta, .sp-cta::after { animation:none !important; } }
</style>
<a href="${href}" target="_blank" rel="noopener noreferrer sponsored" class="sp-card">
  ${imgHtml}
  <div class="sp-body">
    <div class="sp-top">
      <span class="sp-badge">${badge}</span>
      <span class="sp-title">${title}</span>
    </div>
    <div class="sp-meta">
      ${priceHtml}
      <span class="sp-desc">${desc}</span>
    </div>
  </div>
  <span class="sp-cta">${cta} &rarr;</span>
</a>`;
}

/**
 * 1-Click Generator: Produces an animated, responsive 16:9 Shopee Affiliate Product Showcase HTML Card
 * for the Rewarded Download Modal (with Image, Badge, Title, Description, Price & Glossy CTA).
 */
export function buildAffiliateVideoCardHtml(item: Partial<AffiliateAdItem>): string {
  const title = escapeHtml((item.title || 'Promo Produk Pilihan Shopee').trim());
  const desc = escapeHtml(
    (item.description || 'Dapatkan promo menarik & penawaran spesial langsung di Shopee sekarang!').trim(),
  );
  const price = escapeHtml((item.priceText || '').trim());
  const origPrice = escapeHtml((item.originalPriceText || '').trim());
  const badge = escapeHtml((item.badgeText || 'Promo Shopee').trim());
  const cta = escapeHtml((item.ctaText || 'Cek Promo di Shopee').trim());
  const href = escapeHtml(safeHttps(item.affiliateUrl || ''));
  const img = safeImg(item.imageUrl || '');

  const imgBox = img
    ? `<div class="spv-imgbox"><img src="${escapeHtml(img)}" alt="${title}" /></div>`
    : '';

  const priceBlock = price
    ? `<div class="spv-prices">
        <span class="spv-price">${price}</span>
        ${origPrice ? `<span class="spv-orig">${origPrice}</span>` : ''}
      </div>`
    : '';

  return `<style>
  @keyframes spvIn { 0% { opacity:0; transform:scale(0.96) translateY(10px); } 100% { opacity:1; transform:scale(1) translateY(0); } }
  @keyframes spvFloat { 0%, 100% { transform:translateY(0); } 50% { transform:translateY(-5px); } }
  @keyframes spvShine { 0%, 60% { transform:translateX(-150%) skewX(-24deg); } 100% { transform:translateX(280%) skewX(-24deg); } }
  @keyframes spvGlow { 0%, 100% { box-shadow:0 6px 18px rgba(0,0,0,0.22); } 50% { box-shadow:0 8px 24px rgba(254,240,138,0.45); } }
  .spv-wrap { display:flex; align-items:center; justify-content:center; gap:16px; width:100%; height:100%; box-sizing:border-box; padding:42px 18px 18px; background:linear-gradient(135deg,#b91c1c 0%,#ee4d2d 48%,#f97316 100%); text-decoration:none; color:#ffffff; font-family:system-ui,-apple-system,sans-serif; animation:spvIn .5s cubic-bezier(.22,1,.36,1) both; }
  .spv-imgbox { width:40%; max-width:196px; aspect-ratio:1/1; background:#ffffff; border-radius:16px; padding:8px; box-sizing:border-box; display:flex; align-items:center; justify-content:center; box-shadow:0 12px 28px rgba(0,0,0,0.26); flex-shrink:0; animation:spvFloat 3.4s ease-in-out infinite; }
  .spv-imgbox img { width:100%; height:100%; object-fit:contain; border-radius:8px; }
  .spv-info { flex:1; min-width:0; display:flex; flex-direction:column; align-items:flex-start; gap:5px; }
  .spv-badge { background:rgba(255,255,255,0.22); border:1px solid rgba(255,255,255,0.34); color:#fff; font-size:10px; font-weight:800; padding:3px 8px; border-radius:6px; text-transform:uppercase; letter-spacing:0.4px; }
  .spv-title { font-size:15px; font-weight:900; line-height:1.25; color:#ffffff; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  .spv-desc { font-size:11.5px; line-height:1.35; color:#ffedd5; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  .spv-prices { display:flex; align-items:baseline; gap:8px; margin-top:2px; flex-wrap:wrap; }
  .spv-price { font-size:20px; font-weight:900; color:#fef08a; text-shadow:0 2px 8px rgba(0,0,0,0.22); }
  .spv-orig { font-size:12px; color:#fed7aa; text-decoration:line-through; }
  .spv-cta { position:relative; overflow:hidden; margin-top:5px; background:#ffffff; color:#ee4d2d; font-size:12px; font-weight:900; padding:8px 16px; border-radius:10px; display:inline-flex; align-items:center; gap:6px; animation:spvGlow 2.6s ease-in-out infinite; }
  .spv-cta::after { content:''; position:absolute; top:0; left:0; width:45%; height:100%; background:linear-gradient(90deg,transparent,rgba(238,77,45,0.22),transparent); animation:spvShine 3s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) { .spv-wrap, .spv-imgbox, .spv-cta, .spv-cta::after { animation:none !important; } }
</style>
<a href="${href}" target="_blank" rel="noopener noreferrer sponsored" class="spv-wrap">
  ${imgBox}
  <div class="spv-info">
    <span class="spv-badge">${badge}</span>
    <div class="spv-title">${title}</div>
    <div class="spv-desc">${desc}</div>
    ${priceBlock}
    <span class="spv-cta">${cta} &rarr;</span>
  </div>
</a>`;
}
