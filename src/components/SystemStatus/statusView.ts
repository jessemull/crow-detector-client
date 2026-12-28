import type {
  FeederState,
  ShelterState,
  SystemStatusData,
  SystemStatusResult,
} from '@hooks/useSystemStatus';

export type Light = 'ok' | 'down' | 'off';

export type StatusRow = { name: string; light: Light; state: string };

export type StatusView = {
  /** True until the first answer, so nothing provisional is shown. */
  pending?: boolean;
  light: Light;
  summary: string;
  rows: StatusRow[];
  weather: SystemStatusData['weather'];
  /** Set when the Feed button should be switched off. */
  unavailable?: { label: string; message: string };
};

const row = (name: string, light: Light, state: string): StatusRow => ({
  name,
  light,
  state,
});

const hub = {
  ok: row('Home Hub', 'ok', 'Connected'),
  down: row('Home Hub', 'down', 'Not checking in'),
  checking: row('Home Hub', 'off', 'Checking'),
  unknown: row('Home Hub', 'off', 'Unknown'),
};
const cloudOk = row('Cloud', 'ok', 'Connected');
const cloudDown = row('Cloud', 'down', 'Not responding');

const notReady = (
  result: Exclude<SystemStatusResult, { kind: 'ready' }>,
  names: string[]
): StatusView => {
  const loading = result.kind === 'loading';
  const state = loading ? 'Checking' : 'Unknown';
  return {
    pending: loading,
    light: loading ? 'off' : 'down',
    summary: loading ? 'Checking' : 'Status unavailable',
    weather: null,
    rows: [
      ...names.map((name) => row(name, 'off', state)),
      loading ? hub.checking : hub.unknown,
      loading ? row('Cloud', 'off', state) : cloudDown,
    ],
  };
};

const formatClipTime = (value: string, now: Date): string => {
  const date = new Date(value);
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

type Parts = Omit<StatusView, 'weather'>;

export const shelterView = (
  result: SystemStatusResult,
  now = new Date()
): StatusView => {
  if (result.kind !== 'ready') {
    const view = notReady(result, ['Camera']);
    return {
      ...view,
      rows: [
        ...view.rows,
        row(
          'Video Upload',
          'off',
          result.kind === 'loading' ? 'Checking' : 'Unknown'
        ),
      ],
    };
  }

  const { state, lastUploadAt } = result.data.shelter;
  const lastClip = lastUploadAt
    ? `Last clip ${formatClipTime(lastUploadAt, now)}`
    : 'Ready';

  const views: Record<ShelterState, Parts> = {
    checking: {
      light: 'off',
      summary: 'Checking',
      rows: [
        row('Camera', 'off', 'Checking'),
        hub.checking,
        cloudOk,
        row('Video Upload', 'off', 'Checking'),
      ],
    },
    online: {
      light: 'ok',
      summary: 'Online',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        hub.ok,
        cloudOk,
        row('Video Upload', 'ok', lastClip),
      ],
    },
    offline: {
      light: 'down',
      summary: 'Offline',
      rows: [
        row('Camera', 'off', 'Unknown'),
        hub.down,
        cloudOk,
        row('Video Upload', 'off', 'Unknown'),
      ],
    },
    'camera-down': {
      light: 'down',
      summary: 'Offline',
      rows: [
        row('Camera', 'down', 'Not responding'),
        hub.ok,
        cloudOk,
        row('Video Upload', 'off', 'Waiting on camera'),
      ],
    },
    'upload-failing': {
      light: 'down',
      summary: 'New clips delayed',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        hub.ok,
        cloudOk,
        row('Video Upload', 'down', 'Last upload failed'),
      ],
    },
  };

  return { ...views[state], weather: result.data.weather };
};

const UNAVAILABLE = {
  label: 'Unavailable',
  message: 'Feeding is unavailable right now.',
};

export const feederView = (result: SystemStatusResult): StatusView => {
  // The Feed button checks the API itself, so it is left alone until we know.
  if (result.kind !== 'ready') {
    return notReady(result, ['Camera', 'Feed Button']);
  }

  const views: Record<FeederState, Parts> = {
    checking: {
      light: 'off',
      summary: 'Checking',
      rows: [
        row('Camera', 'off', 'Checking'),
        row('Feed Button', 'off', 'Checking'),
        hub.checking,
        cloudOk,
      ],
    },
    ready: {
      light: 'ok',
      summary: 'Ready to feed',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Feed Button', 'ok', 'Ready'),
        hub.ok,
        cloudOk,
      ],
    },
    closed: {
      light: 'off',
      summary: 'Closed',
      unavailable: {
        label: 'Feeder Closed',
        message: 'The feeder is inside. Check back on a dry day.',
      },
      rows: [
        row('Camera', 'off', 'Off'),
        row('Feed Button', 'off', 'Off'),
        hub.ok,
        cloudOk,
      ],
    },
    'button-down': {
      light: 'down',
      summary: 'Feeding unavailable',
      unavailable: UNAVAILABLE,
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Feed Button', 'down', 'Not checking in'),
        hub.ok,
        cloudOk,
      ],
    },
    offline: {
      light: 'down',
      summary: 'Offline',
      unavailable: UNAVAILABLE,
      rows: [
        row('Camera', 'off', 'Unknown'),
        row('Feed Button', 'off', 'Unknown'),
        hub.down,
        cloudOk,
      ],
    },
  };

  return { ...views[result.data.feeder.state], weather: result.data.weather };
};
