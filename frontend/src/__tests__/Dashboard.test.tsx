import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Dashboard } from '../pages/Dashboard';

function renderDashboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Dashboard />
    </QueryClientProvider>
  );
}

describe('Dashboard TripPlanner validation & controls', () => {
  it('renders RouteGuard header, trip planner inputs, and forecast slider', () => {
    renderDashboard();
    expect(screen.getByText('RouteGuard')).toBeInTheDocument();
    expect(screen.getByLabelText('Origin')).toBeInTheDocument();
    expect(screen.getByLabelText('Destination')).toBeInTheDocument();
    expect(screen.getByLabelText('Load (lb)')).toHaveValue(35000);
    expect(screen.getByRole('button', { name: '25 mi' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByLabelText('Weather forecast timeline hours')).toBeDisabled();
  });

  it('validates missing origin on form submit', () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /Find Safest Routes/i }));
    expect(
      screen.getByText(/Please select a valid origin from the address suggestions/i)
    ).toBeInTheDocument();
  });
});
