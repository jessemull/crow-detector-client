import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import React from 'react';

import SystemStatus from './SystemStatus';
import { feederView } from './statusView';

const status = feederView({
  kind: 'ready',
  data: {
    shelter: { state: 'online', lastUploadAt: null },
    feeder: { state: 'closed' },
    weather: { rating: 'Poor', summary: 'Rain, 43°F. 80% chance of rain.' },
  },
});

expect.extend(toHaveNoViolations);

describe('SystemStatus', () => {
  it.each([
    ['Closed', 'Feed Button'],
    ['Weather: Rainy', 'Rain, 43°F. 80% chance of rain.'],
  ])('opens and closes the %s details', async (name, detail) => {
    const user = userEvent.setup();
    render(<SystemStatus status={status} />);
    const button = screen.getByRole('button', { name });

    await user.tab();
    if (document.activeElement !== button) {
      await user.tab();
    }
    expect(screen.getByText(detail)).toBeVisible();

    await user.keyboard('{Escape}');
    expect(screen.getByText(detail)).not.toBeVisible();

    await user.click(button);
    expect(screen.getByText(detail)).toBeVisible();
    await user.tab();
    await user.unhover(button);

    await user.hover(button);
    expect(screen.getByText(detail)).toBeVisible();
    await user.unhover(button);
    expect(screen.getByText(detail)).not.toBeVisible();
  });

  it('closes a hovered tooltip on Escape and shows one at a time', async () => {
    const user = userEvent.setup();
    render(<SystemStatus status={status} />);
    const summary = screen.getByRole('button', { name: 'Closed' });
    const weather = screen.getByRole('button', { name: 'Weather: Rainy' });

    await user.hover(summary);
    await user.keyboard('{Escape}');
    expect(screen.getByText('Feed Button')).not.toBeVisible();

    fireEvent.focus(summary);
    fireEvent.mouseEnter(weather.parentElement as HTMLElement);
    expect(screen.getByText('Feed Button')).not.toBeVisible();
    expect(screen.getByText(/80% chance/)).toBeVisible();
  });

  it('holds the weather place when there is no forecast', () => {
    render(<SystemStatus status={feederView({ kind: 'unavailable' })} />);
    const button = screen.getByRole('button', { name: 'Weather: Unknown' });

    fireEvent.focus(button);

    expect(
      screen.getByText('The forecast is unavailable right now.')
    ).toBeVisible();
  });

  it('keeps the same live region when the answer arrives', () => {
    const { rerender } = render(
      <SystemStatus
        status={feederView({ kind: 'loading' })}
        middle="Loading visits…"
      />
    );
    const region = screen.getByText('Loading visits…');

    rerender(<SystemStatus status={status} middle="3 visits" />);

    expect(screen.getByText('3 visits')).toBe(region);
  });

  it.each([undefined, '3 visits'])(
    'shows plain placeholders until the first answer arrives',
    (middle) => {
      render(
        <SystemStatus
          status={feederView({ kind: 'loading' })}
          middle={middle}
        />
      );

      expect(screen.getByTestId('status-placeholder')).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    }
  );

  it('has no accessibility violations', async () => {
    const { container } = render(
      <SystemStatus status={status} middle="3 visits" />
    );

    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole('button', { name: 'Closed' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
