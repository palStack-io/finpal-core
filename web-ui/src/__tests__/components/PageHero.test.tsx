/**
 * PageHero, the one hero for every page (design brief "The page hero", 2026-11-20). Its props are the contract
 * Budgets C (#167) builds on: title (the page's one h1), pill, answer, and action OR art.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MotionKitProvider } from '../../motion';
import { PageHero } from '../../components/PageHero';

describe('PageHero', () => {
  it('renders the title as the one h1 and names the section by it', () => {
    const { container } = render(<PageHero title="Budgets" titleId="hero-t" pill="November so far" answer={<p>$420 left</p>} />);
    const h1 = screen.getByRole('heading', { level: 1, name: 'Budgets' });
    expect(h1.id).toBe('hero-t');
    expect(container.querySelector('section')!.getAttribute('aria-labelledby')).toBe('hero-t');
    expect(screen.getByTestId('page-hero-pill').textContent).toBe('November so far');
    expect(screen.getByText('$420 left')).toBeInTheDocument();
  });

  it('draws the action when there is no art', () => {
    const { container } = render(<PageHero title="Goals" action={<button type="button">New goal</button>} />);
    expect(screen.getByRole('button', { name: 'New goal' })).toBeInTheDocument();
    expect(container.querySelector('.fp-page-hero__action')).not.toBeNull();
    expect(container.querySelector('.fp-page-hero--art')).toBeNull();
  });

  it('art wins over an action: one or the other, never both', () => {
    const { container } = render(<PageHero title="Dashboard" action={<button type="button">Act</button>}
      art={<svg data-testid="art" />} />);
    expect(screen.getByTestId('art')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Act' })).toBeNull();
    expect(container.querySelector('.fp-page-hero--art')).not.toBeNull();
  });

  it('carries a quiet ridgeline by default, hidden from assistive tech, beside the action', () => {
    const { container } = render(<PageHero title="Transactions" ridge="transactions"
      action={<button type="button">Add</button>} />);
    const ridge = screen.getByTestId('hero-ridge');
    expect(ridge.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
    expect(container.querySelector('.fp-page-hero--ridge')).not.toBeNull();
    // The answer keeps the full width: the ridge is a backdrop, not the art slot.
    expect(container.querySelector('.fp-page-hero--art')).toBeNull();
  });

  it('draws no ridge when the page brings its own art, or opts out', () => {
    render(<PageHero title="Dashboard" art={<svg data-testid="art" />} />);
    expect(screen.queryByTestId('hero-ridge')).toBeNull();
    render(<PageHero title="Plain" ridge={false} />);
    expect(screen.queryByTestId('hero-ridge')).toBeNull();
  });

  it('passes data-testid through', () => {
    render(<PageHero title="X" data-testid="my-hero" />);
    expect(screen.getByTestId('my-hero').tagName).toBe('SECTION');
  });
});

describe('PageHero under reduced motion', () => {
  it('is at rest: no opacity or transform to animate from', () => {
    // Core reads reduced motion from the kit's provider (the device setting), so the test hands it in directly.
    render(<MotionKitProvider reduced><PageHero title="Calm" data-testid="calm" /></MotionKitProvider>);
    const el = screen.getByTestId('calm');
    expect(el.style.opacity === '' || el.style.opacity === '1').toBe(true);
    expect(el.style.transform === '' || el.style.transform === 'none').toBe(true);
  });
});
