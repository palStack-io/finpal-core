import { api } from '../api';

/**
 * `/analytics/spending-summary` — the only analytics endpoint that takes a date
 * range, and the one that aggregates in SQL rather than pulling rows into the
 * client to add up.
 *
 * **There was no web client for this until now.** The endpoint was built for MCP
 * (`finpal-mcp/src/tools.ts`) and the browser had no way to reach it, which is
 * why the dashboard's share bar needed one before it needed a component.
 *
 * `owner` groups by the household member who owns the ACCOUNT a row was spent
 * from — D-18's rule, not who typed the row in — so these totals agree with the
 * transactions list. A test in the backend pins that agreement across the two
 * surfaces.
 */
export type SpendingGrouping = 'category' | 'merchant' | 'month' | 'owner' | 'top_category';

export interface SpendingGroup {
  /** Category id, description, `YYYY-MM`, or a user id, depending on grouping. */
  key: string | number | null;
  label: string;
  total: number;
  count: number;
}

export interface SpendingSummary {
  groups: SpendingGroup[];
  total: number;
  count: number;
  start_date: string;
  end_date: string;
  group_by: SpendingGrouping;
}

export interface SpendingSummaryParams {
  start_date: string;
  end_date: string;
  group_by?: SpendingGrouping;
  /**
   * Narrow to one category and its children — what the flow diagram's
   * drill-down asks.
   *
   * *** `0` MEANS UNCATEGORISED, AND IT IS NOT A FALSY ID. *** That node is a
   * real slice of the diagram and would otherwise be the one a reader cannot
   * open, which is the slice they most want explained. Anything here that
   * treats 0 as "no filter" silently returns the whole range instead.
   */
  /**
   * *** A COMMA-SEPARATED STRING, NOT AN ARRAY. *** Axios serialises an array
   * as `category_id[]=1&category_id[]=2`, and Flask's `request.args.getlist`
   * matches neither of those keys — so the filter would silently vanish and
   * the panel would show the whole range while claiming to show one slice.
   * The endpoint splits on commas for exactly this reason.
   */
  category_id?: string;
}

export const spendingSummaryApi = {
  get: async (params: SpendingSummaryParams): Promise<SpendingSummary> => {
    const response = await api.get<SpendingSummary>(
      '/api/v1/analytics/spending-summary',
      { params }
    );
    return response.data;
  },
};

/** The current calendar month as the endpoint's inclusive ISO range. */
export function currentMonthRange(now = new Date()): { start_date: string; end_date: string } {
  // Local calendar parts, never toISOString(): that is UTC, and east of UTC it moved both ends back a day.
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    start_date: iso(new Date(now.getFullYear(), now.getMonth(), 1)),
    // Day 0 of next month is the last day of this one, and it survives leap
    // years and 31-day months without a table of month lengths.
    end_date: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}
