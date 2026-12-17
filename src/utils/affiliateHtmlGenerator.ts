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

/**
 * 1-Click Generator: Produces a compact, clickable horizontal Shopee Affiliate HTML Banner
 * (with product image, badge, title, price, link & CTA button) ready for SandboxedAdFrame.
 */
export function buildAffiliateBannerHtml(item: Partial<AffiliateAdItem>): string {
  const title = escapeHtml((item.title || 'Promo Produk Pilihan Shopee').trim());
  const price = escapeHtml((item.priceText || '').trim());
  const origPrice = escapeHtml((item.originalPriceText || '').trim());
  const badge = escapeHtml((item.badgeText || 'Shopee').trim());
  const cta = escapeHtml((item.ctaText || 'Beli di Shopee').trim());
  const href = escapeHtml(safeHttps(item.affiliateUrl || ''));
  const img = safeImg(item.imageUrl || '');

  const imgHtml = img
    ? `<img src="${escapeHtml(img)}" alt="${title}" style="width:42px;height:42px;object-fit:contain;border-radius:8px;background:#fff;border:1px solid #fed7aa;padding:2px;flex-shrink:0;" />`
    : `<div style="width:42px;height:42px;border-radius:8px;background:#ee4d2d;color:#fff;font-weight:800;font-size:16px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">S</div>`;

  const priceHtml = price
    ? `<span style="color:#ee4d2d;font-weight:800;font-size:12px;">${price}</span>${
        origPrice
          ? `<span style="color:#94a3b8;font-size:10px;text-decoration:line-through;margin-left:5px;">${origPrice}</span>`
          : ''
      }`
    : '';

  return `<a href="${href}" target="_blank" rel="noopener noreferrer sponsored" style="display:flex;align-items:center;gap:10px;width:100%;height:100%;box-sizing:border-box;padding:4px 10px;background:linear-gradient(90deg,#fff7ed,#ffffff);text-decoration:none;color:#0f172a;font-family:system-ui,-apple-system,sans-serif;">
  ${imgHtml}
  <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;">
    <div style="display:flex;align-items:center;gap:6px;min-width:0;">
      <span style="background:#ee4d2d;color:#fff;font-size:9px;font-weight:800;padding:2px 6px;border-radius:4px;text-transform:uppercase;flex-shrink:0;">${badge}</span>
      <span style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#0f172a;">${title}</span>
    </div>
    ${priceHtml ? `<div style="display:flex;align-items:baseline;">${priceHtml}</div>` : ''}
  </div>
  <span style="background:#ee4d2d;color:#fff;font-size:11px;font-weight:800;padding:7px 12px;border-radius:8px;white-space:nowrap;flex-shrink:0;box-shadow:0 2px 6px rgba(238,77,45,0.28);">${cta} &rarr;</span>
</a>`;
}

/**
 * 1-Click Generator: Produces a responsive 16:9 Shopee Affiliate Product Showcase HTML Card
 * for the Rewarded Download Modal (clean split layout without black sidebars).
 */
export function buildAffiliateVideoCardHtml(item: Partial<AffiliateAdItem>): string {
  const title = escapeHtml((item.title || 'Promo Produk Pilihan Shopee').trim());
  const price = escapeHtml((item.priceText || '').trim());
  const origPrice = escapeHtml((item.originalPriceText || '').trim());
  const badge = escapeHtml((item.badgeText || 'Shopee Affiliate').trim());
  const cta = escapeHtml((item.ctaText || 'Cek Promo di Shopee').trim());
  const href = escapeHtml(safeHttps(item.affiliateUrl || ''));
  const img = safeImg(item.imageUrl || '');

  const imgBox = img
    ? `<div style="width:42%;max-width:210px;aspect-ratio:1/1;background:#ffffff;border-radius:14px;padding:8px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 24px rgba(0,0,0,0.22);flex-shrink:0;">
        <img src="${escapeHtml(img)}" alt="${title}" style="width:100%;height:100%;object-fit:contain;border-radius:8px;" />
      </div>`
    : '';

  const priceBlock = price
    ? `<div style="display:flex;align-items:baseline;gap:8px;margin-top:4px;flex-wrap:wrap;">
        <span style="font-size:20px;font-weight:900;color:#fef08a;">${price}</span>
        ${origPrice ? `<span style="font-size:12px;color:#fed7aa;text-decoration:line-through;">${origPrice}</span>` : ''}
      </div>`
    : '';

  return `<a href="${href}" target="_blank" rel="noopener noreferrer sponsored" style="display:flex;align-items:center;justify-content:center;gap:16px;width:100%;height:100%;box-sizing:border-box;padding:42px 18px 18px;background:linear-gradient(135deg,#c2410c 0%,#ee4d2d 52%,#ea580c 100%);text-decoration:none;color:#ffffff;font-family:system-ui,-apple-system,sans-serif;">
  ${imgBox}
  <div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:6px;">
    <span style="background:rgba(255,255,255,0.2);border:1px solid rgba(255,255,255,0.3);color:#fff;font-size:10px;font-weight:800;padding:3px 8px;border-radius:6px;text-transform:uppercase;letter-spacing:0.4px;">${badge}</span>
    <div style="font-size:15px;font-weight:800;line-height:1.3;color:#ffffff;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${title}</div>
    ${priceBlock}
    <span style="margin-top:6px;background:#ffffff;color:#ee4d2d;font-size:12px;font-weight:800;padding:8px 16px;border-radius:10px;box-shadow:0 4px 12px rgba(0,0,0,0.18);display:inline-flex;align-items:center;gap:6px;">${cta} &rarr;</span>
  </div>
</a>`;
}
