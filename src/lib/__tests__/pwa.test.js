import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isPwaInstallable,
  isStandalone,
  promptPwaInstall,
  registerServiceWorker,
  subscribePwaInstall,
} from '../pwa';
import { resolvePlatformPwaIconPath } from '../../../shared/pwaIcons';

describe('PWA Lifecycle & Installability', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('detects standalone mode correctly across matchMedia and navigator', () => {
    // Default in jsdom
    expect(isStandalone()).toBe(false);

    // Mock matchMedia for standalone
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn((query) => ({
      matches: query.includes('display-mode: standalone'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    expect(isStandalone()).toBe(true);
    window.matchMedia = originalMatchMedia;
  });

  it('handles beforeinstallprompt event and notifies subscribers', async () => {
    let capturedState = null;
    const unsub = subscribePwaInstall((state) => {
      capturedState = state;
    });

    expect(capturedState).toBeDefined();
    expect(isPwaInstallable()).toBe(false);

    const mockPromptEvent = new Event('beforeinstallprompt');
    mockPromptEvent.prompt = vi.fn().mockResolvedValue(undefined);
    mockPromptEvent.userChoice = Promise.resolve({ outcome: 'accepted' });

    window.dispatchEvent(mockPromptEvent);

    expect(isPwaInstallable()).toBe(true);
    expect(capturedState.isInstallable).toBe(true);

    // Prompt install
    const result = await promptPwaInstall();
    expect(mockPromptEvent.prompt).toHaveBeenCalled();
    expect(result.outcome).toBe('accepted');
    expect(isPwaInstallable()).toBe(false);

    unsub();
  });

  it('registers service worker when supported', async () => {
    const mockRegistration = {
      addEventListener: vi.fn(),
      installing: null,
    };

    const registerMock = vi.fn().mockResolvedValue(mockRegistration);
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: registerMock,
        controller: null,
      },
      writable: true,
      configurable: true,
    });

    const reg = await registerServiceWorker();
    expect(registerMock).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    expect(reg).toBe(mockRegistration);
  });

  it('serves transparent PWA icons exclusively to Windows desktop clients while leaving macOS, iOS, Android, and Linux untouched', () => {
    const windowsChrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const windowsEdge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
    const macSafari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
    const macChrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const iphoneSafari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const androidChrome = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

    // Windows desktop gets transparent lyre for purpose:"any" icons
    expect(resolvePlatformPwaIconPath('/icon-512.png', windowsChrome)).toEqual({
      target: '/icon-windows-512.png',
      varyByUserAgent: true,
    });
    expect(resolvePlatformPwaIconPath('/icon-192.png', windowsEdge)).toEqual({
      target: '/icon-windows-192.png',
      varyByUserAgent: true,
    });

    // macOS, iOS, and Android keep the obsidian plate for purpose:"any"
    expect(resolvePlatformPwaIconPath('/icon-512.png', macSafari)).toEqual({
      target: '/icon-512.png',
      varyByUserAgent: true,
    });
    expect(resolvePlatformPwaIconPath('/icon-512.png', macChrome)).toEqual({
      target: '/icon-512.png',
      varyByUserAgent: true,
    });
    expect(resolvePlatformPwaIconPath('/icon-512.png', iphoneSafari)).toEqual({
      target: '/icon-512.png',
      varyByUserAgent: true,
    });
    expect(resolvePlatformPwaIconPath('/icon-512.png', androidChrome)).toEqual({
      target: '/icon-512.png',
      varyByUserAgent: true,
    });

    // Existing Apple maskable rewrite and Android maskable safe-zone plate remain intact
    expect(resolvePlatformPwaIconPath('/icon-maskable-512.png', macSafari)?.target).toBe('/icon-512.png');
    expect(resolvePlatformPwaIconPath('/icon-maskable-512.png', iphoneSafari)?.target).toBe('/icon-512.png');
    expect(resolvePlatformPwaIconPath('/icon-maskable-512.png', androidChrome)?.target).toBe('/icon-maskable-512.png');

    // Verify Windows icon PNGs exist in public/ and Nginx entrypoint mirrors the mapping
    const rootDir = path.resolve(__dirname, '../../..');
    expect(fs.existsSync(path.join(rootDir, 'public/icon-windows-512.png'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'public/icon-windows-192.png'))).toBe(true);
    const entrypoint = fs.readFileSync(path.join(rootDir, 'docker/web-entrypoint.sh'), 'utf8');
    expect(entrypoint).toContain('$apollo_any_512');
    expect(entrypoint).toContain('/icon-windows-512.png');
    expect(entrypoint).toContain('location = /icon-512.png');
    expect(entrypoint).toContain('location = /icon-192.png');
  });
});
