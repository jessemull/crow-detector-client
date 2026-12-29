import type {
  FeederState,
  ShelterState,
  SystemStatusResult,
} from '@hooks/useSystemStatus';

import { feederView, shelterView } from './statusView';

const ready = (
  shelter: ShelterState,
  feeder: FeederState,
  lastUploadAt: string | null = null
): SystemStatusResult => ({
  kind: 'ready',
  data: {
    shelter: { state: shelter, lastUploadAt },
    feeder: { state: feeder },
    weather: null,
  },
});

describe('statusView', () => {
  it.each([
    ['checking', 'Checking'],
    ['online', 'Online'],
    ['offline', 'Offline'],
    ['camera-down', 'Offline'],
    ['upload-failing', 'New clips delayed'],
  ] as const)('summarizes a %s shelter', (state, summary) => {
    expect(shelterView(ready(state, 'ready')).summary).toBe(summary);
  });

  it.each([
    ['checking', 'Checking', 'Checking…'],
    ['ready', 'Ready to feed', undefined],
    ['closed', 'Closed', 'Feeder Closed'],
    ['button-down', 'Feeding unavailable', 'Unavailable'],
    ['offline', 'Offline', 'Unavailable'],
  ] as const)('summarizes a %s feeder', (state, summary, button) => {
    const view = feederView(ready('online', state));

    expect(view.summary).toBe(summary);
    expect(view.unavailable?.label).toBe(button);
  });

  it('shows the time of a clip from today and the date of an older one', () => {
    const now = new Date(2026, 11, 28, 12, 0);
    const clip = (date: Date) =>
      shelterView(ready('online', 'ready', date.toISOString()), now).rows[3]
        .state;

    expect(clip(new Date(2026, 11, 28, 10, 36))).toBe('Last clip 10:36 AM');
    expect(clip(new Date(2026, 11, 27, 10, 36))).toBe('Last clip Dec 27');
    expect(clip(new Date(2025, 11, 27, 10, 36))).toBe('Last clip Dec 27, 2025');
  });

  it('separates still loading from an unreachable API', () => {
    expect(shelterView({ kind: 'loading' }).summary).toBe('Checking');
    expect(shelterView({ kind: 'unavailable' }).summary).toBe(
      'Status unavailable'
    );
    expect(feederView({ kind: 'loading' }).unavailable).toBeUndefined();
    expect(feederView({ kind: 'unavailable' }).unavailable?.label).toBe(
      'Unavailable'
    );
  });

  it('waits for the Feed button, then agrees with it', () => {
    const result = ready('online', 'ready');

    expect(feederView(result, null).pending).toBe(true);
    expect(feederView(result, false).summary).toBe('Feeding unavailable');
    expect(feederView(result, true).summary).toBe('Ready to feed');
    expect(feederView(ready('online', 'closed'), false).summary).toBe('Closed');
  });

  it('explains a closed feeder without guessing at the cause', () => {
    expect(feederView(ready('online', 'closed')).unavailable?.message).toBe(
      'The feeder is closed right now.'
    );
  });

  it('passes the weather through and marks a silent hub as down', () => {
    const weather = { rating: 'Good', summary: 'Clear.' } as const;
    const view = shelterView({
      kind: 'ready',
      data: {
        shelter: { state: 'offline', lastUploadAt: null },
        feeder: { state: 'offline' },
        weather,
      },
    });

    expect(view.weather).toEqual(weather);
    expect(view.rows[1]).toEqual({
      name: 'Home Hub',
      light: 'down',
      state: 'Not checking in',
    });
  });
});
