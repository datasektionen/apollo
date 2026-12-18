import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyUpdate,
  checkForUpdates,
  compareVersions,
  getVersionState,
  subscribeVersionStatus,
} from '../versionManager';
import { APP_VERSION } from '../../config/version';
import * as serverApi from '../serverApi';

describe('Version Manager', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('correctly compares semantic versions', () => {
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.1', '1.0.0')).toBe(1);
    expect(compareVersions('1.1.0', '1.0.9')).toBe(1);
    expect(compareVersions('0.9.9', '1.0.0')).toBe(-1);
  });

  it('detects when an update is available (soft update)', async () => {
    vi.spyOn(serverApi, 'fetchServerVersion').mockResolvedValue({
      version: '0.5.0',
      minSupportedVersion: '0.4.0',
      minSupportedNativeBuild: 1,
      apkUrl: '/apollo.apk',
      releaseNotes: 'Performance improvements',
    });

    const status = await checkForUpdates();
    expect(status.isUpdateAvailable).toBe(true);
    expect(status.isForceUpdate).toBe(false);
    expect(status.serverVersion).toBe('0.5.0');
  });

  it('detects when a force update is required', async () => {
    vi.spyOn(serverApi, 'fetchServerVersion').mockResolvedValue({
      version: '2.0.0',
      minSupportedVersion: '2.0.0',
      minSupportedNativeBuild: 2,
      apkUrl: '/apollo.apk',
      releaseNotes: 'Major breaking upgrade',
    });

    const status = await checkForUpdates();
    expect(status.isUpdateAvailable).toBe(true);
    expect(status.isForceUpdate).toBe(true);
  });

  it('handles upgrade-required window event immediately', () => {
    let captured = null;
    const unsub = subscribeVersionStatus((state) => {
      captured = state;
    });

    window.dispatchEvent(
      new CustomEvent('apollo:upgrade-required', {
        detail: {
          latestVersion: '2.1.0',
          minSupportedVersion: '2.0.0',
          apkUrl: '/apollo-latest.apk',
        },
      })
    );

    expect(captured.isForceUpdate).toBe(true);
    expect(captured.isUpdateAvailable).toBe(true);
    expect(captured.serverVersion).toBe('2.1.0');

    unsub();
  });

  it('re-checks server version on service worker update instead of flashing false positives when already on latest version', async () => {
    // 1. Fresh online launch already booted latest APP_VERSION -> SW update must NOT flash banner
    const fetchSpy = vi.spyOn(serverApi, 'fetchServerVersion').mockResolvedValue({
      version: APP_VERSION,
      minSupportedVersion: '0.4.0',
      minSupportedNativeBuild: 1,
      apkUrl: '/apollo.apk',
    });

    // Reset state to clean baseline first
    await checkForUpdates();
    fetchSpy.mockClear();

    let captured = getVersionState();
    const unsub = subscribeVersionStatus((state) => {
      captured = state;
    });

    window.dispatchEvent(new CustomEvent('apollo:pwa-update-available'));
    await vi.waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(captured.isChecking).toBe(false);
    });
    expect(captured.isUpdateAvailable).toBe(false);

    // 2. Already-open session behind a bumped server version -> SW update prompts immediately with new version
    fetchSpy.mockResolvedValueOnce({
      version: '0.9.0',
      minSupportedVersion: '0.4.0',
      minSupportedNativeBuild: 1,
      apkUrl: '/apollo.apk',
    });

    window.dispatchEvent(new CustomEvent('apollo:pwa-update-available'));
    await vi.waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(captured.isChecking).toBe(false);
    });
    expect(captured.isUpdateAvailable).toBe(true);
    expect(captured.isForceUpdate).toBe(false);
    expect(captured.serverVersion).toBe('0.9.0');

    unsub();
  });

  it('distinguishes OTA updates from native APK updates', async () => {
    window.Capacitor = { isNativePlatform: () => true };
    try {
      // 1. Web version is newer, but native build is still supported -> OTA update
      vi.spyOn(serverApi, 'fetchServerVersion').mockResolvedValue({
        version: '0.5.0',
        minSupportedVersion: '0.4.0',
        minSupportedNativeBuild: 1, // Current build is 1
        apkUrl: '/apollo.apk',
      });

      const otaStatus = await checkForUpdates();
      expect(otaStatus.isUpdateAvailable).toBe(true);
      expect(otaStatus.isNativeUpdateRequired).toBe(false);

      // 2. Server requires a newer native build -> Native APK update required
      vi.spyOn(serverApi, 'fetchServerVersion').mockResolvedValue({
        version: '0.5.0',
        minSupportedVersion: '0.4.0',
        minSupportedNativeBuild: 99, // Current build is < 99
        apkUrl: '/apollo.apk',
      });

      const nativeStatus = await checkForUpdates();
      expect(nativeStatus.isUpdateAvailable).toBe(true);
      expect(nativeStatus.isForceUpdate).toBe(true);
      expect(nativeStatus.isNativeUpdateRequired).toBe(true);
    } finally {
      delete window.Capacitor;
    }
  });

  it('applyUpdate performs OTA reload when isNativeUpdateRequired is false on native', async () => {
    window.Capacitor = { isNativePlatform: () => true };
    const reloadMock = vi.fn();
    delete window.location;
    window.location = { reload: reloadMock };

    vi.spyOn(serverApi, 'fetchServerVersion').mockResolvedValue({
      version: '0.5.0',
      minSupportedVersion: '0.4.0',
      minSupportedNativeBuild: 1,
      apkUrl: '/apollo.apk',
    });

    await checkForUpdates();
    await applyUpdate();

    // Verify it reloaded the page (OTA) without creating an APK download link
    expect(reloadMock).toHaveBeenCalled();
    delete window.Capacitor;
  });

  it('requires APK update for legacy native APK without ApolloAndroid UA token, and clears once updated to build 5', async () => {
    window.Capacitor = { isNativePlatform: () => true };
    const originalUaDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
    try {
      // 1. Legacy v0.4.0 APK (no ApolloAndroid/<n> token) loading the v0.4.1 web bundle
      Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
      });
      vi.spyOn(serverApi, 'fetchServerVersion').mockResolvedValue({
        version: '0.4.1',
        minSupportedVersion: '0.4.0',
        minSupportedNativeBuild: 5,
        apkUrl: 'https://github.com/datasektionen/apollo/releases/latest/download/apollo.apk',
      });

      const legacyStatus = await checkForUpdates();
      expect(legacyStatus.clientBuild).toBe(4);
      expect(legacyStatus.isUpdateAvailable).toBe(true);
      expect(legacyStatus.isForceUpdate).toBe(true);
      expect(legacyStatus.isNativeUpdateRequired).toBe(true);

      // 2. Updated v0.4.1 APK (ApolloAndroid/5 in UA) -> no update prompt / no loop
      Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 ApolloAndroid/5',
      });

      const updatedStatus = await checkForUpdates();
      expect(updatedStatus.clientBuild).toBe(5);
      expect(updatedStatus.isUpdateAvailable).toBe(false);
      expect(updatedStatus.isForceUpdate).toBe(false);
      expect(updatedStatus.isNativeUpdateRequired).toBe(false);
    } finally {
      if (originalUaDescriptor) {
        Object.defineProperty(window.navigator, 'userAgent', originalUaDescriptor);
      }
      delete window.Capacitor;
    }
  });
});
