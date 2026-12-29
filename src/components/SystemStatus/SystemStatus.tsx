'use client';

import { Cloud, CloudRain, CloudSun, type LucideIcon, Sun } from 'lucide-react';
import React, { useEffect, useId, useState } from 'react';

import type { WeatherRating } from '@hooks/useSystemStatus';

import { type Light, type StatusView } from './statusView';

const MARKS: Record<Light, string> = {
  ok: 'rounded-full bg-emerald-500',
  down: 'rounded-full bg-red-600',
  off: 'rounded-full border-2 border-cc-ink/30',
};

const WEATHER: Record<WeatherRating, LucideIcon> = {
  Good: Sun,
  Fair: CloudSun,
  Poor: CloudRain,
};

// The server rates rain chance; these are the words for it.
const WEATHER_WORDS: Record<WeatherRating, string> = {
  Good: 'Dry',
  Fair: 'Showers',
  Poor: 'Rainy',
};

const Mark = ({ light }: { light: Light }) => (
  <span
    aria-hidden="true"
    className={`inline-block h-2 w-2 shrink-0 ${MARKS[light]}`}
  />
);

type Tip = 'status' | 'weather';

type DisclosureProps = {
  align: 'left' | 'right';
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  label: React.ReactNode;
  children: React.ReactNode;
};

const Disclosure = ({
  align,
  open,
  onOpen,
  onClose,
  label,
  children,
}: DisclosureProps) => {
  const id = useId();
  const left = align === 'left';

  return (
    <div
      className={`relative ${left ? 'justify-self-start' : 'justify-self-end'}`}
      onMouseEnter={onOpen}
      onMouseLeave={onClose}
    >
      <button
        type="button"
        aria-describedby={id}
        // Click and focus cover touch screens and keyboards, which cannot hover.
        onClick={onOpen}
        onFocus={onOpen}
        onBlur={onClose}
        className="flex cursor-default items-center gap-2 whitespace-nowrap"
      >
        {label}
      </button>

      {/* Top padding, not margin, so the pointer can move onto the tooltip. */}
      <div
        id={id}
        role="tooltip"
        hidden={!open}
        className={`absolute top-full z-20 w-64 pt-2 ${left ? 'left-0' : 'right-0'}`}
      >
        {children}
      </div>
    </div>
  );
};

type SystemStatusProps = {
  status: StatusView;
  /** Text for the middle of the row. */
  middle?: React.ReactNode;
};

const SystemStatus = ({ status, middle }: SystemStatusProps) => {
  const [openTip, setOpenTip] = useState<Tip | null>(null);
  const { pending, weather } = status;
  const WeatherIcon = weather ? WEATHER[weather.rating] : Cloud;

  // On the document, so Escape also closes a tooltip opened by hovering.
  useEffect(() => {
    if (!openTip) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenTip(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [openTip]);

  const tipProps = (tip: Tip) => ({
    open: openTip === tip,
    onOpen: () => setOpenTip(tip),
    onClose: () => setOpenTip((current) => (current === tip ? null : current)),
  });

  // One element for both states, so the middle stays a live region that screen
  // readers are already watching when its text changes.
  return (
    <div
      data-testid={pending ? 'status-placeholder' : undefined}
      className={`items-center gap-2 font-urbanist text-sm font-medium tracking-[-0.32px] text-cc-ink/70 sm:gap-4 sm:text-base ${
        // Side columns share the spare width, so the middle stays centred.
        middle
          ? 'mb-[17px] grid grid-cols-[1fr_auto_1fr] sm:mb-4 lg:mb-8'
          : 'mb-8 flex justify-between'
      } ${pending ? '' : 'content-fade-in'}`}
    >
      {pending ? (
        <p className="flex items-center gap-2 justify-self-start">
          <Mark light="off" />
          Checking…
        </p>
      ) : (
        <Disclosure
          align="left"
          {...tipProps('status')}
          label={
            <>
              <Mark light={status.light} />
              {status.summary}
            </>
          }
        >
          <ul className="rounded-xl border border-cc-ink/10 bg-white px-4 py-2 text-left text-sm text-cc-ink">
            {status.rows.map((item) => (
              <li key={item.name} className="py-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <Mark light={item.light} />
                    {item.name}
                  </span>
                  <span className="text-right text-cc-ink/60">
                    {item.state}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}

      {middle ? (
        <p className="text-center" aria-live="polite">
          {middle}
        </p>
      ) : null}

      {pending ? (
        <p className="flex items-center gap-2 justify-self-end">
          <Cloud aria-hidden="true" className="h-4 w-4" />
          Weather…
        </p>
      ) : (
        <Disclosure
          align="right"
          {...tipProps('weather')}
          label={
            <>
              <WeatherIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {/* One flex item, so the row gap does not split the phrase. */}
              <span>
                {/* Phones have no room for the label, so only readers get it. */}
                <span className="max-sm:sr-only">Weather: </span>
                {weather ? WEATHER_WORDS[weather.rating] : 'Unknown'}
              </span>
            </>
          }
        >
          <p className="rounded-xl border border-cc-ink/10 bg-white px-4 py-2 text-left text-sm text-cc-ink">
            {weather?.summary ?? 'The forecast is unavailable right now.'}
          </p>
        </Disclosure>
      )}
    </div>
  );
};

export default SystemStatus;
