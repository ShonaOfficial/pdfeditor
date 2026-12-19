export type UserRole = 'user' | 'admin';
export type PlanTier = 'free' | 'premium';
export type VoucherType = 'discount_percent' | 'discount_fixed' | 'free_premium';

export interface AppUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string;
  role: UserRole;
  plan: PlanTier;
  planExpiresAt: string | null;
  googleLinked: boolean;
  hasPassword?: boolean;
  createdAt: string;
  fileCount?: number;
}

export interface FeatureFlag {
  featureKey: string;
  label: string;
  description: string;
  category: string;
  tier: PlanTier;
  enabled: boolean;
  unlockableViaAd?: boolean;
  adUnlockMinutes?: number;
  sortOrder: number;
  updatedAt?: string;
}

export interface PlanSettings {
  monthlyPriceIdr: number;
  yearlyPriceIdr: number;
  freeMaxFiles: number;
  premiumMaxFiles: number;
  freeMaxFileMb: number;
  premiumMaxFileMb: number;
}

export interface PlanPackage {
  id: string;
  name: string;
  tagline: string;
  tier: PlanTier;
  durationDays: number;
  durationLabel: string;
  priceIdr: number;
  normalPriceIdr: number;
  badgeText: string;
  isPopular: boolean;
  active: boolean;
  sortOrder: number;
  featureKeys: string[];
  benefits: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PackageSavingsInfo {
  referencePriceIdr: number;
  savingsIdr: number;
  savingsPercent: number;
  pricePerMonthIdr: number;
  pricePerDayIdr: number;
  isBasePackage?: boolean;
  usingAutoBaseRef?: boolean;
  basePackageName?: string;
}

export interface BaseReferencePackageInfo {
  pkgId: string | null;
  name: string;
  durationDays: number;
  durationLabel: string;
  priceIdr: number;
  pricePerDayIdr: number;
  pricePerMonthIdr: number;
}

export interface CloudPdfFile {
  id: string;
  userId: string;
  ownerName?: string;
  ownerEmail?: string;
  title: string;
  fileName: string;
  pageCount: number;
  sizeBytes: number;
  thumbnailDataUrl: string;
  shareToken: string;
  isPublic: boolean;
  allowDownload: boolean;
  shareViews: number;
  hasEditableSession?: boolean;
  createdAt: string;
  updatedAt: string;
  pdfDataBase64?: string;
  sessionJson?: string;
}

export interface CloudSessionItem {
  id: string;
  userId: string;
  title: string;
  tabCount: number;
  totalPages: number;
  sizeBytes: number;
  thumbnailDataUrl: string;
  createdAt: string;
  updatedAt: string;
  sessionJson?: string;
}

export interface SharedPdfFile {
  id: string;
  title: string;
  fileName: string;
  ownerName: string;
  pageCount: number;
  sizeBytes: number;
  allowDownload: boolean;
  shareViews: number;
  createdAt: string;
  updatedAt: string;
  pdfDataBase64: string;
}

export interface VoucherItem {
  id: string;
  code: string;
  description: string;
  voucherType: VoucherType;
  discountValue: number;
  durationDays: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface VoucherRedemption {
  id: string;
  voucherId: string;
  voucherCode: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
  appliedBenefit: string;
  redeemedAt: string;
}

export interface VoucherPreview {
  voucher: VoucherItem;
  originalPriceIdr: number;
  discountAmountIdr: number;
  finalPriceIdr: number;
  benefitLabel: string;
}

export interface AdminOverviewStats {
  totalUsers: number;
  premiumUsers: number;
  freeUsers: number;
  totalFiles: number;
  sharedFiles: number;
  totalShareViews: number;
  totalVouchers: number;
  activeVouchers: number;
  totalRedemptions: number;
}

export interface AdminDatabaseInfo {
  driver: string;
  cloudflareConfigured: boolean;
  cloudflareConnected: boolean;
  cloudflareError: string | null;
  cloudflareDashboardUrl: string;
  cloudflareDocsUrl: string;
  googleConsoleUrl: string;
  googleOAuthConfigured: boolean;
  callbackUrl: string;
  schemaSql: string;
  wranglerToml: string;
  tables: Array<{ name: string; count: number }>;
}

export interface SiteBranding {
  siteName: string;
  siteTagline: string;
  logoUrl: string;
  faviconUrl: string;
}

export type RobotsDirective =
  | 'index, follow'
  | 'noindex, follow'
  | 'index, nofollow'
  | 'noindex, nofollow';

export type TwitterCardType = 'summary_large_image' | 'summary';

export type CustomAdMode = 'auto' | 'image' | 'html';
export type AffiliateAdPlacement = 'both' | 'banner' | 'video_modal';
export type AdNetworkStrategy = 'split_slots' | 'alternate_per_visit' | 'shopee_first' | 'adsense_first';
export type GamBannerSizePreset = 'responsive' | '728x90' | '320x50' | '300x250';

export interface AffiliateAdItem {
  id: string;
  title: string;
  description?: string;
  priceText: string;
  originalPriceText: string;
  badgeText: string;
  ctaText: string;
  imageUrl: string;
  affiliateUrl: string;
  placement: AffiliateAdPlacement;
  active: boolean;
}

export interface SiteSeoAdsSettings {
  // Basic SEO & Indexing
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  canonicalUrl: string;
  robotsDirective: RobotsDirective;
  enableJsonLd: boolean;
  enableSitemap: boolean;
  customRobotsTxt: string;

  // Search Engine Verification (Google, Bing/DuckDuckGo, Brave, Yandex, Baidu, Naver, Pinterest, IndexNow)
  googleSiteVerification: string;
  bingSiteVerification: string;
  braveSiteVerification: string;
  yandexVerification: string;
  baiduVerification: string;
  naverVerification: string;
  pinterestVerification: string;
  indexNowKey: string;

  // Google AdSense & ads.txt
  adsensePublisherId: string;
  adsenseAutoAds: boolean;
  adsTxtCustomLines: string;

  // Google Ad Manager (GPT)
  gamEnabled: boolean;
  gamNetworkCode: string;
  gamBannerAdUnitPath: string;
  gamModalAdUnitPath: string;
  gamBannerSizePreset: GamBannerSizePreset;

  // FreeAds Premium & Rewarded Video Ad Download Gate
  premiumAdFreeEnabled: boolean;
  showFreeBannerAd: boolean;
  adsenseBannerSlotId: string;
  rewardedVideoDownloadEnabled: boolean;
  rewardedVideoDurationSeconds: number;
  rewardedVideoUrl: string;
  rewardedVideoClickUrl: string;
  rewardedVideoTitle: string;
  rewardedVideoSponsorName: string;

  // Custom Fallback Ads (Banner & Video HTML / Image / Clickable URL when AdSense does not appear)
  customBannerMode: CustomAdMode;
  customBannerImageUrl: string;
  customBannerClickUrl: string;
  customBannerText: string;
  customBannerCtaText: string;
  customBannerHtml: string;
  rewardedVideoPosterUrl: string;
  rewardedVideoCustomHtml: string;

  // Shopee Affiliate / Product Ads Catalog & AdSense Co-Display Strategy
  adNetworkStrategy: AdNetworkStrategy;
  rotateCustomBannerOnReload: boolean;
  affiliateAdsEnabled: boolean;
  affiliatePriorityOverAdsense: boolean;
  affiliateRotateSeconds: number;
  affiliateItems: AffiliateAdItem[];

  // Facebook / Meta & Social OpenGraph / Twitter
  facebookDomainVerification: string;
  facebookAppId: string;
  metaPixelId: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  ogLocale: string;
  twitterCard: TwitterCardType;
  twitterHandle: string;

  // Analytics & Other Tracking Pixels
  googleAnalyticsId: string;
  googleTagManagerId: string;
  tiktokPixelId: string;
  clarityProjectId: string;
}

export interface BootstrapResponse {
  user: AppUser | null;
  features: FeatureFlag[];
  featureUnlocks?: Record<string, number>;
  planSettings: PlanSettings;
  planPackages?: PlanPackage[];
  branding?: SiteBranding;
  seoAds?: SiteSeoAdsSettings;
  googleOAuthConfigured: boolean;
  emailDeliveryConfigured?: boolean;
  serverVerifyEmailConfigured?: boolean;
  hasAdmin: boolean;
  adminPasscodeConfigured: boolean;
  callbackUrl: string;
}

export type InfoPageKey = 'tos' | 'privacy' | 'faq' | 'contact' | 'about' | 'disclaimer';

export type AppViewRoute =
  | { view: 'editor' }
  | { view: 'dashboard' }
  | { view: 'admin' }
  | { view: 'share'; token: string }
  | { view: 'info'; page: InfoPageKey };
