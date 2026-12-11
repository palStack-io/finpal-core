import { api } from '../api';
import { API_CONFIG } from '../../config/api';

export interface Category {
  id: number;
  name: string;
  icon: string;
  /** The line icon's key (premium #169, 2026-11-20); null for a person's own emoji; absent from an older server. */
  icon_key?: string | null;
  color: string;
  parent_id?: number;
  is_system: boolean;
  /**
   * 'fixed' | 'flexible' | 'non_monthly', or null for unsorted.
   *
   * *** null IS A REAL STATE, NOT AN ABSENCE. *** The server always sends the
   * key, so `null` means "the user has not classified this" and an ABSENT key
   * means "this backend predates the feature". Optional here for the second
   * case only.
   */
  spending_type?: 'fixed' | 'flexible' | 'non_monthly' | null;
}

export interface CategoriesResponse {
  categories: Category[];
}

export type SpendingKind = 'fixed' | 'flexible' | 'non_monthly';

/** `GET /categories/summary` (revamp Wave 2): the person's month so far, per category and per kind. */
export interface CategorySummary {
  window: { key: 'month'; start: string; end: string };
  currency: string;
  /** What came in this month (the one "came in"); null when nothing was recorded, never 0. */
  came_in: number | null;
  groups: Record<SpendingKind, { amount: number; share_of_income: number | null; share_of_spending: number | null }>;
  not_sorted: { amount: number; count: number };
  categories: Array<{ id: number; amount: number; kind: SpendingKind | null; inherited: boolean }>;
}

export const categoriesApi = {
  /** This month so far, per category and kind, with each kind's share (revamp Wave 2). */
  summary: async (): Promise<CategorySummary> => {
    const response = await api.get<CategorySummary & { success: boolean }>('/api/v1/categories/summary');
    return response.data;
  },

  // Get all categories
  getAll: async (): Promise<CategoriesResponse> => {
    const response = await api.get<CategoriesResponse>('/api/v1/categories');
    return response.data;
  },

  // Get single category
  get: async (id: number): Promise<Category> => {
    const response = await api.get<Category>(`/api/v1/categories/${id}`);
    return response.data;
  },

  // Create category
  create: async (data: Partial<Category>): Promise<{ message: string; category_id: number }> => {
    const response = await api.post('/api/v1/categories', data);
    return response.data;
  },

  // Update category
  update: async (id: number, data: Partial<Category>): Promise<{ message: string }> => {
    const response = await api.put(`/api/v1/categories/${id}`, data);
    return response.data;
  },

  // Delete category
  delete: async (id: number): Promise<{ message: string }> => {
    const response = await api.delete(`/api/v1/categories/${id}`);
    return response.data;
  },
};
