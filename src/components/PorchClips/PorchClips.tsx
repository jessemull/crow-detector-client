'use client';

import * as Sentry from '@sentry/nextjs';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClipCardSkeleton,
  LazyClipVideo,
  clipCardClassName,
  clipCardMetaClassName,
  formatRecordedAt,
} from '@components/VisitClips';
import SystemStatus from '@components/SystemStatus/SystemStatus';
import { shelterView } from '@components/SystemStatus/statusView';
import { useSystemStatus } from '@hooks/useSystemStatus';
import { isAllowedPlaybackUrl } from '@utils/playbackUrl';

export type PorchClip = {
  name: string;
  recordedAt: string;
  playbackUrl: string;
  expiresAt: string;
};

export type PorchClipsPayload = {
  clips: PorchClip[];
  totalCount: number;
};

/** How often to re-fetch while the tab is visible and the last poll succeeded. */
const POLL_INTERVAL_MS = 45_000;

/** Cap the wait after repeated failures so a down API is not polled every 45s. */
const MAX_POLL_INTERVAL_MS = 6 * 60_000;

/** Refresh a still-visible clip’s signed URL before CloudFront rejects it. */
const URL_REFRESH_BUFFER_MS = 60_000;

/** Give up on a hung porch request so a later poll can replace it. */
const FETCH_TIMEOUT_MS = 15_000;

const MISSING_API_MESSAGE =
  'Shelter Cam is not configured yet. Visits will show up after the camera service is connected.';

const getApiBaseUrl = (): string =>
  (process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/$/, '');

const isPorchClip = (value: unknown): value is PorchClip => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const clip = value as Record<string, unknown>;
  return (
    typeof clip.name === 'string' &&
    clip.name.length > 0 &&
    typeof clip.recordedAt === 'string' &&
    typeof clip.playbackUrl === 'string' &&
    isAllowedPlaybackUrl(clip.playbackUrl) &&
    typeof clip.expiresAt === 'string'
  );
};

const sortClipsNewestFirst = (clips: PorchClip[]): PorchClip[] =>
  [...clips].sort(
    (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)
  );

/**
 * Prefer `{ clips, totalCount }`. Still accept a bare clip array so an older
 * API deploy keeps the page working (count falls back to list length).
 */
const parsePorchClipsPayload = (value: unknown): PorchClipsPayload | null => {
  if (Array.isArray(value)) {
    if (!value.every(isPorchClip)) {
      return null;
    }
    const clips = sortClipsNewestFirst(value);
    return { clips, totalCount: clips.length };
  }
  if (!value || typeof value !== 'object') {
    return null;
  }
  const body = value as Record<string, unknown>;
  if (!Array.isArray(body.clips) || !body.clips.every(isPorchClip)) {
    return null;
  }
  if (
    typeof body.totalCount !== 'number' ||
    !Number.isInteger(body.totalCount) ||
    body.totalCount < 0
  ) {
    return null;
  }
  return {
    clips: sortClipsNewestFirst(body.clips),
    totalCount: body.totalCount,
  };
};

const sameClipIdentity = (a: PorchClip, b: PorchClip): boolean =>
  a.name === b.name && a.recordedAt === b.recordedAt;

/**
 * Keep prior signed URLs when the clip set is unchanged so every <video>
 * does not remount and re-download on each poll.
 */
const mergeClipsForPlayback = (
  previous: PorchClip[],
  next: PorchClip[],
  nowMs: number,
  failedPlaybackUrls: Set<string>
): PorchClip[] => {
  if (
    previous.length === next.length &&
    previous.every((clip, index) => sameClipIdentity(clip, next[index]))
  ) {
    const merged = previous.map((clip, index) => {
      const expiresAtMs = Date.parse(clip.expiresAt);
      const needsFreshUrl =
        !Number.isFinite(expiresAtMs) ||
        expiresAtMs - nowMs < URL_REFRESH_BUFFER_MS ||
        failedPlaybackUrls.has(clip.playbackUrl);
      if (failedPlaybackUrls.has(clip.playbackUrl)) {
        failedPlaybackUrls.delete(clip.playbackUrl);
      }
      return needsFreshUrl ? next[index] : clip;
    });
    if (merged.every((clip, index) => clip === previous[index])) {
      return previous;
    }
    return merged;
  }

  return next;
};

const PorchClips: React.FC = () => {
  const [clips, setClips] = useState<PorchClip[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** Background poll failed while an older list is still on screen. */
  const [refreshWarning, setRefreshWarning] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const failureStreakRef = useRef(0);
  const failedPlaybackUrlsRef = useRef(new Set<string>());
  const loadedOnceRef = useRef(false);

  const status = shelterView(useSystemStatus());
  const loadClips = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    const apiBaseUrl = getApiBaseUrl();
    if (!apiBaseUrl) {
      if (!silent) {
        Sentry.captureException(
          new Error('NEXT_PUBLIC_API_BASE_URL is not set')
        );
      }
      setError(MISSING_API_MESSAGE);
      setClips([]);
      setTotalCount(0);
      setRefreshWarning(null);
      setLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const timeoutId = window.setTimeout(
      () => controller.abort('timeout'),
      FETCH_TIMEOUT_MS
    );

    if (!silent) {
      setLoading(true);
      setError(null);
      setRefreshWarning(null);
    }

    try {
      const response = await fetch(`${apiBaseUrl}/porch/clips`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (generation !== generationRef.current) {
        return;
      }
      if (!response.ok) {
        throw new Error('Could not load visits');
      }
      const next = parsePorchClipsPayload(await response.json());
      if (generation !== generationRef.current) {
        return;
      }
      if (!next) {
        throw new Error('Porch clips response had an unexpected shape');
      }
      setClips((previous) =>
        silent
          ? mergeClipsForPlayback(
              previous,
              next.clips,
              Date.now(),
              failedPlaybackUrlsRef.current
            )
          : next.clips
      );
      setTotalCount(next.totalCount);
      loadedOnceRef.current = true;
      setError(null);
      setRefreshWarning(null);
      failureStreakRef.current = 0;
    } catch (error) {
      if (generation !== generationRef.current) {
        return;
      }
      const timedOut = controller.signal.reason === 'timeout';
      if (
        !timedOut &&
        error instanceof DOMException &&
        error.name === 'AbortError'
      ) {
        return;
      }
      failureStreakRef.current += 1;
      if (!timedOut) {
        Sentry.captureException(error);
      }

      // Keep the last good list on background polls so the page does not flash empty.

      if (!silent || !loadedOnceRef.current) {
        setClips([]);
        setTotalCount(0);
        setError("Can't load visits right now.");
        setRefreshWarning(null);
      } else {
        setRefreshWarning(
          'Could not refresh visits. Showing the last loaded list.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);

      // Silent refresh can replace the first request. Clear loading for that generation too.

      if (generation === generationRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let pollTimer = 0;

    const delayAfter = () => {
      const streak = failureStreakRef.current;
      if (streak === 0) {
        return POLL_INTERVAL_MS;
      }
      return Math.min(
        POLL_INTERVAL_MS * 2 ** (streak - 1),
        MAX_POLL_INTERVAL_MS
      );
    };

    const schedule = () => {
      window.clearTimeout(pollTimer);
      pollTimer = window.setTimeout(() => {
        if (cancelled) {
          return;
        }
        if (document.visibilityState !== 'visible') {
          schedule();
          return;
        }
        void loadClips({ silent: true }).finally(() => {
          if (!cancelled) {
            schedule();
          }
        });
      }, delayAfter());
    };

    // Defer the first fetch so setState does not run synchronously inside the effect.

    let initialSettled = false;
    const initialTimer = window.setTimeout(() => {
      void loadClips({ silent: false }).finally(() => {
        initialSettled = true;
        if (!cancelled) {
          schedule();
        }
      });
    }, 0);

    const onVisibilityChange = () => {
      if (
        !initialSettled ||
        document.visibilityState !== 'visible' ||
        cancelled
      ) {
        return;
      }
      window.clearTimeout(pollTimer);
      void loadClips({ silent: true }).finally(() => {
        if (!cancelled) {
          schedule();
        }
      });
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      generationRef.current += 1;
      window.clearTimeout(initialTimer);
      window.clearTimeout(pollTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      abortRef.current?.abort();
    };
  }, [loadClips]);

  const clipCountLabel = totalCount === 1 ? '1 visit' : `${totalCount} visits`;
  const statusMessage = loading
    ? 'Loading visits…'
    : error
      ? error
      : totalCount === 0
        ? 'No visits yet.'
        : clipCountLabel;
  const hasCards = loading || (!error && clips.length > 0);

  return (
    <section className="min-h-screen bg-cc-canvas">
      <div className="mx-auto max-w-3xl px-6 pb-16 pt-28 md:px-10 md:pb-24 md:pt-32">
        <div
          className={`text-center ${hasCards ? 'mb-[11px] sm:mb-2 lg:mb-8' : 'mb-[11px] lg:mb-4'}`}
        >
          <h1 className="mb-4 font-urbanist text-4xl font-medium leading-tight tracking-[-0.04em] text-cc-ink md:text-5xl md:leading-[1.05] lg:text-[56px] lg:tracking-[-1.12px]">
            Shelter Cam
          </h1>
          <p className="mx-auto max-w-xl font-urbanist text-base font-medium leading-relaxed tracking-[-0.32px] text-cc-ink/70 md:text-lg">
            Short visits to the heated porch shelter, newest first. The list
            updates on its own. Playback links expire after a few minutes.
          </p>
        </div>

        <SystemStatus
          // The row appears once, with the status and the visit count together.
          status={{ ...status, pending: status.pending || loading }}
          middle={
            <>
              {statusMessage}
              {!loading && !error && refreshWarning ? ` ${refreshWarning}` : ''}
            </>
          }
        />

        {loading ? (
          <div className="space-y-8 md:space-y-10" aria-hidden="true">
            <ClipCardSkeleton />
            <ClipCardSkeleton />
          </div>
        ) : null}

        {/* The count is a lifetime total, so it can outlast every video. */}
        {!loading && !error && clips.length === 0 && totalCount > 0 ? (
          <p className="mx-auto -mt-[6px] max-w-xl text-center sm:-mt-[5px] lg:mt-8 font-urbanist text-base font-medium leading-relaxed tracking-[-0.32px] text-cc-ink/70 md:text-lg">
            No recent videos. Clips are kept for 30 days.
          </p>
        ) : null}

        {!loading && !error && clips.length > 0 ? (
          <ul className="space-y-8 md:space-y-10">
            {clips.map((clip, index) => {
              const recordedLabel = formatRecordedAt(clip.recordedAt);
              return (
                <li key={`${clip.name}-${clip.recordedAt}`}>
                  <article className={clipCardClassName}>
                    <LazyClipVideo
                      src={clip.playbackUrl}
                      ariaLabel={`Shelter visit recorded ${recordedLabel}`}
                      eager={index === 0}
                      onPlaybackError={(url) => {
                        failedPlaybackUrlsRef.current.add(url);
                      }}
                    />
                    <div className={clipCardMetaClassName}>
                      <h2 className="font-urbanist text-base font-semibold tracking-[-0.32px] text-cc-ink md:text-lg">
                        {recordedLabel}
                      </h2>
                      {index === 0 ? (
                        <span className="rounded-full bg-cc-ink px-2.5 py-0.5 font-urbanist text-[0.65rem] font-medium uppercase tracking-[0.16em] text-white">
                          Latest
                        </span>
                      ) : null}
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </section>
  );
};

export default PorchClips;
