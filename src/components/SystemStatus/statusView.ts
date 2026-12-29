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

const HUB = {
  ok: row('Home Hub', 'ok', 'Connected'),
  down: row('Home Hub', 'down', 'Not checking in'),
  checking: row('Home Hub', 'off', 'Checking'),
  unknown: row('Home Hub', 'off', 'Unknown'),
};
const CLOUD_OK = row('Cloud', 'ok', 'Connected');
const CLOUD_DOWN = row('Cloud', 'down', 'Not responding');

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
      loading ? HUB.checking : HUB.unknown,
      loading ? row('Cloud', 'off', state) : CLOUD_DOWN,
    ],
  };
};

const formatClipTime = (value: string, now: Date): string => {
  const date = new Date(value);
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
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
        HUB.checking,
        CLOUD_OK,
        row('Video Upload', 'off', 'Checking'),
      ],
    },
    online: {
      light: 'ok',
      summary: 'Online',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        HUB.ok,
        CLOUD_OK,
        row('Video Upload', 'ok', lastClip),
      ],
    },
    offline: {
      light: 'down',
      summary: 'Offline',
      rows: [
        row('Camera', 'off', 'Unknown'),
        HUB.down,
        CLOUD_OK,
        row('Video Upload', 'off', 'Unknown'),
      ],
    },
    'camera-down': {
      light: 'down',
      summary: 'Offline',
      rows: [
        row('Camera', 'down', 'Not responding'),
        HUB.ok,
        CLOUD_OK,
        row('Video Upload', 'off', 'Waiting on camera'),
      ],
    },
    'upload-failing': {
      light: 'down',
      summary: 'New clips delayed',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        HUB.ok,
        CLOUD_OK,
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

const CHECKING = { label: 'Checking…', message: 'Checking the feeder…' };

/**
 * `buttonReady` is what the Feed button learned for itself: null until it
 * knows, false when it cannot feed whatever the status says.
 */
export const feederView = (
  result: SystemStatusResult,
  buttonReady: boolean | null = true
): StatusView => {
  if (result.kind !== 'ready') {
    const view = notReady(result, ['Camera', 'Feed Button']);
    return result.kind === 'loading'
      ? view
      : { ...view, unavailable: UNAVAILABLE };
  }

  const views: Record<FeederState, Parts> = {
    checking: {
      light: 'off',
      summary: 'Checking',
      unavailable: CHECKING,
      rows: [
        row('Camera', 'off', 'Checking'),
        row('Feed Button', 'off', 'Checking'),
        HUB.checking,
        CLOUD_OK,
      ],
    },
    ready: {
      light: 'ok',
      summary: 'Ready to feed',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Feed Button', 'ok', 'Ready'),
        HUB.ok,
        CLOUD_OK,
      ],
    },
    closed: {
      light: 'off',
      summary: 'Closed',
      unavailable: {
        label: 'Feeder Closed',
        message: 'The feeder is closed right now.',
      },
      rows: [
        row('Camera', 'off', 'Off'),
        row('Feed Button', 'off', 'Off'),
        HUB.ok,
        CLOUD_OK,
      ],
    },
    'button-down': {
      light: 'down',
      summary: 'Feeding unavailable',
      unavailable: UNAVAILABLE,
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Feed Button', 'down', 'Not checking in'),
        HUB.ok,
        CLOUD_OK,
      ],
    },
    offline: {
      light: 'down',
      summary: 'Offline',
      unavailable: UNAVAILABLE,
      rows: [
        row('Camera', 'off', 'Unknown'),
        row('Feed Button', 'off', 'Unknown'),
        HUB.down,
        CLOUD_OK,
      ],
    },
  };

  const { state } = result.data.feeder;
  const view = { ...views[state], weather: result.data.weather };

  if (buttonReady === null) {
    return { ...view, pending: true };
  }
  if (!buttonReady && state === 'ready') {
    return {
      ...view,
      light: 'down',
      summary: 'Feeding unavailable',
      rows: [
        row('Camera', 'ok', 'Streaming'),
        row('Feed Button', 'down', 'Unavailable'),
        HUB.ok,
        CLOUD_OK,
      ],
    };
  }
  return view;
};
