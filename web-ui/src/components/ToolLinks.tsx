import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface ToolLinkItem { to: string; title: string; line?: string; icon?: LucideIcon; testId?: string }

/**
 * A module's tools as cards you can see are buttons (Harun 2026-11-26: "action buttons or nav buttons feel like random
 * texts"; "with grey we need a better way to make those button boundaries"): each is a bordered surface with an optional
 * area-tinted icon, the title, one line and a chevron; the whole card is the link. Two columns from 640 px, one below.
 * Used by retirementPal's and investmentPal's homes; reach for it for any "go to tool" list rather than a text list.
 */
export const ToolLinks: React.FC<{ label: string; items: ToolLinkItem[]; testId?: string }> = ({ label, items, testId }) => (
  <nav className="fp-tool-links" aria-label={label} data-testid={testId}>
    {items.map(({ to, title, line, icon: Icon, testId: tid }) => (
      <Link key={to} to={to} className="fp-tool-link" data-testid={tid}>
        {Icon && <span className="fp-tool-link__icon" aria-hidden="true"><Icon size={18} strokeWidth={2} /></span>}
        <span className="fp-tool-link__text"><b>{title}</b>{line && <span>{line}</span>}</span>
        <ChevronRight className="fp-tool-link__go" size={18} aria-hidden="true" />
      </Link>
    ))}
  </nav>
);

export default ToolLinks;
