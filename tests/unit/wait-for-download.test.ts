// Spec §7 fallback: the service worker waits for each download to complete
// before the next Document. The download may already be done by the time the
// listener is added, so `search` is checked as well. `chrome.downloads` is a fake.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { waitForDownload, type DownloadsApi } from '@/utils/downloadsPort';

type Delta = Parameters<Parameters<DownloadsApi['onChanged']['addListener']>[0]>[0];

function fakeDownloads(items: Record<number, { state: string; filename?: string; error?: string }> = {}) {
  const listeners = new Set<(d: Delta) => void>();
  const api: DownloadsApi = {
    search: async ({ id }) => (items[id] ? [{ id, ...items[id] }] : []),
    onChanged: {
      addListener: (l) => void listeners.add(l),
      removeListener: (l) => void listeners.delete(l),
    },
  };
  const fire = (d: Delta) => {
    // Like Chrome: the item already has the new state when listeners run.
    if (items[d.id] && d.state?.current) items[d.id]!.state = d.state.current;
    [...listeners].forEach((l) => l(d));
  };
  return { api, listeners, fire };
}

afterEach(() => vi.useRealTimers());

describe('waitForDownload', () => {
  it('resolves on the complete change and reports the path on disk', async () => {
    const fake = fakeDownloads({ 7: { state: 'in_progress', filename: '/dl/Coretax/S/a.pdf' } });
    const done = waitForDownload(fake.api, 7, 60_000);
    await Promise.resolve();
    fake.fire({ id: 8, state: { current: 'complete' } });
    fake.fire({ id: 7, state: { current: 'complete' } });
    expect(await done).toEqual({ state: 'complete', filename: '/dl/Coretax/S/a.pdf' });
    expect(fake.listeners.size).toBe(0);
  });

  it('resolves at once when the download had already finished', async () => {
    const fake = fakeDownloads({ 7: { state: 'complete', filename: '/dl/a.pdf' } });
    expect(await waitForDownload(fake.api, 7, 60_000)).toEqual({ state: 'complete', filename: '/dl/a.pdf' });
    expect(fake.listeners.size).toBe(0);
  });

  it('reports an interruption with its reason', async () => {
    const fake = fakeDownloads({ 7: { state: 'in_progress' } });
    const done = waitForDownload(fake.api, 7, 60_000);
    await Promise.resolve();
    fake.fire({ id: 7, state: { current: 'interrupted' }, error: { current: 'FILE_NO_SPACE' } });
    expect(await done).toEqual({ state: 'interrupted', error: 'FILE_NO_SPACE' });
  });

  it('gives up after the limit', async () => {
    vi.useFakeTimers();
    const fake = fakeDownloads({ 7: { state: 'in_progress' } });
    const done = waitForDownload(fake.api, 7, 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await done).toEqual({ state: 'timeout' });
    expect(fake.listeners.size).toBe(0);
  });
});
