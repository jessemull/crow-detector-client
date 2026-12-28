import { renderHook, waitFor } from '@testing-library/react';

import { parseSystemStatus, useSystemStatus } from './useSystemStatus';

const body = {
  shelter: { state: 'online', lastUploadAt: null },
  feeder: { state: 'closed' },
  weather: { rating: 'Poor', summary: 'Rain, 43°F. 80% chance of rain.' },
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
    process.env.NEXT_PUBLIC_API_BASE_URL = originalBase;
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
});
