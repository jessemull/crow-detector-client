import * as Sentry from '@sentry/nextjs';
import { act, renderHook, waitFor } from '@testing-library/react';

import { parseSystemStatus, useSystemStatus } from './useSystemStatus';

const body = {
  shelter: { state: 'online', lastUploadAt: null },
  feeder: { state: 'closed' },
  weather: { rating: 'Poor', summary: 'Rain, 43°F. 80% chance of rain.' },
};

jest.mock('@sentry/nextjs', () => ({ captureException: jest.fn() }));

const ok = { ok: true, json: () => Promise.resolve(body) };

const tick = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

const setVisibility = (value: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => value,
  });
};

describe('useSystemStatus', () => {
  const originalFetch = global.fetch;
  const originalBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'https://example.test';
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
    if (originalBase === undefined) {
      delete process.env.NEXT_PUBLIC_API_BASE_URL;
    } else {
      process.env.NEXT_PUBLIC_API_BASE_URL = originalBase;
    }
  });

  afterEach(() => {
    fetchMock.mockReset();
    setVisibility('visible');
    jest.useRealTimers();
  });

  it('loads the status', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(body),
    });

    const { result } = renderHook(() => useSystemStatus());

    await waitFor(() => expect(result.current.kind).toBe('ready'));
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/status',
      expect.anything()
    );
  });

  it.each([
    ['the request fails', () => Promise.reject(new Error('offline'))],
    ['the server errors', () => Promise.resolve({ ok: false })],
  ])('is unavailable when %s', async (_name, reply) => {
    fetchMock.mockImplementation(reply);

    const { result } = renderHook(() => useSystemStatus());

    await waitFor(() => expect(result.current.kind).toBe('unavailable'));
  });

  it('rejects unknown states and drops unknown weather', () => {
    expect(parseSystemStatus({})).toBeNull();
    expect(
      parseSystemStatus({ ...body, feeder: { state: 'on fire' } })
    ).toBeNull();
    expect(
      parseSystemStatus({ ...body, weather: { rating: 'Hail' } })?.weather
    ).toBeNull();
  });

  it('drops values of the wrong type instead of showing them', () => {
    const parsed = parseSystemStatus({
      ...body,
      shelter: { state: 'online', lastUploadAt: 'soon' },
      weather: { rating: 'Good', summary: { text: 'no' } },
    });

    expect(parsed?.shelter.lastUploadAt).toBeNull();
    expect(parsed?.weather).toBeNull();
  });

  it('keeps the last answer for three minutes of failed checks', async () => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValueOnce(ok).mockRejectedValue(new Error('down'));
    const { result } = renderHook(() => useSystemStatus());
    await tick(1);

    await tick(150_000);
    expect(result.current.kind).toBe('ready');

    await tick(120_000);
    expect(result.current.kind).toBe('unavailable');
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('gives up on a request that hangs', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new Error('aborted'))
          );
        })
    );
    const { result } = renderHook(() => useSystemStatus());

    await tick(15_001);

    expect(result.current.kind).toBe('unavailable');
  });

  it('polls, waits while hidden, refreshes on return, and stops', async () => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValue(ok);
    const { unmount } = renderHook(() => useSystemStatus());
    await tick(1);
    await tick(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    setVisibility('hidden');
    await tick(90_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    setVisibility('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await tick(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    unmount();
    await tick(90_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
