'use client';

import { useEffect, useState } from 'react';

export type ShelterState =
  'checking' | 'online' | 'offline' | 'camera-down' | 'upload-failing';

export type FeederState =
  'checking' | 'offline' | 'closed' | 'button-down' | 'ready';

export type WeatherRating = 'Good' | 'Fair' | 'Poor';

export type SystemStatusData = {
  shelter: { state: ShelterState; lastUploadAt: string | null };
  feeder: { state: FeederState };
  weather: { rating: WeatherRating; summary: string } | null;
};

export type SystemStatusResult =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; data: SystemStatusData };

const POLL_MS = 30_000;
const TIMEOUT_MS = 15_000;

const SHELTER_STATES = [
  'checking',
  'online',
  'offline',
  'camera-down',
  'upload-failing',
];
const FEEDER_STATES = ['checking', 'offline', 'closed', 'button-down', 'ready'];
const RATINGS = ['Good', 'Fair', 'Poor'];

export const parseSystemStatus = (body: unknown): SystemStatusData | null => {
  const data = body as Partial<SystemStatusData> | null;
  if (
    !data?.shelter ||
    !data.feeder ||
    !SHELTER_STATES.includes(data.shelter.state) ||
    !FEEDER_STATES.includes(data.feeder.state)
  ) {
    return null;
  }
  const weather =
    data.weather && RATINGS.includes(data.weather.rating) ? data.weather : null;
  return { shelter: data.shelter, feeder: data.feeder, weather };
};

/** Polls the public status endpoint that drives the camera page lights. */
export const useSystemStatus = (): SystemStatusResult => {
  const [result, setResult] = useState<SystemStatusResult>({ kind: 'loading' });

  useEffect(() => {
    const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(
      /\/$/,
      ''
    );
    let stopped = false;
    let controller: AbortController | null = null;

    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      const current = controller;
      const timeout = window.setTimeout(() => current.abort(), TIMEOUT_MS);
      let data: SystemStatusData | null = null;
      try {
        if (apiBase) {
          const response = await fetch(`${apiBase}/status`, {
            cache: 'no-store',
            signal: current.signal,
          });
          if (response.ok) {
            data = parseSystemStatus(await response.json());
          }
        }
      } catch {
        data = null;
      } finally {
        window.clearTimeout(timeout);
      }
      if (!stopped && current === controller) {
        setResult(data ? { kind: 'ready', data } : { kind: 'unavailable' });
      }
    };

    // Deferred so no state is set synchronously inside the effect.
    const first = window.setTimeout(() => void load(), 0);
    const poll = window.setInterval(() => void load(), POLL_MS);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(poll);
      controller?.abort();
    };
  }, []);

  return result;
};
