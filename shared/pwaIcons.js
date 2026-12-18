export const APPLE_UNMASKED_UA_RE = /(com\.apple\.WebKit|CFNetwork|macOS|Macintosh|iPhone|iPad|iPod)/i;
export const WINDOWS_DESKTOP_UA_RE = /(Windows[\s_]NT|Win64|WOW64)/i;

/**
 * Resolves platform-specific PWA icon rewrites for Vite dev/preview servers,
 * mirroring the Nginx User-Agent maps in docker/web-entrypoint.sh:
 * - Apple WebKit (macOS / iOS) gets the uncropped 75% obsidian plate for maskable icons.
 * - Windows desktop PWAs (Chrome / Edge) get the transparent gold lyre for purpose:"any"
 *   icons so Windows 11 shortcuts render cleanly without a harsh 90° black square.
 */
export function resolvePlatformPwaIconPath(pathname, userAgent = '') {
  if (pathname === '/apple-touch-icon-precomposed.png') {
    return { target: '/apple-touch-icon.png', varyByUserAgent: false };
  }
  if (pathname === '/icon-maskable-512.png' || pathname === '/icon-maskable-192.png') {
    const isApple = APPLE_UNMASKED_UA_RE.test(userAgent);
    return {
      target: isApple
        ? (pathname === '/icon-maskable-512.png' ? '/icon-512.png' : '/icon-192.png')
        : pathname,
      varyByUserAgent: true,
    };
  }
  if (pathname === '/icon-512.png' || pathname === '/icon-192.png') {
    const isWindows = WINDOWS_DESKTOP_UA_RE.test(userAgent);
    return {
      target: isWindows
        ? (pathname === '/icon-512.png' ? '/icon-windows-512.png' : '/icon-windows-192.png')
        : pathname,
      varyByUserAgent: true,
    };
  }
  return null;
}
