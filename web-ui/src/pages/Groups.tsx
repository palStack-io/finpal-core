import { Data } from '../components/common/Data';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Users, ChevronRight, X, Search, Mail } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { groupsApi, type Group, type GroupSettlement } from '../services/api/groups';
import { SlidePanel } from '../components/SlidePanel';
import { apiErrorMessage } from '../utils/apiError';
import { formatMoney } from '../styles/money';
import { PageHero } from '../components/PageHero';
import { PageToolbar } from '../components/PageToolbar';
import { Surface } from '../components/common/Surface';
import { ListRow } from '../components/list/ListRow';
import { PageSkeleton } from '../components/PageSkeleton';
import { Swap } from '../motion';

interface GroupFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

const GroupForm: React.FC<GroupFormProps> = ({ onSuccess, onCancel }) => {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    memberEmails: [''],
    default_split_method: 'equal' as 'equal' | 'percentage' | 'custom',
    auto_include_all: true
  });
  const [customSplitValues, setCustomSplitValues] = useState<{ [email: string]: string }>({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleAddEmail = () => {
    setFormData(prev => ({
      ...prev,
      memberEmails: [...prev.memberEmails, '']
    }));
  };

  const handleRemoveEmail = (index: number) => {
    setFormData(prev => ({
      ...prev,
      memberEmails: prev.memberEmails.filter((_, i) => i !== index)
    }));
  };

  const handleEmailChange = (index: number, value: string) => {
    setFormData(prev => ({
      ...prev,
      memberEmails: prev.memberEmails.map((email, i) => i === index ? value : email)
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formData.name.trim()) {
      setError('Please enter a group name');
      return;
    }

    // Validate percentage splits if percentage method is selected
    if (formData.default_split_method === 'percentage') {
      const validEmails = formData.memberEmails.filter(email => email.trim());
      const totalPercentage = validEmails.reduce((sum, email) => {
        const value = parseFloat(customSplitValues[email] || '0');
        return sum + value;
      }, 0);

      if (validEmails.length > 0 && totalPercentage > 0 && Math.abs(totalPercentage - 100) > 0.01) {
        setError('Percentage splits must add up to 100%');
        return;
      }
    }

    try {
      const validEmails = formData.memberEmails.filter(email => email.trim());

      // Build default_split_values based on split method
      let defaultSplitValues = undefined;
      if (formData.default_split_method !== 'equal' && validEmails.length > 0) {
        const hasValues = Object.keys(customSplitValues).some(email =>
          customSplitValues[email] && parseFloat(customSplitValues[email]) > 0
        );

        if (hasValues) {
          defaultSplitValues = {};
          validEmails.forEach(email => {
            if (customSplitValues[email] && parseFloat(customSplitValues[email]) > 0) {
              defaultSplitValues[email] = parseFloat(customSplitValues[email]);
            }
          });
        }
      }

      await groupsApi.create({
        name: formData.name,
        description: formData.description || undefined,
        member_ids: validEmails.length > 0 ? validEmails.map(email => parseInt(email)) : undefined,
        default_split_method: formData.default_split_method,
        auto_include_all: formData.auto_include_all,
        default_split_values: defaultSplitValues
      });

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
      }, 1000);
    } catch (err: any) {
      setError(apiErrorMessage(err, 'We couldn\'t create that group. Try again in a moment.'));
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ padding: '24px' }}>
      {/* No heading here: the SlidePanel around this form already titles it (modal audit 2026-11-18, M-05). */}

      {error && (
        <div style={{
          padding: '12px',
          background: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '8px',
          color: 'var(--re-ink)',
          marginBottom: '16px',
          fontSize: '14px'
        }}>
          {error}
        </div>
      )}

      {success && (
        <div style={{
          padding: '12px',
          background: 'rgba(34, 197, 94, 0.1)',
          border: '1px solid rgba(34, 197, 94, 0.3)',
          borderRadius: '8px',
          color: 'var(--brand-green-glow)',
          marginBottom: '16px',
          fontSize: '14px'
        }}>
          {'Group created.'}
        </div>
      )}

      <div style={{ marginBottom: '20px' }}>
        <label style={fieldLabelStyle}>
          {'Group Name *'}
        </label>
        <input
          type="text"
          name="name"
          value={formData.name}
          onChange={handleChange}
          placeholder={'e.g., Roommates, Trip to Paris, Dinner Club'}
          required
          style={{
            width: '100%',
            padding: '12px',
            background: 'var(--input-bg)',
            border: '1px solid var(--border-light)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            fontSize: '14px',
            outline: 'none'
          }}
        />
      </div>

      <div style={{ marginBottom: '24px' }}>
        <label style={fieldLabelStyle}>
          {'Description (optional)'}
        </label>
        <textarea
          name="description"
          value={formData.description}
          onChange={handleChange}
          placeholder={'Add details about this group...'}
          rows={3}
          style={{
            width: '100%',
            padding: '12px',
            background: 'var(--input-bg)',
            border: '1px solid var(--border-light)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            fontSize: '14px',
            outline: 'none',
            resize: 'vertical'
          }}
        />
      </div>

      <div style={{ marginBottom: '24px' }}>
        <label style={fieldLabelStyle}>
          {'Default Split Method'}
        </label>
        <p style={tinyMetaStyle}>
          {'How should expenses be split by default in this group?'}
        </p>
        <select
          name="default_split_method"
          value={formData.default_split_method}
          onChange={(e) => setFormData(prev => ({ ...prev, default_split_method: e.target.value as any }))}
          style={{
            width: '100%',
            padding: '12px',
            // Room for the chevron, and backgroundColor (not the shorthand) so the chevron stays drawn.
            paddingRight: '38px',
            backgroundColor: 'var(--input-bg)',
            border: '1px solid var(--border-light)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            fontSize: '14px',
            outline: 'none',
            cursor: 'pointer'
          }}
        >
          <option value="equal" style={secondaryBgStyle}>{'Equal - Split evenly among all members'}</option>
          <option value="percentage" style={secondaryBgStyle}>{'Percentage - Split by percentage'}</option>
          <option value="custom" style={secondaryBgStyle}>{'Custom - Specify amounts per person'}</option>
        </select>

        {/* Custom Split Values */}
        {formData.default_split_method === 'custom' && (
          <div style={{ marginTop: '16px', padding: '16px', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: '8px' }}>
            <p style={{ color: '#93c5fd', fontSize: '14px', marginBottom: '12px', fontWeight: '500' }}>
              {'💡 Specify default custom amounts for each member (optional)'}
            </p>
            {formData.memberEmails.filter(email => email.trim()).map((email, index) => (
              <div key={index} style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                <span style={truncatedTextStyle}>
                  {email || `Member ${index + 1}`}
                </span>
                <input
                  type="number"
                  placeholder={'Amount'}
                  step="0.01"
                  min="0"
                  value={customSplitValues[email] || ''}
                  onChange={(e) => setCustomSplitValues(prev => ({ ...prev, [email]: e.target.value }))}
                  style={{
                    width: '120px',
                    padding: '8px 12px',
                    background: 'var(--input-bg)',
                    border: '1px solid var(--border-light)',
                    borderRadius: '6px',
                    color: 'var(--text-primary)',
                    fontSize: '14px',
                    outline: 'none'
                  }}
                />
              </div>
            ))}
            {formData.memberEmails.filter(email => email.trim()).length === 0 && (
              <p style={italicMutedStyle}>
                {'Add members above to specify custom split amounts'}
              </p>
            )}
          </div>
        )}

        {/* Percentage Split Values */}
        {formData.default_split_method === 'percentage' && (
          <div style={{ marginTop: '16px', padding: '16px', background: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.2)', borderRadius: '8px' }}>
            <p style={{ color: '#c4b5fd', fontSize: '14px', marginBottom: '12px', fontWeight: '500' }}>
              {'💡 Specify default percentage split for each member (optional)'}
            </p>
            {formData.memberEmails.filter(email => email.trim()).map((email, index) => (
              <div key={index} style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                <span style={truncatedTextStyle}>
                  {email || `Member ${index + 1}`}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <input
                    type="number"
                    placeholder="50"
                    step="0.1"
                    min="0"
                    max="100"
                    value={customSplitValues[email] || ''}
                    onChange={(e) => setCustomSplitValues(prev => ({ ...prev, [email]: e.target.value }))}
                    style={{
                      width: '80px',
                      padding: '8px 12px',
                      background: 'var(--input-bg)',
                      border: '1px solid var(--border-light)',
                      borderRadius: '6px',
                      color: 'var(--text-primary)',
                      fontSize: '14px',
                      outline: 'none'
                    }}
                  />
                  <span style={smallMetaStyle}>%</span>
                </div>
              </div>
            ))}
            {formData.memberEmails.filter(email => email.trim()).length === 0 && (
              <p style={italicMutedStyle}>
                {'Add members above to specify percentage splits'}
              </p>
            )}
          </div>
        )}

      </div>

      <div style={{ marginBottom: '24px' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={formData.auto_include_all}
            onChange={(e) => setFormData(prev => ({ ...prev, auto_include_all: e.target.checked }))}
            style={{
              width: '20px',
              height: '20px',
              cursor: 'pointer',
              accentColor: 'var(--accent-blue)'
            }}
          />
          <span style={bodyTextStyle}>{'Auto-include all members in expenses'}</span>
        </label>
        <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '4px', marginLeft: '32px' }}>
          {'Automatically include all group members when creating an expense'}
        </p>
      </div>

      <div style={{ marginBottom: '24px' }}>
        <label style={fieldLabelStyle}>
          {'Invite Members (optional)'}
        </label>
        <p style={tinyMetaStyle}>
          {'You can add members now or invite them later'}
        </p>

        {formData.memberEmails.map((email, index) => (
          <div key={index} style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Mail size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="email"
                value={email}
                onChange={(e) => handleEmailChange(index, e.target.value)}
                placeholder="member@example.com"
                style={{
                  width: '100%',
                  padding: '12px 12px 12px 40px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border-light)',
                  borderRadius: '8px',
                  color: 'var(--text-primary)',
                  fontSize: '14px',
                  outline: 'none'
                }}
              />
            </div>
            {formData.memberEmails.length > 1 && (
              <button
                type="button"
                onClick={() => handleRemoveEmail(index)}
                style={{
                  padding: '12px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '8px',
                  color: 'var(--re-ink)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <X size={18} />
              </button>
            )}
          </div>
        ))}

        <button
          type="button"
          onClick={handleAddEmail}
          style={{
            padding: '10px 16px',
            background: 'var(--surface-hover)',
            border: '1px dashed var(--border-medium)',
            borderRadius: '8px',
            color: 'var(--text-secondary)',
            fontSize: '14px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            width: '100%',
            justifyContent: 'center',
            marginTop: '8px'
          }}
        >
          <Plus size={16} />
          {'Add Another Member'}
        </button>
      </div>

      <div style={{ display: 'flex', gap: '12px', paddingTop: '20px', borderTop: '1px solid var(--border-light)' }}>
        <button
          type="submit"
          style={{
            flex: 1,
            padding: '12px 24px',
            background: '#15803d',
            border: 'none',
            borderRadius: '8px',
            color: 'white',
            fontSize: '14px',
            fontWeight: '600',
            cursor: 'pointer',
            transition: 'var(--t-ui)'
          }}
        >
          {'Create Group'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          style={{
            padding: '12px 24px',
            background: 'var(--border-light)',
            border: '1px solid var(--border-medium)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            fontSize: '14px',
            fontWeight: '600',
            cursor: 'pointer',
            transition: 'var(--t-ui)'
          }}
        >
          {'Cancel'}
        </button>
      </div>
    </form>
  );
};

const bodyTextStyle: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '14px' };
const fieldLabelStyle: React.CSSProperties = { display: 'block', color: 'var(--text-secondary)', fontSize: '14px', fontWeight: '500', marginBottom: '8px' };
const secondaryBgStyle: React.CSSProperties = { background: 'var(--bg-secondary)' };
const truncatedTextStyle: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '14px', flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const italicMutedStyle: React.CSSProperties = { color: 'var(--text-muted)', fontSize: '12px', fontStyle: 'italic' };

const sectionSubtitleStyle: React.CSSProperties = { color: 'var(--text-primary)', fontWeight: '600', fontSize: '16px', marginBottom: '8px' };
const bodyLineStyle: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.5' };
const smallMetaStyle: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '14px' };
const tinyMetaStyle: React.CSSProperties = { color: 'var(--text-muted)', fontSize: '12px', marginBottom: '12px' };

/**
 * Groups, revamp Wave 3 (2026-11-20, mockup W3-Groups). Hero: where the person stands across their groups, from the
 * SERVER (`GET /groups/settlement`: each group's simplified debts summed on user ids; the page adds nothing up). A group
 * whose lines cannot be attributed is named, never partly counted. Then one row per group, which opens it. Create a
 * group is the one primary; with no group yet there are no figures at all, only the first step.
 */
export const Groups: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const currency = user?.default_currency_code || 'USD';
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreatePanel, setShowCreatePanel] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [settlement, setSettlement] = useState<GroupSettlement | null>(null);

  useEffect(() => {
    loadGroups();
  }, []);

  const loadGroups = async () => {
    try {
      setLoading(true);
      const [{ groups }, totals] = await Promise.all([
        groupsApi.getAll(),
        groupsApi.settlement().catch(() => null),
      ]);
      setGroups(groups);
      setSettlement(totals);
    } catch (error) {
      console.error('Failed to load groups:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleClosePanel = () => setShowCreatePanel(false);
  const handleSuccess = () => {
    handleClosePanel();
    loadGroups();
  };

  const filteredGroups = groups.filter(group =>
    group.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    group.description?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div className="fp-page">
        <PageSkeleton variant="list" label={'Loading groups...'} />
      </div>
    );
  }

  const money = (n: number) => formatMoney(n, { currency });
  const owed = settlement?.you_are_owed ?? 0;
  const owe = settlement?.you_owe ?? 0;
  const names = (lines: { name: string }[]) => [...new Set(lines.map((l) => l.name))].join(', ');

  const answer = groups.length === 0 ? (
    <p className="fp-hero-line">{'Shared household costs in one place: who paid, who owes, and one step to settle.'}</p>
  ) : !settlement ? (
    <p className="fp-hero-line">{'We couldn\'t work out who owes whom just now. Your groups are below.'}</p>
  ) : (
    <Swap key={`${owed}-${owe}`}>
      {owed === 0 && owe === 0 ? (
        <div className="fp-hero-big"><span className="fp-hero-big__figure">{'All settled up'}</span></div>
      ) : (
        <ul className="fp-hero-figures">
          {owed > 0 && <li><b className="is-in">{money(owed)}</b>{` owed to you by ${names(settlement.owed_by)}`}</li>}
          {owe > 0 && <li><b>{money(owe)}</b>{` you owe ${names(settlement.you_owe_to)}`}</li>}
        </ul>
      )}
      <p className="fp-hero-line">{'A bill you are splitting is not money you spent, so none of this touches your budgets or your goals.'}</p>
    </Swap>
  );

  return (
    <>
      <div className="fp-page">
        <div className="page-container">
          <PageHero
            data-testid="groups-hero"
            ridge="groups"
            title={'Groups'}
            pill={groups.length ? (groups.length === 1 ? `${groups.length} group` : `${groups.length} groups`) : undefined}
            answer={answer}
            action={<button type="button" className="fp-hero-btn mk-press" onClick={() => setShowCreatePanel(true)}>
              <Plus size={18} aria-hidden="true" /> {'Create a group'}
            </button>}
          />
          <PageToolbar guide="groups" scope={<span>{'Shared costs, and who owes what.'}</span>} />

          {settlement && settlement.unreadable.length > 0 && (
            <p className="fp-inline-error" role="status">
              {`We couldn't read who owes whom for ${settlement.unreadable.join(', ')}, so these groups aren't included above. Try refreshing in a moment.`}
            </p>
          )}

          {groups.length === 0 ? (
            <Surface>
              <div className="fp-empty">
                <Users size={28} aria-hidden="true" />
                <p>{'No groups yet. Create one to keep shared expenses together.'}</p>
                <p className="fp-surface__lead">{'Add the people in your household you share costs with, record what each person paid, and finPal works out who owes whom.'}</p>
              </div>
            </Surface>
          ) : (
            <Surface title={'Your groups'} titleId="groups-list-title" data-testid="groups-list">
              {groups.length > 4 && (
                <label className="fp-search" style={{ margin: '4px 0 8px' }}>
                  <Search size={18} aria-hidden="true" />
                  <span className="sr-only">{'Search groups'}</span>
                  <input type="search" value={searchTerm} placeholder={'Search groups'}
                    onChange={(e) => setSearchTerm(e.target.value)} />
                </label>
              )}
              {filteredGroups.length === 0 ? (
                <p className="fp-empty-line">{'No groups match your search'}</p>
              ) : (
                <ul className="fp-list">
                  {filteredGroups.map((group, i) => {
                    const count = group.expense_count === undefined
                      ? null
                      : group.expense_count === 0
                        ? 'Nothing recorded yet'
                        : (group.expense_count === 1 ? `${group.expense_count} expense` : `${group.expense_count} expenses`);
                    const memberCount = group.members?.length || 0;
                    const parts = [
                      memberCount === 1 ? '1 member' : `${memberCount} members`,
                      count,
                      group.created_by === user?.id ? 'You are the admin' : null,
                    ].filter(Boolean).join(' \u00b7 ');
                    return (
                      <ListRow
                        key={group.id}
                        index={i}
                        icon={<Users size={18} />}
                        title={<Data>{group.name}</Data>}
                        subtitle={group.description ? <><Data>{group.description}</Data>{' \u00b7 '}{parts}</> : parts}
                        amount={<ChevronRight size={18} aria-hidden="true" />}
                        onOpen={() => navigate(`/groups/${group.id}`)}
                        openLabel={`Open ${group.name}`}
                        data-testid={`group-row-${group.id}`}
                      />
                    );
                  })}
                </ul>
              )}
            </Surface>
          )}
        </div>
      </div>

      <SlidePanel
        isOpen={showCreatePanel}
        onClose={handleClosePanel}
        title={'Create New Group'}
      >
        <GroupForm onSuccess={handleSuccess} onCancel={handleClosePanel} />
      </SlidePanel>
    </>
  );
};
