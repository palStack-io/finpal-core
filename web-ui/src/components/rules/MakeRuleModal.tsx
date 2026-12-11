import React, { useEffect, useState } from 'react';
import { Modal } from '../Modal';
import { RuleForm } from '../TransactionRules';
import { categoriesApi, type Category } from '../../services/api/categories';
import { accountService, type Account } from '../../services/accountService';
import type { CreateRuleData } from '../../services/api/transactionRules';

/**
 * "Make a rule", from anywhere (Harun 2026-11-21: on the Budgets, Categories and Transactions edit screens, and offered
 * after an edit): the Rules page's own form in a dialog, opened with its fields filled in. Nothing is saved until the
 * person presses the form's save; the form's own validation and server write are unchanged.
 */
export interface RuleSeed { pattern?: string; categoryId?: number | null; name?: string }

export function ruleFromSeed(seed: RuleSeed): Partial<CreateRuleData> {
  return {
    name: seed.name ?? '',
    pattern: seed.pattern ?? '',
    pattern_field: 'description',
    auto_category_id: seed.categoryId ?? undefined,
  };
}

export const MakeRuleModal: React.FC<{ seed: RuleSeed | null; onClose: () => void; onSaved?: () => void }> = ({ seed, onClose, onSaved }) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);

  useEffect(() => {
    if (!seed) return;
    let live = true;
    Promise.all([
      categoriesApi.getAll().catch(() => ({ categories: [] as Category[] })),
      accountService.getAccounts().catch(() => [] as Account[]),
    ]).then(([c, a]) => { if (live) { setCategories(c.categories || []); setAccounts(a || []); } });
    return () => { live = false; };
  }, [seed]);

  return (
    <Modal isOpen={seed !== null} onClose={onClose} title={'Make a rule'} maxWidth="700px">
      {seed && (
        <RuleForm initial={ruleFromSeed(seed)} categories={categories} accounts={accounts}
          onSuccess={() => { onSaved?.(); onClose(); }} onCancel={onClose} />
      )}
    </Modal>
  );
};

export default MakeRuleModal;
