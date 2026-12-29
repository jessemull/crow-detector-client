'use client';

import * as Sentry from '@sentry/nextjs';
import React, { useCallback, useEffect, useRef, useState } from 'react';

const getApiBaseUrl = (): string =>
  (process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/$/, '');

/**
 * Public dispense writes. Production is off until the feeder relay is soldered
 * and the LAN host points at the prod API (see FEEDER_API_BASE_URL).
 * Bake `NEXT_PUBLIC_FEEDER_DISPENSE_ENABLED=false` on production builds.
 */
const isDispenseEnabled = (): boolean =>
  process.env.NEXT_PUBLIC_FEEDER_DISPENSE_ENABLED !== 'false';

/** Give up on hung feeder status/dispense requests. */
const FETCH_TIMEOUT_MS = 15_000;

const OFFLINE_MESSAGE =
  'The feeder is offline while hardware is being finished.';

/** How often to check again after /feeder/status fails. */
const RETRY_MS = 30_000;

const UNAVAILABLE = {
  label: 'Unavailable',
  message: 'Feeding is unavailable right now.',
};

/** There is always a line under the button, so it never looks stuck. */
const CHECKING_MESSAGE = 'Checking the feeder…';
const COOLDOWN_MESSAGE = 'The feeder was just used.';
const READY_MESSAGE = 'The feeder is ready.';

/** The proof clip is 12 seconds, so after this long the host is sending it. */
const SAVING_AFTER_MS = 14_000;

/** What the button and the line under it say while a feed is under way. */
const STAGES = {
  feeding: {
    label: 'Feeding…',
    message: 'Dropping the food. This can take a minute.',
  },
  recording: {
    label: 'Recording…',
    message: 'The camera is filming the drop.',
  },
  saving: {
    label: 'Saving clip…',
    message: 'Almost done. The clip is on its way.',
  },
};

type FeederStatus = {
  canFeed: boolean;
  cooldownEndsAt: string | null;
};

type DispenseCreateResponse = {
  id: string;
  status: string;
  cooldownEndsAt?: string;
};

type DispenseStatusResponse = {
  id: string;
  status: string;
};

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => resolve(), ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

const readJsonBody = async (
  response: Response
): Promise<Record<string, unknown>> => {
  try {
    const body = (await response.json()) as unknown;
    if (body && typeof body === 'object') {
      return body as Record<string, unknown>;
    }
  } catch {
    // Empty or non-JSON body.
  }
  return {};
};

const readErrorMessage = (
  body: Record<string, unknown>,
  fallback: string
): string => {
  if (typeof body.message === 'string' && body.message.trim().length > 0) {
    return body.message;
  }
  return fallback;
};

const parseCooldownEndsAt = (value: unknown): string | null => {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) {
    return null;
  }
  return new Date(ms).toISOString();
};

const parseFeederStatus = (value: unknown): FeederStatus | null => {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const body = value as Record<string, unknown>;
  if (typeof body.canFeed !== 'boolean') {
    return null;
  }
  if (body.cooldownEndsAt !== null && typeof body.cooldownEndsAt !== 'string') {
    return null;
  }
  return {
    canFeed: body.canFeed,
    cooldownEndsAt: parseCooldownEndsAt(body.cooldownEndsAt),
  };
};

const parseDispenseCreate = (
  value: Record<string, unknown>
): DispenseCreateResponse | null => {
  if (typeof value.id !== 'string' || value.id.length === 0) {
    return null;
  }
  return {
    id: value.id,
    status: typeof value.status === 'string' ? value.status : 'requested',
    cooldownEndsAt:
      typeof value.cooldownEndsAt === 'string'
        ? value.cooldownEndsAt
        : undefined,
  };
};

const parseDispenseStatus = (value: unknown): DispenseStatusResponse | null => {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const body = value as Record<string, unknown>;
  if (typeof body.id !== 'string' || typeof body.status !== 'string') {
    return null;
  }
  return { id: body.id, status: body.status };
};

/** The timeout covers the body too, so a stalled one cannot hang the button. */
const fetchJsonWithTimeout = async (
  input: string,
  init: RequestInit | undefined,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<{
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
}> => {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timeoutId = window.setTimeout(
    () => controller.abort('timeout'),
    timeoutMs
  );
  try {
    const response = await fetch(input, {
      ...init,
      signal: controller.signal,
    });
    const body = await readJsonBody(response);
    if (controller.signal.aborted) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }
    return { ok: response.ok, status: response.status, body };
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
};

/** mm:ss remaining until endsAt, or null when elapsed. */
export const formatCountdown = (
  endsAtIso: string,
  nowMs = Date.now()
): string | null => {
  const endsAt = Date.parse(endsAtIso);
  if (!Number.isFinite(endsAt)) {
    return null;
  }
  const remainingMs = endsAt - nowMs;
  if (remainingMs <= 0) {
    return null;
  }
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

type FeedButtonProps = {
  /** Switches the button off and says why. */
  unavailable?: { label: string; message: string };
  /** Shows the grey placeholder while the caller is still loading. */
  pending?: boolean;
  /** Called after a dispense reaches ready so the gallery can refresh. */
  onFeedReady?: () => void;
  /** Told whether this button can feed at all, once it knows. */
  onReadyChange?: (ready: boolean) => void;
};

/**
 * Asks the API for a dispense. The feeder host records a short clip.
 * Lives on Feeder Cam; the home hero only links here.
 */
const FeedButton: React.FC<FeedButtonProps> = ({
  onFeedReady,
  onReadyChange,
  unavailable,
  pending,
}) => {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<keyof typeof STAGES>('feeding');
  const [cooldownEndsAt, setCooldownEndsAt] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusLoaded, setStatusLoaded] = useState(false);
  /** True only after a successful /feeder/status parse (fail closed otherwise). */
  const [statusOk, setStatusOk] = useState(false);
  const statusAbortRef = useRef<AbortController | null>(null);
  const dispenseAbortRef = useRef<AbortController | null>(null);
  const statusReportedRef = useRef(false);

  /** Reports one failure per outage, not one per retry. */
  const statusFailed = useCallback((error: unknown) => {
    setStatusOk(false);
    if (!statusReportedRef.current) {
      statusReportedRef.current = true;
      Sentry.captureException(error);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    const apiBase = getApiBaseUrl();
    if (!apiBase) {
      setStatusOk(false);
      setStatusLoaded(true);
      return;
    }
    statusAbortRef.current?.abort();
    const controller = new AbortController();
    statusAbortRef.current = controller;
    try {
      const response = await fetchJsonWithTimeout(
        `${apiBase}/feeder/status`,
        { cache: 'no-store' },
        FETCH_TIMEOUT_MS,
        controller.signal
      );
      const body = response.ok ? parseFeederStatus(response.body) : null;
      if (!body) {
        statusFailed(new Error(`Feeder status answered ${response.status}`));
        return;
      }
      if (body.canFeed) {
        setCooldownEndsAt(null);
      } else {
        setCooldownEndsAt(body.cooldownEndsAt);
      }
      statusReportedRef.current = false;
      setStatusOk(true);
    } catch (error) {
      // Unmount aborts our controller; fetchWithTimeout timeouts do not.
      if (
        error instanceof DOMException &&
        error.name === 'AbortError' &&
        controller.signal.aborted
      ) {
        return;
      }
      // Fail closed: do not enable the plunger without a known status.
      statusFailed(error);
    } finally {
      if (statusAbortRef.current === controller) {
        setStatusLoaded(true);
      }
    }
  }, [statusFailed]);

  useEffect(() => {
    // Defer so setState does not run synchronously inside the effect.
    const timer = window.setTimeout(() => {
      void refreshStatus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      statusAbortRef.current?.abort();
      dispenseAbortRef.current?.abort();
    };
  }, [refreshStatus]);

  useEffect(() => {
    if (!cooldownEndsAt) {
      return;
    }
    const tick = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (Date.parse(cooldownEndsAt) <= now) {
        setCooldownEndsAt(null);
        // What the last feed said is old news once the next one is allowed.
        setMessage(null);
        void refreshStatus();
      }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [cooldownEndsAt, refreshStatus]);

  const dispenseEnabled = isDispenseEnabled();
  const countdown = cooldownEndsAt
    ? formatCountdown(cooldownEndsAt, nowMs)
    : null;
  const coolingDown = countdown !== null;
  const apiConfigured = Boolean(getApiBaseUrl());
  const statusFailing = apiConfigured && statusLoaded && !statusOk;
  const ownOff = !dispenseEnabled
    ? { label: UNAVAILABLE.label, message: OFFLINE_MESSAGE }
    : statusFailing
      ? UNAVAILABLE
      : undefined;
  const off = unavailable ?? ownOff;
  const ready =
    apiConfigured && !statusLoaded
      ? null
      : dispenseEnabled && (!apiConfigured || statusOk);
  const disabled =
    Boolean(off) ||
    busy ||
    coolingDown ||
    (apiConfigured && (!statusLoaded || !statusOk));
  useEffect(() => {
    if (ready !== null) {
      onReadyChange?.(ready);
    }
  }, [ready, onReadyChange]);

  useEffect(() => {
    if (!statusFailing) {
      return;
    }
    const retry = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void refreshStatus();
      }
    }, RETRY_MS);
    return () => window.clearInterval(retry);
  }, [statusFailing, refreshStatus]);

  // A result from before the feeder closed would hide why it is closed now.
  // One that arrives during a feed is kept.
  const isOff = Boolean(off);
  const [wasOff, setWasOff] = useState(isOff);
  if (isOff !== wasOff) {
    setWasOff(isOff);
    if (isOff && !busy) {
      setMessage(null);
    }
  }

  const onClick = async () => {
    if (!dispenseEnabled) {
      return;
    }
    const apiBase = getApiBaseUrl();
    if (!apiBase) {
      setMessage('Feeder is not configured.');
      return;
    }
    if (coolingDown || !statusOk) {
      return;
    }
    dispenseAbortRef.current?.abort();
    const controller = new AbortController();
    dispenseAbortRef.current = controller;
    setBusy(true);
    setStage('feeding');
    setMessage(null);
    try {
      const created = await fetchJsonWithTimeout(
        `${apiBase}/feeder/dispense`,
        { method: 'POST' },
        FETCH_TIMEOUT_MS,
        controller.signal
      );
      const createdBody = created.body;
      if (!created.ok) {
        const conflictCooldown = parseCooldownEndsAt(
          createdBody.cooldownEndsAt
        );
        if (
          (created.status === 409 || created.status === 400) &&
          conflictCooldown
        ) {
          setCooldownEndsAt(conflictCooldown);
          setNowMs(Date.now());
        }
        // Not ready is an ordinary refusal from the server's feed gate.
        if (created.status >= 500 && createdBody.code !== 'FEEDER_NOT_READY') {
          Sentry.captureException(
            new Error(`Feeder dispense answered ${created.status}`)
          );
        }
        setMessage(
          readErrorMessage(
            createdBody,
            created.status === 409 || created.status === 400
              ? 'The feeder was just used. Try again in a few minutes.'
              : 'The feeder could not start.'
          )
        );
        return;
      }
      const body = parseDispenseCreate(createdBody);
      if (!body) {
        setMessage('The feeder could not start.');
        return;
      }
      const createdCooldown = parseCooldownEndsAt(body.cooldownEndsAt);
      if (createdCooldown) {
        setCooldownEndsAt(createdCooldown);
        setNowMs(Date.now());
      }
      const deadline = Date.now() + 60_000;
      let recordingSince: number | null = null;
      while (Date.now() < deadline) {
        await sleep(2000, controller.signal);
        const statusResponse = await fetchJsonWithTimeout(
          `${apiBase}/feeder/dispense/${body.id}`,
          undefined,
          FETCH_TIMEOUT_MS,
          controller.signal
        );
        if (!statusResponse.ok) {
          continue;
        }
        const status = parseDispenseStatus(statusResponse.body);
        if (!status) {
          continue;
        }
        if (status.status === 'recording') {
          recordingSince ??= Date.now();
          setStage(
            Date.now() - recordingSince >= SAVING_AFTER_MS
              ? 'saving'
              : 'recording'
          );
        }
        if (status.status === 'ready') {
          setMessage('Food dropped. The clip is in the feed below.');
          onFeedReady?.();
          return;
        }
        if (status.status === 'failed') {
          setMessage('The feeder could not record that drop.');
          return;
        }
      }
      setMessage(
        'Still waiting on the camera. Check the feed below in a moment.'
      );
      onFeedReady?.();
    } catch (error) {
      // Unmount aborts our controller; fetchWithTimeout timeouts do not.
      if (
        error instanceof DOMException &&
        error.name === 'AbortError' &&
        controller.signal.aborted
      ) {
        return;
      }
      Sentry.captureException(error);
      setMessage('The feeder could not be reached.');
    } finally {
      if (dispenseAbortRef.current === controller) {
        setBusy(false);
      }
    }
  };

  // Grey until both answers arrive, so the button is never red and then not.
  const checking = !busy && (pending || (apiConfigured && !statusLoaded));

  const label = checking
    ? 'Checking…'
    : busy
      ? STAGES[stage].label
      : off
        ? off.label
        : coolingDown && countdown
          ? `Feed Again in ${countdown}`
          : 'Feed the Critters';
  const greyed = !busy && (checking || isOff);
  // A feed in progress is not interrupted by why the next one cannot start.
  const statusMessage = checking
    ? CHECKING_MESSAGE
    : message ||
      (busy
        ? STAGES[stage].message
        : off?.message || (coolingDown ? COOLDOWN_MESSAGE : READY_MESSAGE));

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <button
        type="button"
        onClick={() => {
          void onClick();
        }}
        disabled={disabled || checking}
        className={`feed-plunger ${greyed ? 'feed-plunger--unavailable' : ''}`}
        aria-label={label}
        aria-busy={busy}
        aria-disabled={disabled || checking}
      >
        <span className="feed-plunger__dome" aria-hidden="true">
          <span className="feed-plunger__label">
            {/* Keep width stable across idle / Feeding… / cooldown labels. */}
            <span className="feed-plunger__label-sizer">
              <span className="feed-plunger__spinner" />
              Feed Again in 99:99
            </span>
            <span className="feed-plunger__label-text">
              {busy ? <span className="feed-plunger__spinner" /> : null}
              {label}
            </span>
          </span>
        </span>
      </button>
      {/* Always present, so a late message is announced and does not push the
          page down. Phones can wrap it to two lines. */}
      <div className="min-h-12 sm:min-h-6" role="status">
        <p className="max-w-md text-center font-urbanist text-base font-medium text-cc-ink">
          {statusMessage}
        </p>
      </div>
    </div>
  );
};

export default FeedButton;
