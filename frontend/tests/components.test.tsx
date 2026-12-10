import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState, ErrorState, StatusBadge } from '../src/components/shared/StateViews';

describe('DevTrack UI Components', () => {
  it('renders StatusBadge with formatted label', () => {
    render(<StatusBadge value="UNDER_REVIEW" />);
    expect(screen.getByText(/under review/i)).toBeInTheDocument();
  });

  it('renders EmptyState with title and description', () => {
    render(<EmptyState title="No tasks" description="Assign tasks to begin." />);
    expect(screen.getByText('No tasks')).toBeInTheDocument();
    expect(screen.getByText('Assign tasks to begin.')).toBeInTheDocument();
  });

  it('renders ErrorState message', () => {
    render(<ErrorState message="Unauthorized access" />);
    expect(screen.getByText('Unauthorized access')).toBeInTheDocument();
  });
});
