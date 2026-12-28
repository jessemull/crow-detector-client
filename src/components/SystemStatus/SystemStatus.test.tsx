import { fireEvent, render, screen } from '@testing-library/react';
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
    ['Weather: Poor', 'Rain, 43°F. 80% chance of rain.'],
  ])('opens and closes the %s details', (name, detail) => {
    render(<SystemStatus status={status} />);
    const button = screen.getByRole('button', { name });

    fireEvent.focus(button);
    expect(screen.getByText(detail)).toBeVisible();

    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.getByText(detail)).not.toBeVisible();

    fireEvent.click(button);
    expect(screen.getByText(detail)).toBeVisible();
    fireEvent.blur(button);

    fireEvent.mouseEnter(button.parentElement as HTMLElement);
    expect(screen.getByText(detail)).toBeVisible();
    fireEvent.mouseLeave(button.parentElement as HTMLElement);
    expect(screen.getByText(detail)).not.toBeVisible();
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
  });
});
