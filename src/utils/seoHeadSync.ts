import type { SiteBranding, SiteSeoAdsSettings } from '../types/account';
import { DEFAULT_SITE_BRANDING, DEFAULT_SITE_SEO_ADS } from './apiClient';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  const selector = `meta[${attr}="${CSS.escape(key)}"]`;
  const existing = document.head.querySelector<HTMLMetaElement>(selector);
  const trimmed = content.trim();
  if (!trimmed) {
    if (existing) existing.remove();
    return;
  }
  if (existing) {
    existing.content = trimmed;
    return;
  }
  const meta = document.createElement('meta');
  meta.setAttribute(attr, key);
  meta.content = trimmed;
  document.head.appendChild(meta);
}

function upsertCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const trimmed = href.trim();
  if (!trimmed) {
    if (link) link.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = trimmed;
}

function ensureExternalScript(id: string, src: string, crossOrigin?: string): void {
  // Skip if already present (either server-injected or previously mounted)
  if (document.getElementById(id)) return;
  const existingBySrc = Array.from(document.head.querySelectorAll('script')).some((s) => s.src === src);
  if (existingBySrc) return;

  const script = document.createElement('script');
  script.id = id;
  script.async = true;
  script.src = src;
  if (crossOrigin) script.crossOrigin = crossOrigin;
  document.head.appendChild(script);
}

export function syncHeadWithBrandingAndSeo(
  branding: SiteBranding,
  seoAds: SiteSeoAdsSettings,
  suppressAds = false,
): void {
  if (typeof document === 'undefined') return;

  const brandName = branding.siteName?.trim() || DEFAULT_SITE_BRANDING.siteName;
  const tagline = branding.siteTagline?.trim() || '';
  const defaultTitle = tagline ? `${brandName} — ${tagline}` : brandName;
  const pageTitle = seoAds.metaTitle?.trim() || defaultTitle;
  const description = seoAds.metaDescription?.trim() || DEFAULT_SITE_SEO_ADS.metaDescription;
  const ogTitle = seoAds.ogTitle?.trim() || pageTitle;
  const ogDescription = seoAds.ogDescription?.trim() || description;

  document.title = pageTitle;

  // Sync Favicon
  const favUrl = branding.faviconUrl?.trim() || DEFAULT_SITE_BRANDING.faviconUrl;
  if (favUrl) {
    let iconLink = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      document.head.appendChild(iconLink);
    }
    iconLink.href = favUrl;

    let appleLink = document.head.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (!appleLink) {
      appleLink = document.createElement('link');
      appleLink.rel = 'apple-touch-icon';
      document.head.appendChild(appleLink);
    }
    appleLink.href = favUrl;
  }

  // Canonical & OpenGraph URL
  const origin = seoAds.canonicalUrl?.trim()
    ? seoAds.canonicalUrl.trim().replace(/\/+$/, '')
    : window.location.origin;
  const canonicalHref = `${origin}${window.location.pathname || '/'}`;
  const rawOgImg = seoAds.ogImageUrl?.trim() || branding.logoUrl?.trim() || DEFAULT_SITE_BRANDING.logoUrl;
  const ogImageHref = rawOgImg.startsWith('/') ? `${origin}${rawOgImg}` : rawOgImg;

  upsertCanonical(canonicalHref);

  // Core SEO
  upsertMeta('name', 'robots', seoAds.robotsDirective || 'index, follow');
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'keywords', seoAds.metaKeywords || '');

  // Search engine & domain verifications
  upsertMeta('name', 'google-site-verification', seoAds.googleSiteVerification || '');
  upsertMeta('name', 'msvalidate.01', seoAds.bingSiteVerification || '');
  upsertMeta('name', 'brave-site-verification', seoAds.braveSiteVerification || '');
  upsertMeta('name', 'yandex-verification', seoAds.yandexVerification || '');
  upsertMeta('name', 'baidu-site-verification', seoAds.baiduVerification || '');
  upsertMeta('name', 'naver-site-verification', seoAds.naverVerification || '');
  upsertMeta('name', 'p:domain_verify', seoAds.pinterestVerification || '');
  upsertMeta('name', 'facebook-domain-verification', seoAds.facebookDomainVerification || '');

  // Google AdSense account meta
  upsertMeta('name', 'google-adsense-account', seoAds.adsensePublisherId || '');

  // OpenGraph (Facebook / Meta / WhatsApp / LinkedIn / Discord)
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', brandName);
  upsertMeta('property', 'og:locale', seoAds.ogLocale || 'id_ID');
  upsertMeta('property', 'og:url', canonicalHref);
  upsertMeta('property', 'og:title', ogTitle);
  upsertMeta('property', 'og:description', ogDescription);
  upsertMeta('property', 'og:image', ogImageHref && !ogImageHref.startsWith('data:') ? ogImageHref : '');
  upsertMeta('property', 'fb:app_id', seoAds.facebookAppId || '');

  // Twitter / X Cards
  upsertMeta('name', 'twitter:card', seoAds.twitterCard || 'summary_large_image');
  upsertMeta('name', 'twitter:title', ogTitle);
  upsertMeta('name', 'twitter:description', ogDescription);
  upsertMeta('name', 'twitter:image', ogImageHref && !ogImageHref.startsWith('data:') ? ogImageHref : '');
  upsertMeta('name', 'twitter:site', seoAds.twitterHandle || '');

  // Schema.org JSON-LD (safe textContent assignment)
  const existingJsonLd = document.getElementById('purrpdf-jsonld');
  if (seoAds.enableJsonLd) {
    const jsonLdData = {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: brandName,
      url: origin,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'All',
      description,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'IDR',
      },
    };
    const scriptEl =
      existingJsonLd instanceof HTMLScriptElement
        ? existingJsonLd
        : (() => {
            const s = document.createElement('script');
            s.type = 'application/ld+json';
            s.id = 'purrpdf-jsonld';
            document.head.appendChild(s);
            return s;
          })();
    scriptEl.textContent = JSON.stringify(jsonLdData);
  } else if (existingJsonLd) {
    existingJsonLd.remove();
  }

  // Google AdSense Auto Ads script (strictly validated ca-pub-... ID; suppressed for Premium FreeAds users)
  const existingClientAdScripts = document.head.querySelectorAll('script[id^="purrpdf-adsense-"]');
  const existingGptScript = document.getElementById('purrpdf-gpt-js');
  if (suppressAds) {
    existingClientAdScripts.forEach((el) => el.remove());
    if (existingGptScript) existingGptScript.remove();
  } else {
    if (
      (seoAds.adsenseAutoAds || Boolean(seoAds.adsenseBannerSlotId)) &&
      /^ca-pub-\d{10,20}$/.test(seoAds.adsensePublisherId)
    ) {
      ensureExternalScript(
        `purrpdf-adsense-${seoAds.adsensePublisherId}`,
        `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(seoAds.adsensePublisherId)}`,
        'anonymous',
      );
    }

    if (seoAds.gamEnabled && (seoAds.gamBannerAdUnitPath || seoAds.gamModalAdUnitPath)) {
      ensureExternalScript(
        'purrpdf-gpt-js',
        'https://securepubads.g.doubleclick.net/tag/js/gpt.js',
        'anonymous',
      );
    }
  }

  // Google Analytics 4 (strictly validated G-... / AW-... ID)
  if (/^(G-[A-Z0-9]{6,20}|AW-\d{6,20})$/.test(seoAds.googleAnalyticsId)) {
    const gaId = seoAds.googleAnalyticsId;
    ensureExternalScript(
      `purrpdf-ga4-${gaId}`,
      `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`,
    );
    const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; __purrGaInit?: Set<string> };
    w.__purrGaInit = w.__purrGaInit || new Set<string>();
    if (!w.__purrGaInit.has(gaId)) {
      w.__purrGaInit.add(gaId);
      w.dataLayer = w.dataLayer || [];
      if (typeof w.gtag !== 'function') {
        w.gtag = function gtag(...args: unknown[]) {
          w.dataLayer?.push(args);
        };
      }
      w.gtag('js', new Date());
      w.gtag('config', gaId);
    }
  }

  // Google Tag Manager (strictly validated GTM-... ID)
  if (/^GTM-[A-Z0-9]{4,16}$/.test(seoAds.googleTagManagerId)) {
    const gtmId = seoAds.googleTagManagerId;
    const w = window as unknown as { dataLayer?: unknown[]; __purrGtmInit?: Set<string> };
    w.__purrGtmInit = w.__purrGtmInit || new Set<string>();
    if (!w.__purrGtmInit.has(gtmId)) {
      w.__purrGtmInit.add(gtmId);
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
      ensureExternalScript(
        `purrpdf-gtm-${gtmId}`,
        `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`,
      );
    }
  }

  // Meta Pixel / Facebook Pixel (strictly validated numeric ID)
  if (/^\d{8,20}$/.test(seoAds.metaPixelId)) {
    const pxId = seoAds.metaPixelId;
    interface MetaFbqFn {
      (...args: unknown[]): void;
      callMethod?: (...args: unknown[]) => void;
      queue?: unknown[];
      push?: (...args: unknown[]) => void;
      loaded?: boolean;
      version?: string;
    }
    const w = window as unknown as {
      fbq?: MetaFbqFn;
      _fbq?: MetaFbqFn;
      __purrMetaPxInit?: Set<string>;
    };
    w.__purrMetaPxInit = w.__purrMetaPxInit || new Set<string>();
    if (!w.__purrMetaPxInit.has(pxId)) {
      w.__purrMetaPxInit.add(pxId);
      if (typeof w.fbq !== 'function') {
        const fbqFn: MetaFbqFn = function (...args: unknown[]) {
          if (fbqFn.callMethod) fbqFn.callMethod(...args);
          else fbqFn.queue?.push(args);
        };
        fbqFn.push = fbqFn;
        fbqFn.loaded = true;
        fbqFn.version = '2.0';
        fbqFn.queue = [];
        w.fbq = fbqFn;
        if (!w._fbq) w._fbq = fbqFn;
      }
      ensureExternalScript('purrpdf-meta-pixel-sdk', 'https://connect.facebook.net/en_US/fbevents.js');
      w.fbq('init', pxId);
      w.fbq('track', 'PageView');
    }
  }

  // Microsoft Clarity (strictly validated alphanumeric ID)
  if (/^[a-zA-Z0-9]{6,20}$/.test(seoAds.clarityProjectId)) {
    const clId = seoAds.clarityProjectId;
    interface ClarityFn {
      (...args: unknown[]): void;
      q?: unknown[];
    }
    const w = window as unknown as {
      clarity?: ClarityFn;
      __purrClarityInit?: Set<string>;
    };
    w.__purrClarityInit = w.__purrClarityInit || new Set<string>();
    if (!w.__purrClarityInit.has(clId)) {
      w.__purrClarityInit.add(clId);
      if (typeof w.clarity !== 'function') {
        const clFn: ClarityFn = function (...args: unknown[]) {
          clFn.q = clFn.q || [];
          clFn.q.push(args);
        };
        w.clarity = clFn;
      }
      ensureExternalScript(`purrpdf-clarity-${clId}`, `https://www.clarity.ms/tag/${encodeURIComponent(clId)}`);
    }
  }
}
