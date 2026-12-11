/** Audit X-06 (2026-11-19): a page whose layout is known loads into placeholder blocks, read out once. */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageSkeleton } from '../../components/PageSkeleton';

describe('PageSkeleton', () => {
  it('says the page loading line once and hides the blocks from screen readers', () => {
    const { container } = render(<PageSkeleton variant="list" label="Loading your transactions..." />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Loading your transactions...')).toBeInTheDocument();
    expect(container.querySelectorAll('.mk-skeleton').length).toBeGreaterThan(8);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('draws tiles for the dashboard and bars for budgets', () => {
    const a = render(<PageSkeleton variant="dashboard" label="x" />);
    const dashboard = a.container.querySelectorAll('.mk-skeleton').length;
    a.unmount();
    const b = render(<PageSkeleton variant="budgets" label="x" bare />);
    expect(dashboard).toBeGreaterThan(10);
    expect(b.container.querySelectorAll('.mk-skeleton').length).toBeGreaterThan(10);
  });
});
