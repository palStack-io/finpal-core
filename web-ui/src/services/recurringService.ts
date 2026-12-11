/**
 * Recurring Service
 * Handles all recurring transaction-related API calls
 */

import { api } from './api';

export interface RecurringExpense {
  id: number;
  description: string;
  amount: number;
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  start_date: string;
  end_date?: string;
  last_created?: string;
  active: boolean;
  card_used: string;
  split_method: string;
  paid_by: string;
  user_id: string;
  group_id?: number;
  split_with?: string;
  currency_code?: string;
  original_amount?: number;
  category_id?: number;
  transaction_type: 'expense' | 'income' | 'transfer';
  account_id?: number;
  destination_account_id?: number;
}

export interface CreateRecurringExpenseData {
  description: string;
  amount: number;
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  start_date: string;
  end_date?: string;
  category_id?: number;
  account_id?: number;
  transaction_type?: 'expense' | 'income' | 'transfer';
  currency_code?: string;
}

export interface UpdateRecurringExpenseData {
  description?: string;
  transaction_type?: 'expense' | 'income' | 'transfer';
  amount?: number;
  frequency?: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  start_date?: string;
  end_date?: string;
  active?: boolean;
  category_id?: number;
  account_id?: number;
}

export interface RecurringPattern {
  description: string;
  amount: number;
  frequency: string;
  occurrences: number;
  confidence: number;
  pattern_key: string;
  transactions: any[];
}

/** A row's own figures from `GET /recurring/?summary=1` (revamp Wave 2): its month, next date and section. */
export interface RecurringRowFigures {
  /** The row's monthly equivalent in the reader's currency (52/12 a weekly amount, 1/12 a yearly one); null when
   *  finPal cannot convert its frequency. */
  monthly_amount: number | null;
  amount_display: number | null;
  next_date: string | null;
  section: 'out' | 'in' | 'yearly';
  spending_type: 'fixed' | 'flexible' | 'non_monthly' | null;
}

/** The Recurring page's hero, from the server (src/services/recurring/summary.py). */
export interface RecurringSummary {
  currency: string;
  going_out_monthly: number;
  coming_in_monthly: number | null;
  /** Going out as a whole percent of what comes in on its own; null when nothing recurring comes in. */
  share_percent: number | null;
  /** The one fixed-share figure the lesson uses (server `fixed_share`); the hero sentence reads this. */
  fixed_share?: { percent: number; fixed_monthly: number; income: number; income_month: string } | null;
  counts: { out: number; in: number; yearly: number };
  unconvertible: string[];
  as_of: string;
}

export const recurringService = {
  /** Every recurring row with its figures and the page's summary (revamp Wave 2): nothing is added up here. */
  async getRecurringWithSummary(): Promise<{
    recurring: Array<RecurringExpense & Partial<RecurringRowFigures>>; summary: RecurringSummary | null;
  }> {
    const response = await api.get<{
      success: boolean; recurring: Array<RecurringExpense & Partial<RecurringRowFigures>>; summary?: RecurringSummary;
    }>('/api/v1/recurring', { params: { summary: 1 } });
    return { recurring: response.data.recurring, summary: response.data.summary ?? null };
  },

  /**
   * Get all recurring expenses for current user
   */
  async getRecurringExpenses(): Promise<RecurringExpense[]> {
    const response = await api.get<{ success: boolean; recurring: RecurringExpense[] }>(
      '/api/v1/recurring'
    );
    return response.data.recurring;
  },

  /**
   * Get a specific recurring expense by ID
   */
  async getRecurringExpense(id: number): Promise<RecurringExpense> {
    const response = await api.get<{ success: boolean; recurring: RecurringExpense }>(
      `/api/v1/recurring/${id}`
    );
    return response.data.recurring;
  },

  /**
   * Create a new recurring expense
   */
  async createRecurringExpense(data: CreateRecurringExpenseData): Promise<RecurringExpense> {
    const response = await api.post<{
      success: boolean;
      recurring: RecurringExpense;
      message: string;
    }>('/api/v1/recurring', data);
    return response.data.recurring;
  },

  /**
   * Update a recurring expense
   */
  async updateRecurringExpense(
    id: number,
    data: UpdateRecurringExpenseData
  ): Promise<RecurringExpense> {
    const response = await api.put<{
      success: boolean;
      recurring: RecurringExpense;
      message: string;
    }>(`/api/v1/recurring/${id}`, data);
    return response.data.recurring;
  },

  /**
   * Toggle active status of recurring expense
   */
  async toggleRecurringExpense(id: number): Promise<{ active: boolean }> {
    const response = await api.post<{
      success: boolean;
      active: boolean;
      message: string;
    }>(`/api/v1/recurring/${id}/toggle`);
    return { active: response.data.active };
  },

  /**
   * Delete a recurring expense
   */
  async deleteRecurringExpense(id: number): Promise<void> {
    await api.delete(`/api/v1/recurring/${id}`);
  },

  /**
   * Detect recurring transaction patterns
   */
  async detectRecurringPatterns(): Promise<RecurringPattern[]> {
    const response = await api.get<{ success: boolean; patterns: RecurringPattern[] }>(
      '/api/v1/recurring/detect'
    );
    return response.data.patterns;
  },

  /**
   * Ignore a detected recurring pattern
   */
  async ignorePattern(patternKey: string): Promise<void> {
    await api.post('/api/v1/recurring/ignore', { pattern_key: patternKey });
  },

  /**
   * Create recurring expense from detected pattern
   */
  async createFromPattern(patternKey: string): Promise<RecurringExpense> {
    const response = await api.post<{
      success: boolean;
      recurring: RecurringExpense;
      message: string;
    }>('/api/v1/recurring/create-from-pattern', { pattern_key: patternKey });
    return response.data.recurring;
  },
};

export default recurringService;
