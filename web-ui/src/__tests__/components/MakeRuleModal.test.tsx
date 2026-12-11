/**
 * "Make a rule" from a transaction, a budget or a category (Harun 2026-11-21): the Rules form opens with its fields
 * filled in, and nothing is saved until the person presses save.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MakeRuleModal, ruleFromSeed } from '../../components/rules/MakeRuleModal';

vi.mock('../../services/api/categories', () => ({ categoriesApi: { getAll: vi.fn().mockResolvedValue({ categories: [
  { id: 4, name: 'Groceries', icon: 'cart', color: '#2ecc71', parent_id: null, is_system: false }] }) } }));
vi.mock('../../services/accountService', () => ({ accountService: { getAccounts: vi.fn().mockResolvedValue([]) } }));
const create = vi.hoisted(() => vi.fn());
vi.mock('../../services/api/transactionRules', async (orig) => ({ ...(await orig() as object), transactionRulesApi: { create, update: vi.fn() } }));

describe('Make a rule', () => {
  it('maps a seed onto the rule form: description match, the category to sort into', () => {
    expect(ruleFromSeed({ pattern: 'Whole Foods Market', categoryId: 4, name: 'Whole Foods Market' }))
      .toEqual({ name: 'Whole Foods Market', pattern: 'Whole Foods Market', pattern_field: 'description', auto_category_id: 4 });
  });

  it('opens the form already filled in, and writes nothing on open', async () => {
    render(<MakeRuleModal seed={{ pattern: 'Whole Foods Market', categoryId: 4, name: 'Whole Foods Market' }} onClose={() => {}} />);
    await waitFor(() => expect(screen.getAllByDisplayValue('Whole Foods Market').length).toBeGreaterThanOrEqual(1));
    expect(create).not.toHaveBeenCalled();
  });
});
