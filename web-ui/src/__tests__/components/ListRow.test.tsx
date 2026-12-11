/** The shared list row and its ⋯ (critique C5). */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ListRow, RowGroup } from '../../components/list/ListRow';
import { RowMenu } from '../../components/list/RowMenu';

describe('ListRow', () => {
  it('renders title, subtitle, meta and amount, and the row opens by its button or a click on the row', async () => {
    const onOpen = vi.fn();
    render(<RowGroup label="Thursday 19 November" total="−$6.75"><ListRow icon={<svg />} title="Starbucks"
      subtitle="Visa" meta="Food" amount="−$6.75" onOpen={onOpen} openLabel="Open Starbucks" data-testid="row" /></RowGroup>);
    expect(screen.getByRole('heading', { level: 3, name: 'Thursday 19 November' })).toBeInTheDocument();
    // The meta has two copies (a column, and the second line at phone width); CSS shows exactly one.
    expect(document.querySelector('.fp-list-row__meta')?.textContent).toBe('Food');
    // With a subtitle beside it, the folded meta carries a real separator (no words glued together).
    expect(document.querySelector('.fp-list-row__meta-inline')?.textContent).toBe('Food · ');
    await userEvent.click(screen.getByRole('button', { name: 'Open Starbucks' }));
    await userEvent.click(screen.getByText('−$6.75', { selector: '.fp-list-row__amount' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('row').className).toContain('has-meta');
  });

  it('a click on the ⋯ does not open the row; its items act and close it; Escape returns focus', async () => {
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    render(<ul><ListRow icon={<svg />} title="Rent" amount="$1" onOpen={onOpen}
      menu={<RowMenu label="Options for Rent" items={[{ key: 'd', label: 'Delete', destructive: true, onSelect: onDelete }]} />}
    /></ul>);
    const more = screen.getByRole('button', { name: 'Options for Rent' });
    await userEvent.click(more);
    expect(onOpen).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith(more);
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    await userEvent.click(more);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(more).toHaveFocus();
  });
});
