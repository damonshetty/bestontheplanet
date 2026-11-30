export const GA_MEASUREMENT_ENV = 'NEXT_PUBLIC_GA_MEASUREMENT_ID'

/** Public measurement ID for bestontheplanet.org. Not a secret. */
export const PUBLIC_GA_MEASUREMENT_ID = 'G-FSCGZ4JW3H'

export const CONSENT_STORAGE_KEY = 'botp-analytics-consent'

export const WAIT_FOR_UPDATE_MS = 500

export const GA_ID_PATTERN = /^G-[A-Z0-9]+$/

export type ConsentChoice = 'granted' | 'denied'

export type ConsentSignals = {
  analytics_storage: 'granted' | 'denied'
  ad_storage: 'denied'
  ad_user_data: 'denied'
  ad_personalization: 'denied'
}

export type Env = Record<string, string | undefined>

/**
 * Advertising signals stay denied. This site does not run ads.
 * analytics_storage is granted only after an explicit Accept.
 */
export const CONSENT_DENIED: ConsentSignals = {
  analytics_storage: 'denied',
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
}

export function consentDefault(): ConsentSignals & { wait_for_update: number } {
  return { ...CONSENT_DENIED, wait_for_update: WAIT_FOR_UPDATE_MS }
}

export function consentUpdate(choice: ConsentChoice): ConsentSignals {
  return {
    ...CONSENT_DENIED,
    analytics_storage: choice === 'granted' ? 'granted' : 'denied',
  }
}

/**
 * Read the measurement ID at request time. The key is assembled so the Next
 * compiler does not inline a build-time value: the Docker preview and the
 * static export set this when the server renders, the same way SITE_NOINDEX
 * is read. Unset or invalid values keep the tag off (local dev and tests).
 */
export function measurementId(env: Env = process.env): string | null {
  const key = 'NEXT_PUBLIC_' + 'GA_MEASUREMENT_ID'
  const value = env[key]?.trim() ?? ''
  if (!GA_ID_PATTERN.test(value)) return null
  return value
}

export function gtagScriptUrl(id: string): string {
  if (!GA_ID_PATTERN.test(id)) throw new Error('Invalid GA measurement ID')
  return `https://www.googletagmanager.com/gtag/js?id=${id}`
}

/** Cookie suffix is the measurement ID without the leading "G-". */
export function gaCookieNames(id: string): { name: string; lifetime: string; purpose: string }[] {
  if (!GA_ID_PATTERN.test(id)) throw new Error('Invalid GA measurement ID')
  return [
    {
      name: '_ga',
      lifetime: '2 years',
      purpose: 'Distinguishes browsers for Google Analytics.',
    },
    {
      name: `_ga_${id.slice(2)}`,
      lifetime: '2 years',
      purpose: 'Stores session state for this site\'s Google Analytics property.',
    },
  ]
}

export function trackingFooterLine(analyticsEnabled: boolean): string {
  if (!analyticsEnabled) return 'No tracking, no advertising, no third-party fonts.'
  return 'No advertising and no third-party fonts. Analytics stays off until you accept.'
}

export function aboutAnalyticsSentence(analyticsEnabled: boolean): string {
  if (!analyticsEnabled) return 'There is no advertising and no analytics.'
  return 'There is no advertising. Analytics runs only after you accept.'
}

export type BotpAnalytics = {
  measurementId: string
  storageKey: string
  getChoice: () => ConsentChoice | null
  apply: (choice: ConsentChoice) => void
}

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    botpAnalytics?: BotpAnalytics
  }
}

/**
 * Parser-blocking snippet for the document head. Consent default is denied
 * and runs before any gtag config. gtag.js is inserted only after Accept
 * (or a stored Accept applied on the next load). Reject never loads the tag.
 */
export function analyticsBootstrap(id: string): string {
  if (!GA_ID_PATTERN.test(id)) throw new Error('Invalid GA measurement ID')
  const url = gtagScriptUrl(id)
  return `(function () {
  var id = ${JSON.stringify(id)};
  var storageKey = ${JSON.stringify(CONSENT_STORAGE_KEY)};
  var root = window.document.documentElement;
  window['ga-disable-' + id] = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', ${JSON.stringify(consentDefault())});
  window.gtag('set', 'ads_data_redaction', true);
  window.gtag('set', 'url_passthrough', false);
  function readChoice() {
    try {
      var value = window.localStorage.getItem(storageKey);
      return value === 'granted' || value === 'denied' ? value : null;
    } catch (e) {
      return null;
    }
  }
  function clearGaCookies() {
    var current = '';
    try { current = window.document.cookie || ''; } catch (e) { return; }
    var parts = current ? current.split(';') : [];
    var host = '';
    try { host = window.location.hostname || ''; } catch (e) { host = ''; }
    var domain = host.indexOf('.') !== -1 && !/^[\\d.]+$/.test(host) && host.indexOf(':') === -1;
    for (var i = 0; i < parts.length; i++) {
      var name = parts[i].split('=')[0].replace(/^\\s+|\\s+$/g, '');
      if (name !== '_ga' && name !== '_gid' && name !== '_gat' && name.indexOf('_ga_') !== 0 && name.indexOf('_gat_') !== 0) continue;
      var base = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; path=/; SameSite=Lax';
      window.document.cookie = base;
      window.document.cookie = base + '; Secure';
      if (domain) {
        window.document.cookie = base + '; domain=' + host;
        window.document.cookie = base + '; domain=.' + host;
        window.document.cookie = base + '; domain=.' + host + '; Secure';
      }
    }
  }
  var tagLoaded = false;
  function loadTag() {
    var params = {};
    try {
      if (/(?:^|[?&])ga_debug=1(?:&|$)/.test(window.location.search || '')) params.debug_mode = true;
    } catch (e) {}
    if (!tagLoaded) {
      tagLoaded = true;
      var script = window.document.createElement('script');
      script.async = true;
      script.src = ${JSON.stringify(url)};
      window.document.head.appendChild(script);
      window.gtag('js', new Date());
    }
    window.gtag('config', id, params);
  }
  function apply(choice) {
    if (choice !== 'granted' && choice !== 'denied') return;
    try { window.localStorage.setItem(storageKey, choice); } catch (e) {}
    var granted = choice === 'granted';
    window['ga-disable-' + id] = !granted;
    window.gtag('consent', 'update', {
      analytics_storage: granted ? 'granted' : 'denied',
      ad_storage: ${JSON.stringify(CONSENT_DENIED.ad_storage)},
      ad_user_data: ${JSON.stringify(CONSENT_DENIED.ad_user_data)},
      ad_personalization: ${JSON.stringify(CONSENT_DENIED.ad_personalization)}
    });
    if (granted) loadTag();
    else clearGaCookies();
    try { root.setAttribute('data-analytics-consent', choice); } catch (e) {}
  }
  window.botpAnalytics = {
    measurementId: id,
    storageKey: storageKey,
    getChoice: readChoice,
    apply: apply
  };
  var stored = readChoice();
  if (stored) {
    try { root.setAttribute('data-analytics-consent', stored); } catch (e) {}
    apply(stored);
  }
})();`
}
