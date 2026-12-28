'use client';

import { CloudRain, CloudSun, type LucideIcon, Sun } from 'lucide-react';
import React, { useId, useState } from 'react';

import {
  FORECASTS,
  type Light,
  SCENARIOS,
  type View,
  type Weather,
} from './mockStatus';

const MARKS: Record<Light, string> = {
  ok: 'rounded-full bg-emerald-500',
  down: 'rounded-full bg-red-600',
  off: 'rounded-full border-2 border-cc-ink/30',
};

const WEATHER: Record<Weather, LucideIcon> = {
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

type SystemStatusProps = {
  view: View;
  index: number;
  onIndexChange: (index: number) => void;
  /** Text for the middle of the row. */
  middle?: React.ReactNode;
};

const SystemStatus = ({
  view,
  index,
  onIndexChange,
  middle,
}: SystemStatusProps) => {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const [weatherOpen, setWeatherOpen] = useState(false);
  const forecastId = useId();
  const scenario = SCENARIOS[view][index];
  const WeatherIcon = scenario.weather ? WEATHER[scenario.weather] : null;

  return (
    <div
      className={`items-center gap-4 font-urbanist text-base font-medium tracking-[-0.32px] text-cc-ink/70 ${
        middle ? 'mb-6 grid grid-cols-3' : 'mb-6 flex justify-between'
      }`}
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
          <Mark light={scenario.light} />
          {scenario.summary}
        </button>

        {/* Top padding, not margin, so the pointer can move onto the tooltip. */}
        <div
          id={tooltipId}
          role="tooltip"
          hidden={!open}
          className="absolute left-0 top-full z-20 w-64 pt-2"
        >
          <ul className="rounded-xl border border-cc-ink/10 bg-white px-4 py-2 text-left text-sm text-cc-ink">
            {scenario.rows.map((item) => (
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

      {scenario.weather && WeatherIcon ? (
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
            Weather: {scenario.weather}
          </button>

          <div
            id={forecastId}
            role="tooltip"
            hidden={!weatherOpen}
            className="absolute right-0 top-full z-20 w-64 pt-2"
          >
            <p className="rounded-xl border border-cc-ink/10 bg-white px-4 py-2 text-left text-sm text-cc-ink">
              {FORECASTS[scenario.weather]}
            </p>
          </div>
        </div>
      ) : null}

      {/* Mock control only, kept out of the page flow so it does not affect layout. */}
      <label className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full bg-cc-ink px-3 py-1.5 text-xs text-white">
        Preview
        <select
          className="rounded bg-cc-ink text-white"
          value={index}
          onChange={(event) => onIndexChange(Number(event.target.value))}
        >
          {SCENARIOS[view].map((option, position) => (
            <option key={option.label} value={position}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
};

export default SystemStatus;
