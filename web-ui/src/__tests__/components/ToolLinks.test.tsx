/** Tool links read as buttons, not text (Harun 2026-11-26: "action buttons or nav buttons feel like random texts"). */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Calculator } from 'lucide-react';
import { ToolLinks } from '../../components/ToolLinks';

describe('ToolLinks', () => {
  it('draws each tool as one bordered card link with an icon, its line and a chevron', () => {
    render(<MemoryRouter><ToolLinks label="Tools" items={[
      { to: '/a', title: 'Is it enough?', line: 'The plan', icon: Calculator },
      { to: '/b', title: 'Compare', line: 'Tax now or later' },
    ]} /></MemoryRouter>);
    const nav = screen.getByRole('navigation', { name: 'Tools' });
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/a');
    expect(links[0]).toHaveClass('fp-tool-link');
    expect(links[0]).toHaveAccessibleName(/Is it enough\?.*The plan/);
    expect(links[0].querySelector('.fp-tool-link__icon svg')).not.toBeNull();
    expect(links[0].querySelector('.fp-tool-link__go')).not.toBeNull();
    expect(links[1].querySelector('.fp-tool-link__icon')).toBeNull();
    expect(nav).toHaveClass('fp-tool-links');
  });
});
