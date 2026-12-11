import React from 'react';
import { Landmark, Plus } from 'lucide-react';
import { Modal } from '../Modal';
import { useAuthStore } from '../../store/authStore';

/**
 * The first question when adding an account: from a bank, or by hand.
 *
 * *** BOTH PATHS ARE FIRST-CLASS. *** Cash, a pension nobody aggregates and a
 * partner's account you track but do not own are permanent manual cases, so
 * manual is not the fallback for a bank that is unsupported. And a bank link
 * is not offered as a button that then fails: when the server has SimpleFin
 * switched off the card says so and is disabled.
 *
 * Core links a bank through SimpleFin Bridge only (Settings > Integrations, `SimpleFinSettings`); hosted finPal's
 * other providers are not part of core.
 *
 * Ported from finpal-premium f42f57a: web-ui/src/components/accounts/AddAccountChooser.tsx (SimpleFin and manual only).
 */
interface Props {
  isOpen: boolean;
  onClose: () => void;
  onBank: () => void;
  onManual: () => void;
}

const card: React.CSSProperties = {
  display: 'flex', alignItems: 'flex-start', gap: '16px', width: '100%', textAlign: 'left',
  padding: '20px', borderRadius: '12px', cursor: 'pointer',
  background: 'var(--bg-card)',
  border: '1px solid var(--border-light)', color: 'var(--text-primary)',
};

export const AddAccountChooser: React.FC<Props> = ({ isOpen, onClose, onBank, onManual }) => {
  const { features } = useAuthStore();
  // Same reading as `BankSyncCallout`: only an explicit `false` from the server means SimpleFin is off.
  const bankDisabled = features?.simplefin === false;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add an account" maxWidth="520px">
      <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
        How do you want to add it?
      </p>
      <div style={{ display: 'grid', gap: '12px' }}>
        <button
          type="button"
          onClick={onBank}
          disabled={bankDisabled}
          style={{ ...card, opacity: bankDisabled ? 0.55 : 1, cursor: bankDisabled ? 'not-allowed' : 'pointer' }}
        >
          <Landmark size={28} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--brand-main-green)' }} />
          <span>
            <strong style={{ display: 'block', fontSize: '1rem' }}>
              Connect your bank
            </strong>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              {bankDisabled
                ? 'Bank connections are not switched on for this server.'
                : 'Link it through SimpleFin Bridge, read-only. Balances and transactions stay up to date.'}
            </span>
          </span>
        </button>
        <button type="button" onClick={onManual} style={card}>
          <Plus size={28} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--brand-main-green)' }} />
          <span>
            <strong style={{ display: 'block', fontSize: '1rem' }}>
              Add it manually
            </strong>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              Type in an account yourself: cash, a pension, or anything a bank link cannot see.
            </span>
          </span>
        </button>
      </div>
    </Modal>
  );
};
