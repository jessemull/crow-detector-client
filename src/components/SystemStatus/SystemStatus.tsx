'use client';

import { Cloud, CloudRain, CloudSun, type LucideIcon, Sun } from 'lucide-react';
import React, { useId, useState } from 'react';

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

const Mark = ({ light }: { light: Light }) => (
  <span
    aria-hidden="true"
    className={`inline-block h-2 w-2 shrink-0 ${MARKS[light]}`}
  />
);

/** Holds the row with plain wording until the first answer arrives. */
const StatusPlaceholder = ({ withMiddle }: { withMiddle: boolean }) => (
  <div
    data-testid="status-placeholder"
    className={`mb-8 items-center gap-4 font-urbanist text-base font-medium tracking-[-0.32px] text-cc-ink/70 ${
      withMiddle ? 'grid grid-cols-3' : 'flex justify-between'
    }`}
  >
    <p className="flex items-center gap-2 justify-self-start">
      <Mark light="off" />
      Checking…
    </p>
    {withMiddle ? <p className="text-center">Loading visits…</p> : null}
    <p className="flex items-center gap-2 justify-self-end">
      <Cloud aria-hidden="true" className="h-4 w-4" />
      Weather…
    </p>
  </div>
);

type SystemStatusProps = {
  status: StatusView;
  /** Text for the middle of the row. */
  middle?: React.ReactNode;
};

const SystemStatus = ({ status, middle }: SystemStatusProps) => {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const [weatherOpen, setWeatherOpen] = useState(false);
  const forecastId = useId();
  const { weather } = status;
  const WeatherIcon = weather ? WEATHER[weather.rating] : null;

  if (status.pending) {
    return <StatusPlaceholder withMiddle={Boolean(middle)} />;
  }

  return (
    <div
      className={`items-center gap-4 font-urbanist text-base font-medium tracking-[-0.32px] text-cc-ink/70 ${
        middle ? 'grid grid-cols-3' : 'flex justify-between'
      } content-fade-in mb-8`}
    >
      <div
        className="relative justify-self-start"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
      >
        <button
          type="button"
          aria-describedby={tooltipId}
          // Click and focus cover touch screens and keyboards, which cannot hover.
          onClick={() => setOpen(true)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
          className="flex cursor-default items-center gap-2"
        >
          <Mark light={status.light} />
          {status.summary}
        </button>

        {/* Top padding, not margin, so the pointer can move onto the tooltip. */}
        <div
          id={tooltipId}
          role="tooltip"
          hidden={!open}
          className="absolute left-0 top-full z-20 w-64 pt-2"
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
        </div>
      </div>

      {middle ? (
        <p className="text-center" aria-live="polite">
          {middle}
        </p>
      ) : null}

      {weather && WeatherIcon ? (
        <div
          className="relative justify-self-end"
          onMouseEnter={() => setWeatherOpen(true)}
          onMouseLeave={() => setWeatherOpen(false)}
        >
          <button
            type="button"
            aria-describedby={forecastId}
            onClick={() => setWeatherOpen(true)}
            onFocus={() => setWeatherOpen(true)}
            onBlur={() => setWeatherOpen(false)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setWeatherOpen(false);
              }
            }}
            className="flex cursor-default items-center gap-2"
          >
            <WeatherIcon aria-hidden="true" className="h-4 w-4" />
            Weather: {weather.rating}
          </button>

          <div
            id={forecastId}
            role="tooltip"
            hidden={!weatherOpen}
            className="absolute right-0 top-full z-20 w-64 pt-2"
          >
            <p className="rounded-xl border border-cc-ink/10 bg-white px-4 py-2 text-left text-sm text-cc-ink">
              {weather.summary}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default SystemStatus;
