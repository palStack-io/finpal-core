/**
 * Onboarding after the core catch-up (Task 13): the real Everest behind the card, four steps, and no emoji anywhere.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../services/api';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../contexts/ToastContext';
import { EVEREST } from '../../utils/everestRoute';
import { Onboarding } from '../../pages/Onboarding';

const EMOJI = /\p{Extended_Pictographic}/u;

/* The two reads onboarding makes on mount, in their real envelopes (onboardingService.ts, currencyService.ts). */
// MSW in Node intercepts http/https, not the XHR adapter jsdom uses.
beforeAll(() => { api.defaults.adapter = 'http'; });

beforeEach(() => {
  server.use(
    http.get('*/api/v1/modules/catalog', () => HttpResponse.json({
      success: true,
      modules: [],
      data: { heading: 'Your money stays in your finPal.', lines: ['finPal has no analytics.'], operator_note: 'finPal is open source.' },
      orientation: {
        welcome: { heading: 'Welcome', lines: ['Every goal is a mountain.'] },
        mountains: { heading: 'Mountains', lines: ['A goal is a peak.'], examples: [] },
        game: { heading: 'The climb', panels: [], promises: [] },
        modules: { heading: 'Modules', lines: [] },
        base_camp: { heading: 'Base camp', lines: [] },
      },
      first_acts: [],
      first_visit: {},
    })),
    http.get('*/api/v1/currencies/', () => HttpResponse.json({
      success: true, currencies: [{ code: 'USD', name: 'US Dollar', symbol: '$' }],
    })),
  );
});

describe('Onboarding', () => {
  it('draws the real Everest and its South Col route behind the card, never an invented triangle', async () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><ToastProvider><Onboarding /></ToastProvider></MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText('Welcome to finPal');
    // The orientation copy is the server's; wait for it so no read is still in flight when the test ends.
    await screen.findByText('Every goal is a mountain.');
    const scene = container.querySelector('[data-onboarding-art="ridge-scene"]');
    expect(scene).not.toBeNull();
    const bodies = [...scene!.querySelectorAll('path')].map((p) => p.getAttribute('d'));
    expect(bodies).toContain(EVEREST.body);
    expect(scene!.querySelectorAll('circle').length).toBeGreaterThan(3);   // stars and the three camps
    expect(container.textContent).toContain('Four short steps.');
    expect(container.textContent).not.toMatch(EMOJI);
    expect(container.textContent).not.toMatch(/NaN|undefined/);
  });
});
