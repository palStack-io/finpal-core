/**
 * pointsPal Service
 * All API calls for the pointsPal rewards optimization module
 */

import { api } from '../../services/api';

// ── Types ──────────────────────────────────────────────────────────────────

export interface RecommendedSwitch {
  card_name: string;
  rate: number;
  cap: number | null;
}

export interface CapCard {
  category: string;
  emoji: string;
  card_name: string;
  cap_amount: number | null;
  cap_period: string;
  spent: number;
  cap_pct: number;
  status: 'ok' | 'warning' | 'capped';
  effective_rate: number;
  normal_rate: number;
  room_left: number;
  resets_at: string;
  recommended_switch: RecommendedSwitch | null;
}

export interface UpcomingReset {
  category: string;
  card_name: string;
  resets_at: string;
  period: string;
}

export interface CapSummary {
  period: string;
  pts_earned: number;
  pts_at_normal: number;
  pts_at_fallback: number;
  pts_missed: number;
  value_missed_usd: number;
  active_alerts: number;
  upcoming_resets: UpcomingReset[];
}

export interface EarnCap {
  category: string;
  rate: number;
  cap_amount: number | null;
  cap_period: string | null;
}

export interface WalletCard {
  id: number;
  card_name: string;
  issuer: string;
  program: string;
  issuer_color: 'chase' | 'amex' | 'citi' | 'cap1' | 'default';
  last_four: string;
  points: number;
  est_value_usd: number;
  /** The same value in the reader's currency (`value_currency`), from the server; absent on an older server. */
  est_value?: number;
  /** Cash value in the reader's currency (2026-11-22): what the home and All cards show. */
  cash_value?: number;
  value_currency?: string;
  annual_fee: number;
  avg_rate_ytd: number;
  verified_at: string;
  stale_status: string;
  expiry_alert: string | null;
  earn_caps: EarnCap[];
  /**
   * Whether a community contribution LINK has been generated for this card — not whether an
   * issue was actually filed. GitHub cannot call back, so someone who opens the pre-filled
   * issue and closes the tab is still recorded here. Render it as "opened", never
   * "contributed".
   *
   * The endpoint has always sent this; the interface simply never declared it, so the code
   * that refreshed the cards "so submitted_to_community updates" was reading a field
   * TypeScript did not believe existed. An interface is a claim about a server, not a check
   * of one.
   */
  submitted_to_community?: boolean;
}

export interface RecommendCard {
  card_name: string;
  program: string;
  nominal_rate: number;
  effective_rate: number;
  pts_earned: number;
  value_usd: number;
  status: 'ok' | 'warning' | 'capped';
  cap_pct: number | null;
  tag: 'best' | 'good' | 'ok' | 'capped';
}

export interface DisplacedWinner {
  card_name: string;
  normal_rate: number;
  status: string;
  cap_note: string;
}

export interface RecommendationResult {
  category: string;
  amount: number;
  winner: {
    card_name: string;
    pts_earned: number;
    value_usd: number;
    effective_rate: number;
    cap_note: string | null;
  };
  displaced_winner?: DisplacedWinner;
  all_cards: RecommendCard[];
}

export interface CardTransaction {
  id: number;
  date: string;
  description: string;
  category: string;
  amount: number;
  rate: number;
  pts_earned: number;
}

export interface Alert {
  id: number;
  type: string;
  message: string;
  dismissed: boolean;
  created_at: string;
}

export interface ActionItem {
  type: 'capped' | 'warning' | 'opportunity';
  emoji: string;
  title: string;
  description: string;
  value: string;
  value_label: string;
  link_to: string;
}

export interface RecentActivity {
  card_name: string;
  dot_color: string;
  description: string;
  subtitle: string;
  pts_earned: number;
  pts_missed: number;
}

export interface OverviewCard {
  id: number;
  card_name: string;
  program: string;
  issuer_color: 'chase' | 'amex' | 'citi' | 'cap1' | 'default';
  points: number;
  est_value_usd: number;
  annual_fee: number;
  expiry_alert: string | null;
  stale: boolean;
}

export interface StaleCard {
  id: number;
  card_name: string;
  stale_status: string;
  issuer_updated_at: string;
}

export interface Program {
  program_id: string;
  program_name: string;
  issuer: string;
  network: string | null;
  annual_fee: number | null;
  effective_annual_fee: string | null;
  base_cpp: number | null;
  tpg_cpp: number | null;
  data_as_of: string | null;
  is_stale: boolean;
}

export interface Overview {
  total_value_usd: number;
  pts_earned_this_month: number;
  pts_missed_this_month: number;
  active_cap_alerts: number;
  max_redeemable_usd: number;
  cards: OverviewCard[];
  stale_cards: StaleCard[];
  action_items: ActionItem[];
  recent_activity: RecentActivity[];
}

export interface RedemptionOption {
  partner: string;
  description: string;
  type: 'Transfer' | 'Portal' | 'Cash';
  cpp: number;
  tag: 'Best' | 'Good' | 'OK' | 'Avoid';
}

export interface RedemptionProgram {
  program_name: string;
  points: number;
  dot_color: string;
  options: RedemptionOption[];
}

export interface RedemptionOverview {
  total_value_usd: number;
  max_redeemable_usd: number;
  total_points: number;
  card_count: number;
  programs: RedemptionProgram[];
  tips: Array<{ type: string; title: string; body: string }>;
}

// ── API calls ──────────────────────────────────────────────────────────────

const BASE = '/api/v1/pointspal';

// ── Redesign 2026-11-22: the home and a card's page (server-computed, reader's currency) ───────────────────────────
export interface CapRow {
  category: string; multiplier: number; fallback: number; cap_amount: number;
  cap_period: 'monthly' | 'quarterly' | 'annual'; spent: number; pct: number; status: 'ok' | 'warning' | 'capped';
  room_left: number; resets: string; card_id?: number; card_name?: string;
}
export interface PointsHome {
  has_cards: boolean;
  value_currency: string;
  hero?: { value: number; partner_value: number; points: number; earned_month: number; missed_month: number;
    caps_near_full: number; expiring: null };
  use_now?: { category: string; card_id: number | null; card_name: string; multiplier: number; cap_near_full: boolean }[];
  missed?: { points: number; value: number; category: string; card_name: string; better_card_name: string | null;
    better_multiplier: number | null; cap_reached: boolean } | null;
  use_points?: { cash: number; best: number;
    best_move: { card_id: number; card_name: string; points: number; kind: 'partner' | 'valuation' | 'cash'; gain: number } | null };
  caps_near_full?: CapRow[];
  interest?: { account: string; apr: number; balance: number; monthly_interest: number; currency: string } | null;
  cards?: WalletCard[];
}
export interface CardPageData {
  card: WalletCard;
  name: string;
  value_currency: string;
  points: number;
  cash_value: number;
  best_value: number;
  rates_known: boolean;
  best_for: string[];
  use_other: { card_id: number | null; card_name: string; multiplier: number } | null;
  earn: { category: string; multiplier: number; cap: CapRow | null }[];
  ways: { kind: 'partner' | 'valuation' | 'cash'; name: string | null; cpp: number; value: number }[];
  fee: { annual_fee_usd: number; annual_fee: number; earned_12m: number; earned_12m_best: number } | null;
  recent: { id: number; date: string; description: string; amount: number; category: string; multiplier: number;
    better: { card_name: string; multiplier: number } | null; est_points: number }[] | null;
  /** The sum of `recent`'s `est_points` (an estimate from the rates entered); null without a linked account. */
  recent_points_est?: number | null;
  linked: boolean;
  rates_status: 'checked' | 'stale';
  checked_at: string | null;
}

export const pointspalService = {
  async getOverview(): Promise<Overview> {
    const response = await api.get<Overview>(`${BASE}/overview`);
    return response.data;
  },

  async getCaps(period = 'monthly'): Promise<CapCard[]> {
    const response = await api.get<CapCard[]>(`${BASE}/caps?period=${period}`);
    return response.data;
  },

  async getCapSummary(period = 'monthly'): Promise<CapSummary> {
    const response = await api.get<CapSummary>(`${BASE}/caps/summary?period=${period}`);
    return response.data;
  },

  async getHome(): Promise<PointsHome> {
    const response = await api.get<PointsHome>(`${BASE}/home`);
    return response.data;
  },

  async getCardPage(id: number): Promise<CardPageData> {
    const response = await api.get<CardPageData>(`${BASE}/cards/${id}/page`);
    return response.data;
  },

  async getCards(): Promise<WalletCard[]> {
    const response = await api.get<WalletCard[]>(`${BASE}/cards`);
    return response.data;
  },

  async addCard(data: Record<string, unknown>): Promise<WalletCard> {
    const response = await api.post<{ card: WalletCard }>(`${BASE}/cards`, data);
    return response.data.card;
  },

  async updateCard(id: number, data: Record<string, unknown>): Promise<WalletCard> {
    const response = await api.put<{ card: WalletCard }>(`${BASE}/cards/${id}`, data);
    return response.data.card;
  },

  async deleteCard(id: number): Promise<void> {
    await api.delete(`${BASE}/cards/${id}`);
  },

  async verifyCard(id: number): Promise<void> {
    await api.post(`${BASE}/cards/${id}/verify`);
  },

  async searchPrograms(q: string): Promise<Program[]> {
    const response = await api.get<Program[]>(`/api/v1/points/programs?q=${encodeURIComponent(q)}`);
    return response.data;
  },

  async createCardLink(data: { simplefin_account_id: string; user_card_id: number; is_credit_card?: boolean; simplefin_account_name?: string }): Promise<void> {
    await api.post(`/api/v1/wallet/simplefin/links`, data);
  },

  async generatePrUrl(cardId: number): Promise<string> {
    const response = await api.get<{ pr_url: string }>(`${BASE}/cards/${cardId}/pr-url`);
    return response.data.pr_url;
  },

  /**
   * The best card for a purchase, or `null` when none of the person's cards covers the category.
   *
   * *** "NO CARD COVERS THIS" IS A 404, NOT AN ERROR (D-318). *** `/recommend` answers
   * 404 `{"message": "No cards found for 'gas'"}` when nothing matches (its only 404),
   * so axios threw and the page said "We couldn't work out the best card just now" to
   * someone with no gas card. A 404 with a JSON body is that answer; a missing route
   * (an HTML 404) and every other failure still throw.
   */
  async getRecommendation(category: string, amount: number): Promise<RecommendationResult | null> {
    try {
      const response = await api.get<RecommendationResult>(
        `${BASE}/recommend?category=${encodeURIComponent(category)}&amount=${amount}`
      );
      return response.data;
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: unknown } })?.response;
      if (response?.status === 404 && response.data !== null && typeof response.data === 'object') return null;
      throw err;
    }
  },

  async getAlerts(): Promise<Alert[]> {
    const response = await api.get<Alert[]>(`${BASE}/alerts`);
    return response.data;
  },

  async dismissAlert(id: number): Promise<void> {
    await api.post(`${BASE}/alerts/${id}/dismiss`);
  },

  async getRedemptionOptions(): Promise<RedemptionOverview> {
    const response = await api.get<RedemptionOverview>(`${BASE}/redeem`);
    return response.data;
  },

  async getCardTransactions(cardId: number): Promise<CardTransaction[]> {
    const response = await api.get<CardTransaction[]>(`${BASE}/cards/${cardId}/transactions`);
    return response.data;
  },
};

export default pointspalService;
