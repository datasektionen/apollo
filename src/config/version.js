/**
 * Apollo Application Version and Build Information
 */

export const APP_VERSION = '0.4.1';
export const APP_BUILD_NUMBER = 5;
export const APP_LEGACY_NATIVE_BUILD = 4;
export const APP_RELEASE_DATE = '2026-12-17';

/**
 * Returns the installed Android APK's native versionCode when running inside
 * the Capacitor Android shell, or null for non-native web/PWA clients.
 *
 * v0.4.1+ APKs (versionCode >= 5) append `ApolloAndroid/<versionCode>` to the
 * WebView User-Agent before initial page load. Older installed APKs (v0.4.0 /
 * versionCode <= 4) did not include this token, so when `isNativePlatform()` is
 * true without the token we return `APP_LEGACY_NATIVE_BUILD` (4).
 */
export function getInstalledNativeBuild() {
  if (typeof window === 'undefined') return null;
  const isNative = Boolean(
    window.Capacitor &&
    typeof window.Capacitor.isNativePlatform === 'function' &&
    window.Capacitor.isNativePlatform()
  );
  if (!isNative) return null;

  try {
    const ua = String(window.navigator?.userAgent || '');
    const match = ua.match(/\bApolloAndroid\/(\d+)\b/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  } catch {}

  return APP_LEGACY_NATIVE_BUILD;
}
