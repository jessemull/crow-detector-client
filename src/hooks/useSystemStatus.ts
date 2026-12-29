'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect, useState } from 'react';

const SHELTER_STATES = [
  'checking',
  'online',
  'offline',
  'camera-down',
  'upload-failing',
] as const;

const FEEDER_STATES = [
  'checking',
  'offline',
  'closed',
  'button-down',
  'ready',
] as const;

const RATINGS = ['Good', 'Fair', 'Poor'] as const;

export type ShelterState = (typeof SHELTER_STATES)[number];
export type FeederState = (typeof FEEDER_STATES)[number];
export type WeatherRating = (typeof RATINGS)[number];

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
const MAX_POLL_MS = 60_000;
const TIMEOUT_MS = 15_000;

/** How long the last good answer stands in for checks that fail. */
const STALE_MS = 3 * 60_000;

const isOneOf = <T extends string>(
  list: readonly T[],
  value: unknown
): value is T => list.includes(value as T);

export const parseSystemStatus = (body: unknown): SystemStatusData | null => {
  const data = body as Partial<SystemStatusData> | null;
  const shelter = data?.shelter;
  const feeder = data?.feeder;
  if (
    !isOneOf(SHELTER_STATES, shelter?.state) ||
    !isOneOf(FEEDER_STATES, feeder?.state)
  ) {
    return null;
  }

  const { lastUploadAt } = shelter!;
  const weather = data?.weather;

  return {
    shelter: {
      state: shelter!.state,
      lastUploadAt:
        typeof lastUploadAt === 'string' &&
        Number.isFinite(Date.parse(lastUploadAt))
          ? lastUploadAt
          : null,
    },
    feeder: { state: feeder!.state },
    weather:
      weather &&
      isOneOf(RATINGS, weather.rating) &&
      typeof weather.summary === 'string'
        ? { rating: weather.rating, summary: weather.summary }
        : null,
  };
};

const fetchStatus = async (
  apiBase: string,
  signal: AbortSignal
): Promise<SystemStatusData> => {
  if (!apiBase) {
    throw new Error('Status check has no API base URL');
  }

  const response = await fetch(`${apiBase}/status`, {
    cache: 'no-store',
    signal,
  });
  if (!response.ok) {
    throw new Error(`Status check answered ${response.status}`);
  }

  const data = parseSystemStatus(await response.json());
  if (!data) {
    throw new Error('Status check answered in an unknown shape');
  }
  return data;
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
    let timer: number | undefined;
    let goodAt: number | null = null;
    let failures = 0;
    let reported = false;

    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'hidden') {
          schedule(POLL_MS);
          return;
        }
        void load();
      }, delay);
    };

    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      const current = controller;
      const timeout = window.setTimeout(() => current.abort(), TIMEOUT_MS);
      try {
        const data = await fetchStatus(apiBase, current.signal);
        if (stopped || current !== controller) {
          return;
        }
        goodAt = Date.now();
        failures = 0;
        reported = false;
        // An unchanged answer keeps the same object, so the page does not redraw.
        setResult((previous) =>
          previous.kind === 'ready' &&
          JSON.stringify(previous.data) === JSON.stringify(data)
            ? previous
            : { kind: 'ready', data }
        );
      } catch (error) {
        if (stopped || current !== controller) {
          return;
        }
        failures += 1;
        if (goodAt === null || Date.now() - goodAt >= STALE_MS) {
          setResult({ kind: 'unavailable' });
          if (!reported) {
            reported = true;
            Sentry.captureException(error);
          }
        }
      } finally {
        window.clearTimeout(timeout);
      }
      schedule(Math.min(POLL_MS * 2 ** Math.max(failures - 1, 0), MAX_POLL_MS));
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Deferred so no state is set synchronously inside the effect.
    const first = window.setTimeout(() => void load(), 0);

    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      controller?.abort();
    };
  }, []);

  return result;
};
