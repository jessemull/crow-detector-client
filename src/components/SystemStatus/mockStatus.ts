/** Sample data for judging layout and wording. Nothing here is live. */

export type Light = 'ok' | 'down' | 'off';

export type StatusRow = {
  name: string;
  light: Light;
  state: string;
};

export type Weather = 'Good' | 'Fair' | 'Poor';

/** Sample forecasts. Keep place names and coordinates out of this text. */
export const FORECASTS: Record<Weather, string> = {
  Good: 'Sunny, 58°F. 5% chance of rain.',
  Fair: 'Partly cloudy, 49°F. 20% chance of rain.',
  Poor: 'Rain, 43°F. 80% chance of rain.',
};

export type Scenario = {
  weather?: Weather;
  /** Set when the Feed button should be switched off. */
  unavailable?: { label: string; message: string };
  label: string;
  light: Light;
  summary: string;
  rows: StatusRow[];
};

export type View = 'shelter' | 'feeder';

const row = (name: string, light: Light, state: string): StatusRow => ({
  name,
  light,
  state,
});

const UNKNOWN = 'Unknown';

export const SCENARIOS: Record<View, Scenario[]> = {
  shelter: [
    {
      label: 'Everything working',
      weather: 'Fair',
      light: 'ok',
      summary: 'Online',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Home Hub', 'ok', 'Connected'),
        row('Cloud', 'ok', 'Connected'),
        row('Video Upload', 'ok', 'Last clip 10:36 AM'),
      ],
    },
    {
      label: 'Camera not responding',
      weather: 'Fair',
      light: 'down',
      summary: 'Offline',
      rows: [
        row('Camera', 'down', 'Not responding'),
        row('Home Hub', 'ok', 'Connected'),
        row('Cloud', 'ok', 'Connected'),
        row('Video Upload', 'off', 'Waiting on camera'),
      ],
    },
    {
      label: 'Home Hub offline',
      weather: 'Fair',
      light: 'down',
      summary: 'Offline',
      rows: [
        row('Camera', 'off', UNKNOWN),
        row('Home Hub', 'down', 'Not checking in'),
        row('Cloud', 'ok', 'Connected'),
        row('Video Upload', 'off', UNKNOWN),
      ],
    },
    {
      label: 'Upload failing',
      weather: 'Fair',
      light: 'down',
      summary: 'New clips delayed',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Home Hub', 'ok', 'Connected'),
        row('Cloud', 'ok', 'Connected'),
        row('Video Upload', 'down', 'Last upload failed'),
      ],
    },
    {
      label: 'Cloud unreachable',
      weather: 'Fair',
      light: 'down',
      summary: 'Status unavailable',
      rows: [
        row('Camera', 'off', UNKNOWN),
        row('Home Hub', 'off', UNKNOWN),
        row('Cloud', 'down', 'Not responding'),
        row('Video Upload', 'off', UNKNOWN),
      ],
    },
  ],
  feeder: [
    {
      label: 'Closed',
      unavailable: {
        label: 'Feeder Closed',
        message: 'The feeder is inside. Check back on a dry day.',
      },
      weather: 'Poor',
      light: 'off',
      summary: 'Closed',
      rows: [
        row('Camera', 'off', 'Off'),
        row('Feed Button', 'off', 'Off'),
        row('Home Hub', 'ok', 'Connected'),
        row('Cloud', 'ok', 'Connected'),
      ],
    },
    {
      label: 'Out and ready',
      weather: 'Good',
      light: 'ok',
      summary: 'Ready to feed',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Feed Button', 'ok', 'Ready'),
        row('Home Hub', 'ok', 'Connected'),
        row('Cloud', 'ok', 'Connected'),
      ],
    },
    {
      label: 'Out, but button offline',
      unavailable: {
        label: 'Unavailable',
        message: 'Feeding is unavailable right now.',
      },
      weather: 'Fair',
      light: 'down',
      summary: 'Feeding unavailable',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Feed Button', 'down', 'Not checking in'),
        row('Home Hub', 'ok', 'Connected'),
        row('Cloud', 'ok', 'Connected'),
      ],
    },
  ],
};
