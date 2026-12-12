"""Analytics Service - Dashboard and statistics"""
from decimal import Decimal
from datetime import datetime, timedelta
from sqlalchemy import or_
from src.models.transaction import Expense
from src.models.budget import Budget
from src.models.group import Group, Settlement
from src.models.user import User
from src.models.category import Category
from src.models.currency import Currency
from src.models.account import Account
from src.utils.currency_converter import RateTable
from src.models.associations import group_users
from src.extensions import db

class AnalyticsService:
    def __init__(self):
        pass

    def get_dashboard_data(self, user_id, scope_ids=None):
        """Get dashboard overview data"""
        from src.utils.helpers import get_base_currency, sync_investments_with_accounts, calculate_asset_debt_trends
        from src.utils.household import read_scope, scope_query
        from src.models.user import User

        now = datetime.now()
        current_user = db.session.get(User, user_id)
        base_currency = get_base_currency(current_user)

        # TWO scopes, and collapsing them is a defect either way.
        #
        # `household_ids` is who the caller may read at all — `read_scope`, never
        # `get_all_user_ids()`, which has no `is_demo_user` filter and therefore
        # put the real household's money behind a published demo password (D-42's
        # hole, one service over). It also carries D-50: a personal access token
        # collapses to the caller, so widening this function did not silently
        # widen every token with it.
        #
        # `scope_ids` is whose MONEY the figures describe — the same thing
        # narrowed by `member_id`. Categories and budgets are HOUSEHOLD PROPERTY
        # (owner decision, D-20), so they follow `household_ids` and do not shrink
        # when the user filters to one member.
        household_ids = read_scope(user_id)
        if scope_ids is None:
            scope_ids = household_ids

        # Expenses for the current year + 1 month buffer, which bounds the query
        # as history grows.
        #
        # `split_with_filter` is gone: a row belongs to whoever owns its ACCOUNT
        # (owner decision 2026-08-06). #76 re-keyed the transactions list and left
        # this query behind, so the list and these totals could disagree about the
        # same rows. `scope_query` is the transactions list's own predicate,
        # promoted to `src/utils/household.py` so there is exactly one of it.
        dashboard_start = datetime(now.year, 1, 1) - timedelta(days=31)
        expenses = (scope_query(scope_ids)
                    .filter(Expense.date >= dashboard_start)
                    .order_by(Expense.date.desc()).all())

        # *** EVERY FIGURE BELOW IS RESTATED IN THE CURRENCY THAT LABELS IT. D-156. ***
        #
        # `base_currency['code']` is the code whose SYMBOL this payload ships, so
        # converting into it makes the number and the symbol agree by construction
        # rather than by two functions happening to want the same thing. Before this,
        # `calculate_asset_debt_trends` converted account balances into the reader's
        # currency while every transaction figure here was summed straight off
        # `Expense.amount` — so one dashboard printed a converted net worth beside an
        # unconverted spend total under one symbol, and had done since it shipped.
        #
        # Owner decision B1, 2026-09-08: convert the figures, accepting that dashboard
        # numbers CHANGE for multi-currency users. Nothing changes on a
        # single-currency instance — every code is the base code and every conversion
        # is the identity — which is exactly why this survived so long.
        #
        # A MAP, not a write-back: assigning to `expense.amount` would mark the
        # instance dirty and the next commit in the request would persist a reader's
        # currency figure. `expense_splits` below is threaded the same way.
        rates = RateTable()
        display_code = base_currency['code']
        amounts = rates.amounts_for(expenses, display_code)

        users = User.query.all()
        groups = Group.query.join(group_users).filter(group_users.c.user_id == user_id).all()

        # Synchronize investment portfolios with linked accounts
        try:
            sync_investments_with_accounts(user_id)
        except Exception as e:
            pass  # Silently fail if sync fails

        # Build a users map once to avoid N+1 inside calculate_splits
        users_map = {u.id: u for u in users}

        # Pre-calculate expense splits
        expense_splits = {}
        for expense in expenses:
            expense_splits[expense.id] = expense.calculate_splits(users_map=users_map)

        # Calculate monthly totals with contributors
        monthly_totals = {}
        if expenses:
            for expense in expenses:
                month_key = expense.date.strftime('%Y-%m')
                if month_key not in monthly_totals:
                    monthly_totals[month_key] = {
                        # `Decimal('0')`, not `0.0`: this receives `expense.amount`,
                        # which is `Decimal` since D-58, and `float += Decimal` raises.
                        'total': Decimal('0'),
                        'by_card': {},
                        'contributors': {},
                        'by_account': {}
                    }

                # Add to total - only add expenses, not income or transfers
                if not hasattr(expense, 'transaction_type') or expense.transaction_type == 'expense':
                    monthly_totals[month_key]['total'] += amounts[expense.id]

                    # Add to card totals
                    if expense.card_used not in monthly_totals[month_key]['by_card']:
                        monthly_totals[month_key]['by_card'][expense.card_used] = 0
                    monthly_totals[month_key]['by_card'][expense.card_used] += amounts[expense.id]

                    # Add to account totals if available
                    if hasattr(expense, 'account') and expense.account:
                        account_name = expense.account.name
                        if account_name not in monthly_totals[month_key]['by_account']:
                            monthly_totals[month_key]['by_account'][account_name] = 0
                        monthly_totals[month_key]['by_account'][account_name] += amounts[expense.id]

                    # Calculate splits and add to contributors
                    splits = expense_splits[expense.id]

                    # A split share is a fraction of the SAME row, so it carries the
                    # same currency and needs the same conversion. Converting the
                    # total and not its parts would make the contributor rows stop
                    # summing to the month's total for a multi-currency household.
                    row_code = rates.code_of(expense)

                    # Add payer's portion
                    if splits['payer']['amount'] > 0:
                        payer_email = splits['payer']['email']
                        if payer_email not in monthly_totals[month_key]['contributors']:
                            monthly_totals[month_key]['contributors'][payer_email] = 0
                        monthly_totals[month_key]['contributors'][payer_email] += rates.convert(
                            splits['payer']['amount'], row_code, display_code)

                    # Add other contributors' portions
                    for split in splits['splits']:
                        if split['email'] not in monthly_totals[month_key]['contributors']:
                            monthly_totals[month_key]['contributors'][split['email']] = 0
                        monthly_totals[month_key]['contributors'][split['email']] += rates.convert(
                            split['amount'], row_code, display_code)

        # Calculate total expenses for current user (only their portions for the current year)
        current_year = now.year
        total_expenses = 0
        total_expenses_only = 0
        total_income = 0
        total_transfers = 0
        monthly_labels = []
        monthly_amounts = []

        # Sort monthly totals to ensure chronological order
        sorted_monthly_totals = sorted(monthly_totals.items(), key=lambda x: x[0])

        for month, data in sorted_monthly_totals:
            monthly_labels.append(month)
            monthly_amounts.append(data['total'])

        # Calculate totals for each transaction type.
        #
        # current_month_income is the counterpart to current_month_expenses_only
        # below, which already existed. Without it the Dashboard had no monthly
        # income figure available and its "Monthly Income" card was displaying
        # total_income — a year-to-date number under a monthly label.
        current_month_income = 0
        for expense in expenses:
            # *** THE YEAR BOUND, AND WHY IT IS HERE RATHER THAN ON THE QUERY. ***
            #
            # `dashboard_start` is January 1st MINUS 31 DAYS, so `expenses` runs
            # from roughly last December. That window is for the monthly trend
            # chart, which wants the extra month. It is NOT the window for a
            # year-to-date TOTAL — and the expense loop below has always known
            # that, skipping rows whose year is not `current_year`.
            #
            # This loop did not, so `total_income` counted last December's pay
            # while `total_expenses_only` excluded last December's spending. The
            # two terms of `net_cash_flow = total_income - total_expenses_only`
            # therefore covered DIFFERENT PERIODS, and the difference was
            # roughly one paycheque, every year, always in the flattering
            # direction. `savings_rate` inherited it, and January was the worst
            # month: year-to-date is nearly empty then, so one December salary
            # was most of the numerator.
            #
            # Measured before the fix, with 1,000 income and 400 expense this
            # year plus 9,999 income and 8,888 expense last December:
            # total_income 10,999, total_expenses 400, net_cash_flow 10,599 —
            # against a true 1,000 / 400 / 600.
            #
            # *** THIS GUARDS `total_transfers` TOO, AND THAT IS DELIBERATE. ***
            # It sits above the whole branch, so the `elif ... == 'transfer'`
            # below is now year-bounded as well. Same argument: it is a
            # year-to-date total sharing a payload with two others, and one of
            # three figures on a line covering a different period is the defect
            # this comment is about. No client reads `total_transfers` today
            # (grepped across web-ui and mobile, 2026-09-18), so nothing visible
            # changes — which is exactly why it needed saying rather than
            # leaving for somebody to rediscover.
            #
            # *** AND THE SCOPE HALF, CHECKED SO IT IS NOT RE-OPENED: *** D-18's
            # note below records that these two loops once described different
            # PEOPLE — a caller-scoped expense share against a household-scoped
            # income sum. They do not now: both iterate the single `expenses`
            # list built by `scope_query(scope_ids)` above, so the scope is
            # resolved once, before either loop, and cannot differ between them.
            # This fix aligns them on TIME; D-18 aligned them on PEOPLE; there
            # is no third axis left in this expression.
            if expense.date.year != current_year:
                continue
            if hasattr(expense, 'transaction_type'):
                if expense.transaction_type == 'income':
                    total_income += amounts[expense.id]
                    if expense.date.month == now.month and expense.date.year == now.year:
                        current_month_income += amounts[expense.id]
                elif expense.transaction_type == 'transfer':
                    total_transfers += amounts[expense.id]

        # Calculate user's share from expense splits
        current_month_total = 0
        current_month_expenses_only = 0
        unique_cards = set()

        for expense in expenses:
            if expense.date.year != current_year:
                continue

            # **THE D-18 FIX.** This used to be the caller's SHARE of each split,
            # while the income loop above summed whole amounts over the household
            # — so `net_cash_flow` subtracted a caller-scoped figure from a
            # household-scoped one and a member who had entered nothing saw a
            # 100% savings rate. Attribution is the account's owner now, the query
            # above is already scoped to exactly those rows, and the two terms
            # finally describe the same people. The split shares are still
            # computed and still used, by `_calculate_iou_data` — settling up is a
            # different question from whose money it is.
            if not hasattr(expense, 'transaction_type') or expense.transaction_type == 'expense':
                total_expenses += amounts[expense.id]
                total_expenses_only += amounts[expense.id]

                if expense.date.month == now.month and expense.date.year == now.year:
                    current_month_total += amounts[expense.id]
                    current_month_expenses_only += amounts[expense.id]

                if expense.card_used:
                    unique_cards.add(expense.card_used)

        # Calculate IOU data.
        #
        # NOT from `expenses` above, deliberately. That list starts at December
        # 1st of the previous year to bound the dashboard's queries, and a debt
        # balance is as-of by nature: what a housemate owes you does not stop
        # being owed because the meal was in November. `get_iou_data` runs its
        # own query over split rows only, which is what bounds it instead.
        # D-152.
        iou_data = self.get_iou_data(user_id, scope_ids=scope_ids)

        # Calculate budget summary
        budget_summary = self._calculate_budget_summary(user_id, now, household_ids)

        # Calculate derived metrics
        net_cash_flow = total_income - total_expenses_only

        # The MONTH's savings rate (Dashboard C, 2026-11-20): the same calendar month as the two figures beside it,
        # with its sign (overspending is negative, never clamped), and None when nothing came in: no rate is not 0%.
        current_month_savings_rate = (
            ((current_month_income - current_month_expenses_only) / current_month_income) * 100
            if current_month_income > 0 else None)

        # Calculate savings rate if income is not zero
        if total_income > 0:
            savings_rate = (net_cash_flow / total_income) * 100
        else:
            savings_rate = 0

        # Get categories and currencies
        categories = Category.query.filter(Category.user_id.in_(household_ids)).order_by(Category.name).all()
        currencies = Currency.query.all()

        # Calculate asset and debt trends
        try:
            asset_debt_trends = calculate_asset_debt_trends(current_user,
                                                             user_ids=scope_ids)
        except Exception:
            asset_debt_trends = {
                'months': [], 'assets': [], 'debts': [],
                'total_assets': 0, 'total_debts': 0, 'net_worth': 0, 'investment_total': 0
            }

        return {
            'expenses': expenses,
            # The per-row figures, in the same currency as every total above.
            # `_serialize_expense` reads this instead of `exp.amount`: a recent
            # transactions list that disagreed with the totals printed over it
            # would be D-156 again, one widget down.
            'expense_amounts': amounts,
            'expense_splits': expense_splits,
            'top_categories': self._get_category_spending(
                expenses, expense_splits, amounts=amounts),
            'monthly_totals': monthly_totals,
            'total_expenses': total_expenses,
            'total_expenses_only': total_expenses_only,
            'current_month_total': current_month_total,
            'current_month_expenses_only': current_month_expenses_only,
            'current_month_income': current_month_income,
            'unique_cards': list(unique_cards),
            'users': users,
            'groups': groups,
            'iou_data': iou_data,
            'base_currency': base_currency,
            'budget_summary': budget_summary,
            'currencies': currencies,
            'categories': categories,
            'monthly_labels': monthly_labels,
            'monthly_amounts': monthly_amounts,
            'total_income': total_income,
            'total_transfers': total_transfers,
            'net_cash_flow': net_cash_flow,
            'savings_rate': savings_rate,
            'current_month_savings_rate': current_month_savings_rate,
            'asset_trends_months': asset_debt_trends['months'],
            'asset_trends': asset_debt_trends['assets'],
            'debt_trends': asset_debt_trends['debts'],
            'total_assets': asset_debt_trends['total_assets'],
            'total_debts': asset_debt_trends['total_debts'],
            'net_worth': asset_debt_trends['net_worth'],
            'investment_total': asset_debt_trends['investment_total'],
            'now': now
        }

    def get_iou_data(self, user_id, scope_ids=None):
        """Who owes whom, as of now, with repayments applied.

        Public because the report email needs it on its own: it used to be
        reachable only by building the entire `get_dashboard_data` payload,
        twenty other fields included, to read three.

        Two properties this has and the old private path did not:

        **Repayments count.** `_calculate_iou_data` summed split shares and
        never read the `settlements` table, so a debt paid in full was still
        reported as outstanding — while `Group.calculate_balances` applies
        settlements when answering the same question. One product, two answers.
        That is **D-152**, and it was latent only because no client renders the
        figure; the report email is what would have made it live.

        **It is as-of, not year-to-date.** See the note at the call site.

        Bounded by `split_with` rather than by date: a row nobody split
        contributes nothing here (asserted, not assumed, in
        `tests/integration/test_iou_settlements.py`), so filtering to split
        rows is exact rather than an approximation.

        Scope is `read_scope`/`scope_query` — the household predicate every
        other analytics query uses. Hand-rolling `is_household_member` on both
        sides here would be right for ownership and wrong for a shared thing:
        it forbids demo-to-demo and breaks the public demo, invisibly to any
        test that only builds real users.
        """
        from src.utils.household import read_scope, scope_query

        household_ids = scope_ids or read_scope(user_id)

        expenses = (scope_query(household_ids)
                    .filter(Expense.split_with.isnot(None),
                            Expense.split_with != '')
                    .all())

        users_map = {u.id: u for u in User.query.all()}
        expense_splits = {e.id: e.calculate_splits(users_map=users_map)
                          for e in expenses}

        # Only settlements this user is a party to can move this user's
        # balances, which keeps the query small as the table grows.
        #
        # This filter and the party checks inside `_calculate_iou_data`'s
        # settlement loop are REDUNDANT WITH EACH OTHER, and that is recorded
        # rather than tidied: removing either one alone changes no behaviour
        # and fails no test (both sabotages were run), because a settlement
        # this query returns always has the caller as one party and the
        # opposite party as the dict key. Removing BOTH does fail. The loop's
        # checks are kept because they stop being redundant the moment anyone
        # widens this query — e.g. to compute every member's balances at once.
        settlements = Settlement.query.filter(
            or_(Settlement.payer_id == user_id,
                Settlement.receiver_id == user_id)).all()

        return self._calculate_iou_data(
            user_id, expenses, expense_splits, settlements)

    def _calculate_iou_data(self, user_id, expenses, expense_splits,
                            settlements=()):
        """Calculate IOU balances between users, net of repayments.

        Amounts stay `Decimal` throughout. `Group.calculate_balances`, which
        this mirrors, accumulates into `defaultdict(float)` and clamps with
        `max(0.0, ...)`; copying that shape here would either raise on
        `float + Decimal` or reintroduce the binary error D-58 removed.
        """
        from types import SimpleNamespace

        owes_me = {}  # People who owe current user
        i_owe = {}    # People current user owes

        for expense in expenses:
            splits = expense_splits[expense.id]
            payer_id = splits['payer']['id']

            # If current user is the payer
            if payer_id == user_id:
                # Track what others owe current user
                for split in splits['splits']:
                    split_user_id = split['id']
                    user_name = split['name']
                    amount = split['amount']

                    if split_user_id not in owes_me:
                        owes_me[split_user_id] = {'name': user_name,
                                                  'amount': Decimal('0')}
                    owes_me[split_user_id]['amount'] += amount

            # If current user is in the splits (but not the payer)
            elif user_id in [split['id'] for split in splits['splits']]:
                payer = User.query.filter_by(id=payer_id).first()

                # Find current user's split amount
                current_user_split = next((split['amount'] for split in splits['splits'] if split['id'] == user_id), 0)

                if payer_id not in i_owe:
                    i_owe[payer_id] = {'name': payer.name if payer else 'Unknown',
                                       'amount': Decimal('0')}
                i_owe[payer_id]['amount'] += current_user_split

        # Apply repayments. A settlement I received reduces what I am owed; one
        # I made reduces what I owe. Clamped at zero: overpaying a debt must
        # not turn the other person into my debtor, which would read on the
        # dashboard as money owed the wrong way round.
        for settlement in settlements:
            amount = Decimal(str(settlement.amount))
            if settlement.receiver_id == user_id and settlement.payer_id in owes_me:
                owes_me[settlement.payer_id]['amount'] = max(
                    Decimal('0'), owes_me[settlement.payer_id]['amount'] - amount)
            elif settlement.payer_id == user_id and settlement.receiver_id in i_owe:
                i_owe[settlement.receiver_id]['amount'] = max(
                    Decimal('0'), i_owe[settlement.receiver_id]['amount'] - amount)

        # Calculate net balance
        total_owed = sum((data['amount'] for data in owes_me.values()),
                         Decimal('0'))
        total_owing = sum((data['amount'] for data in i_owe.values()),
                          Decimal('0'))
        net_balance = total_owed - total_owing

        return SimpleNamespace(
            owes_me=owes_me,
            i_owe=i_owe,
            net_balance=net_balance
        )

    def _calculate_budget_summary(self, user_id, now, household_ids=None):
        """Calculate budget summary for the current month.

        Budgets are household property (D-20), so this takes the caller's whole
        household rather than the member-narrowed scope — a filter that narrowed
        the budget bar to one member would be claiming the budget itself is
        theirs. `household_ids` is passed in rather than recomputed so the two
        cannot drift; the default keeps the older callers working.
        """
        from src.utils.household import read_scope
        if household_ids is None:
            household_ids = read_scope(user_id)
        budgets = Budget.query.filter(Budget.user_id.in_(household_ids), Budget.active == True).all()

        # Use a namespace object so template can access with dot notation
        from types import SimpleNamespace

        budget_items = []
        total_budget = 0
        total_spent = 0
        over_budget_count = 0
        approaching_limit_count = 0

        for budget in budgets:
            # Calculate spending for this budget category
            month_start = datetime(now.year, now.month, 1)
            if now.month < 12:
                month_end = datetime(now.year, now.month + 1, 1)
            else:
                month_end = datetime(now.year + 1, 1, 1)

            expenses = Expense.query.filter(
                Expense.user_id == user_id,
                Expense.category_id == budget.category_id,
                Expense.date >= month_start,
                Expense.date < month_end
            ).all()

            spent = sum(e.amount for e in expenses if not hasattr(e, 'transaction_type') or e.transaction_type == 'expense')

            total_budget += budget.amount
            total_spent += spent

            percentage = (spent / budget.amount * 100) if budget.amount > 0 else 0

            # Count budgets that are over or approaching limit
            if percentage >= 100:
                over_budget_count += 1
            elif percentage >= 80:  # Approaching limit if at 80% or more
                approaching_limit_count += 1

            budget_items.append(SimpleNamespace(
                category=budget.category.name if budget.category else 'Unknown',
                budget=budget.amount,
                spent=spent,
                percentage=percentage
            ))

        return SimpleNamespace(
            total_budgets=len(budgets),
            total_budget=total_budget,
            total_spent=total_spent,
            over_budget=over_budget_count,
            approaching_limit=approaching_limit_count,
            budgets=budget_items
        )

    UNCATEGORISED_LABEL = 'Uncategorised'

    def _get_category_spending(self, expenses, expense_splits, start=None,
                               end=None, limit=6, transaction_type='expense',
                               amounts=None, display_code=None, by='name'):
        """Total spending per category over a window, highest first.

        `start`/`end` are inclusive datetime bounds; omitting both keeps the
        historical behaviour of reporting the current calendar month. They were
        added because /analytics/categories/top accepts start_date and end_date
        from the client and had no way to honour them — the Week/Month/Year
        selector on the Analytics page silently returned current-month figures
        for all three.

        `transaction_type` selects the direction, so the same aggregation backs
        the income breakdown as well as the spending one.
        """
        if start is None and end is None:
            now = datetime.now()
            start = datetime(now.year, now.month, 1)
            end = now

        # D-156. Two callers reach this with two different expense lists, so the
        # converted amounts are passed in when the caller already built them and
        # derived here when it did not — rather than each caller doing its own
        # arithmetic, which is how the dashboard and the category pie would end up
        # disagreeing about the same rows.
        rates = RateTable()
        if display_code is None:
            display_code = rates.base_code
        if amounts is None:
            amounts = rates.amounts_for(expenses, display_code)

        category_totals = {}

        def add(name, amount, color, icon, category_id=None):
            """Accumulate into the bucket for `name`.

            *** THE BUCKET REMEMBERS WHICH CATEGORY IDS IT MERGED. ***
            Buckets are keyed by NAME on purpose — two housemates each with a
            "Groceries" category are one slice of one household's spending,
            and splitting them by id would be the wrong picture. But that
            leaves a slice a caller cannot ask a follow-up question about: it
            has a label and no handle. The flow diagram's drill-down needs
            exactly the set that was merged, or it shows the wrong rows --
            one id misses the housemate's, and a parent-and-children rollup
            (which this function does NOT do) would exceed the slice.
            """
            # `by='id'` (the Categories page): one bucket per category id, so two housemates' "Groceries" stay two
            # rows on a page that lists categories; the name stays the default for charts.
            key = category_id if by == 'id' and category_id is not None else name
            bucket = category_totals.setdefault(
                key, {'name': name, 'amount': 0, 'color': color, 'icon': icon, 'ids': []})
            bucket['amount'] += amount
            if category_id is not None and category_id not in bucket['ids']:
                bucket['ids'].append(category_id)

        # *** ONLY CATEGORIES THE READER MAY SEE ARE NAMED (review 2026-12-11). *** A row written before the category
        # write check can point at another household's category; it counts as uncategorised here, as it already
        # does in the spending summary, rather than printing that category's name, colour and icon.
        from src.utils.household import current_viewer_ids
        readable_owners = {str(u) for u in current_viewer_ids()}

        def readable(category):
            return category is not None and str(category.user_id) in readable_owners

        for expense in expenses:
            if getattr(expense, 'transaction_type', 'expense') != transaction_type:
                continue

            if start is not None and expense.date < start:
                continue
            if end is not None and expense.date > end:
                continue

            # A category split is a fraction of the same row and carries the same
            # currency, so it converts with the row's code — not with the map, which
            # is keyed by expense and holds the whole amount.
            row_code = rates.code_of(expense)
            row_amount = amounts.get(expense.id, expense.amount)

            if expense.category_splits:
                for split in expense.category_splits:
                    split_amount = rates.convert(split.amount, row_code, display_code)
                    if readable(split.category):
                        add(split.category.name, split_amount,
                            split.category.color, split.category.icon,
                            split.category.id)
                    else:
                        # A split with no category still spent money. Dropping it
                        # made the pie's slices sum to less than the reported
                        # total with no indication anything was missing.
                        add(self.UNCATEGORISED_LABEL, split_amount, None, None)
            elif readable(expense.category):
                add(expense.category.name, row_amount,
                    expense.category.color, expense.category.icon,
                    expense.category.id)
            else:
                add(self.UNCATEGORISED_LABEL, row_amount, None, None)

        sorted_categories = sorted(
            [
                {
                    'name': data['name'],
                    'amount': round(data['amount'], 2),
                    'color': data['color'],
                    'icon': data['icon'],
                    # The handle the drill-down asks with. A slice with an
                    # empty list is Uncategorised — a real slice, and the one
                    # a reader most wants explained.
                    'ids': data['ids'],
                }
                for data in category_totals.values()
            ],
            key=lambda x: x['amount'],
            reverse=True
        )

        return sorted_categories[:limit] if limit else sorted_categories

    def get_top_categories(self, user_id, limit=8, start=None, end=None,
                           transaction_type='expense', scope_ids=None,
                           display_code=None):
        """Category totals for one date window, without the dashboard payload.

        /analytics/categories/top used to call get_dashboard_data, which loads
        every household transaction since January 1st of the current year to
        build twenty other fields the caller discards. This queries the window
        the caller actually asked for.
        """
        from src.utils.household import read_scope, scope_query

        household_ids = scope_ids or read_scope(user_id)

        # Attribution is the ACCOUNT's owner (owner decision 2026-08-06), so this
        # is the transactions list's own predicate rather than a second one.
        # `split_with` no longer answers "whose row is this" anywhere.
        query = scope_query(household_ids).filter(
            Expense.transaction_type == transaction_type)
        if start is not None:
            query = query.filter(Expense.date >= start)
        if end is not None:
            query = query.filter(Expense.date <= end)

        # *** THE CALLER MAY NAME THE CURRENCY, AND THE REPORT EMAIL MUST. ***
        #
        # The display currency follows the READER — `get_base_currency` prefers the
        # user's own default and falls back to the system base, which is the rule the
        # dashboard's own `base_currency` block uses. But the report card labels its
        # figures with `default_currency_for(user_id)`, and the two rules can differ
        # for a user whose `default_currency_code` names a currency with no row: one
        # falls back to the system base, the other returns the dangling code. Letting
        # each side pick its own would be D-156 rebuilt inside D-156's fix, so the
        # caller that owns the label passes the code that will appear beside the
        # number.
        if display_code is None:
            from src.utils.helpers import get_base_currency
            display_code = get_base_currency(db.session.get(User, user_id))['code']

        return self._get_category_spending(
            query.all(), {}, start=start, end=end, limit=limit,
            transaction_type=transaction_type, display_code=display_code)

    def get_spending_trends(self, user_id, months=6, scope_ids=None):
        """Get spending trends over time"""
        from src.utils.household import read_scope, scope_query
        from src.utils.helpers import get_base_currency
        household_ids = scope_ids or read_scope(user_id)
        rates = RateTable()
        display_code = get_base_currency(db.session.get(User, user_id))['code']
        trends = []
        for i in range(months):
            month_date = datetime.now() - timedelta(days=30*i)
            expenses = scope_query(household_ids).filter(
                Expense.date >= datetime(month_date.year, month_date.month, 1),
                # Parenthesised: without them the conditional swallowed the comparison and December's
                # filter was a bare datetime (500 all month; tests/integration/test_trends_in_december.py).
                Expense.date < (datetime(month_date.year, month_date.month + 1, 1) if month_date.month < 12
                                else datetime(month_date.year + 1, 1, 1))
            ).all()
            # D-156: the same rule as every other figure. Built inside the loop
            # rather than hoisted because `RateTable` reads the currencies table
            # once per instance and the loop runs at most `months` times.
            total = sum((rates.amount_of(e, display_code) for e in expenses),
                        Decimal('0'))
            trends.append({'month': month_date.strftime('%Y-%m'), 'total': total})
        return trends

    def get_stats_data(self, user_id, scope_ids=None):
        """Get detailed statistics data"""
        # Get base dashboard data
        data = self.get_dashboard_data(user_id, scope_ids=scope_ids)

        # Add monthly_income for stats page
        from src.models.transaction import Expense
        from src.utils.household import read_scope, scope_query
        from sqlalchemy import or_

        household_ids = scope_ids or read_scope(user_id)

        # Get all expenses for the household
        # Attribution is the ACCOUNT's owner (owner decision 2026-08-06), so this
        # is the transactions list's own predicate rather than a second one.
        # `split_with` no longer answers "whose row is this" anywhere.
        expenses = scope_query(household_ids).all()

        # Pre-calculate splits
        expense_splits = {}
        for expense in expenses:
            expense_splits[expense.id] = expense.calculate_splits()

        # Track monthly income
        monthly_income_dict = {}

        for expense in expenses:
            # Only process income transactions
            if hasattr(expense, 'transaction_type') and expense.transaction_type == 'income':
                month_key = expense.date.strftime('%Y-%m')

                if month_key not in monthly_income_dict:
                    monthly_income_dict[month_key] = 0

                # Calculate user's portion of the income
                splits = expense_splits[expense.id]
                user_portion = 0

                if splits['payer']['id'] == user_id:
                    user_portion = splits['payer']['amount']
                else:
                    for split in splits['splits']:
                        if split['id'] == user_id:
                            user_portion = split['amount']
                            break

                monthly_income_dict[month_key] += user_portion

        # Create monthly_income array in same order as monthly_labels
        monthly_income = []
        for label in data.get('monthly_labels', []):
            # Convert label back to month_key format (YYYY-MM)
            # If monthly_labels are already in YYYY-MM format, use directly
            # Otherwise parse the format from the dashboard
            month_key = label
            monthly_income.append(monthly_income_dict.get(month_key, 0))

        # Add to data dictionary
        data['monthly_income'] = monthly_income

        # Add category analysis data
        category_names = []
        category_totals = []

        # Get top categories from the existing category spending
        top_categories = data.get('top_categories', [])
        for cat in top_categories[:8]:  # Top 8 categories
            category_names.append(cat['name'])
            category_totals.append(cat['amount'])

        data['category_names'] = category_names
        data['category_totals'] = category_totals

        # Add tag data (empty for now, can be implemented later)
        data['tag_names'] = []
        data['tag_totals'] = []
        data['tag_colors'] = []

        # Add financial ratios (simple defaults for now)
        data['liquidity_ratio'] = 0
        data['account_growth'] = 0
        data['spending_trend'] = 0  # Could calculate actual trend if needed

        # Add net_balance from IOU data if available
        if 'iou_data' in data and hasattr(data['iou_data'], 'net_balance'):
            data['net_balance'] = data['iou_data'].net_balance
        else:
            data['net_balance'] = 0

        return data

    def get_cashflow_data(self, user_id, months=6, scope_ids=None):
        """Get cash flow data for the last N months"""
        from sqlalchemy import or_
        from datetime import datetime, timedelta
        from calendar import month_abbr
        from src.utils.household import read_scope, scope_query

        household_ids = scope_ids or read_scope(user_id)

        # Get all transactions for the household
        # Attribution is the ACCOUNT's owner (owner decision 2026-08-06), so this
        # is the transactions list's own predicate rather than a second one.
        # `split_with` no longer answers "whose row is this" anywhere.
        expenses = scope_query(household_ids).all()

        # Pre-calculate splits
        expense_splits = {}
        for expense in expenses:
            expense_splits[expense.id] = expense.calculate_splits()

        # Calculate last N months
        now = datetime.now()
        monthly_data = []

        for i in range(months - 1, -1, -1):
            # Calculate month
            target_date = now - timedelta(days=30*i)
            month_start = datetime(target_date.year, target_date.month, 1)

            if target_date.month < 12:
                month_end = datetime(target_date.year, target_date.month + 1, 1)
            else:
                month_end = datetime(target_date.year + 1, 1, 1)

            # Calculate totals for this month
            income = 0
            expense_total = 0

            for expense in expenses:
                if expense.date >= month_start and expense.date < month_end:
                    splits = expense_splits[expense.id]
                    user_share = 0

                    # Find user's share
                    if splits['payer']['id'] == user_id:
                        user_share = splits['payer']['amount']
                    else:
                        for split in splits['splits']:
                            if split['id'] == user_id:
                                user_share = split['amount']
                                break

                    # Categorize by transaction type
                    if hasattr(expense, 'transaction_type'):
                        if expense.transaction_type == 'income':
                            income += user_share
                        elif expense.transaction_type == 'expense':
                            expense_total += user_share
                    else:
                        # Default to expense if no type
                        expense_total += user_share

            savings = income - expense_total

            monthly_data.append({
                'month': month_abbr[target_date.month],
                'income': round(income, 2),
                'expenses': round(expense_total, 2),
                'savings': round(savings, 2)
            })

        return monthly_data

    def get_monthly_comparison(self, user_id, months=6, scope_ids=None):
        """Get month-over-month comparison with percentage changes"""
        # Get cashflow data (already calculates monthly income/expenses)
        cashflow = self.get_cashflow_data(user_id, months, scope_ids=scope_ids)

        result = []
        for i, month_data in enumerate(cashflow):
            comparison = {
                'month': month_data['month'],
                'income': month_data['income'],
                'expenses': month_data['expenses'],
                'net': month_data['savings'],
                'income_change_pct': 0.0,
                'expenses_change_pct': 0.0,
                'net_change_pct': 0.0,
            }

            # Calculate % change vs previous month
            if i > 0:
                prev = cashflow[i - 1]

                # Income change %
                if prev['income'] > 0:
                    comparison['income_change_pct'] = round(
                        ((month_data['income'] - prev['income']) / prev['income']) * 100, 1
                    )
                elif month_data['income'] > 0:
                    # Previous was 0, current has income = infinite growth, cap at 100%
                    comparison['income_change_pct'] = 100.0

                # Expenses change %
                if prev['expenses'] > 0:
                    comparison['expenses_change_pct'] = round(
                        ((month_data['expenses'] - prev['expenses']) / prev['expenses']) * 100, 1
                    )
                elif month_data['expenses'] > 0:
                    # Previous was 0, current has expenses
                    comparison['expenses_change_pct'] = 100.0

                # Net change % (more complex due to positive/negative values)
                prev_savings = prev['savings']
                curr_savings = month_data['savings']

                if prev_savings != 0:
                    comparison['net_change_pct'] = round(
                        ((curr_savings - prev_savings) / abs(prev_savings)) * 100, 1
                    )
                elif curr_savings != 0:
                    # Previous was 0, use simplified comparison
                    comparison['net_change_pct'] = 100.0 if curr_savings > 0 else -100.0

            result.append(comparison)

        return result

    def _liquid_assets(self, user_id, scope_ids=None):
        """Cash a user could actually reach this week.

        *** CHECKING AND SAVINGS ONLY, AND POSITIVE BALANCES ONLY. *** An
        investment is not an emergency fund — selling it takes days and may
        crystallise a loss — and a credit card's negative balance is a debt,
        not a negative buffer. Both exclusions are the point: a figure that
        counts a brokerage account as "three months of expenses" tells
        somebody they are safe when they are not.
        """
        from src.models.account import Account
        from src.utils.household import read_scope

        # `read_scope` is what every other figure on this page is scoped by —
        # the same helper `get_dashboard_data` uses — so the buffer covers the
        # same people as the expenses it is divided by. Scoping the two
        # differently is how a ratio comes to describe two households.
        household_ids = scope_ids or read_scope(user_id)
        accounts = Account.query.filter(Account.user_id.in_(household_ids)).all()
        total = Decimal('0')
        for account in accounts:
            if account.type in ('checking', 'savings'):
                balance = Decimal(str(account.balance or 0))
                if balance > 0:
                    total += balance
        return total

    def _essential_monthly_spend(self, user_id, scope_ids=None):
        """What a month of essentials costs — the divisor an emergency fund needs.

        *** THE OLD DIVISOR WAS `total_expenses / 12` AND IT WAS NOT A MONTH OF
        ANYTHING. *** Measured on the demo: that produced 591.85 for a
        household spending 2,892.52 a month, because the numerator is not a
        full year's expenses. Paired with the 30% asset guess the two errors
        partly cancelled and the headline looked plausible; fixing only the
        guess took it from 4.1 months to 13.5, which is the dangerous
        direction — telling somebody they are safe when they are not.

        *** ESSENTIALS, NOT EVERYTHING. *** An emergency fund covers what
        arrives whatever you do. finPal knows which categories those are:
        `spending_type == 'fixed'`, the same field the Budgets page groups by.
        Flexible spending is what you would cut in an emergency, so counting
        it makes the buffer look shorter than it is.

        Falls back to the observed monthly average when nothing is sorted yet,
        and returns `None` when there is nothing to measure — never a zero,
        which would divide into an infinite runway.
        """
        from src.models.category import Category
        from src.models.transaction import Expense
        from src.utils.household import read_scope

        household_ids = scope_ids or read_scope(user_id)
        first_of_this = datetime.utcnow().replace(
            day=1, hour=0, minute=0, second=0, microsecond=0)
        last_month_end = first_of_this - timedelta(seconds=1)
        last_month_start = last_month_end.replace(
            day=1, hour=0, minute=0, second=0, microsecond=0)

        rows = (Expense.query
                .filter(Expense.user_id.in_(household_ids),
                        Expense.date >= last_month_start,
                        Expense.date <= last_month_end,
                        Expense.transaction_type == 'expense')
                .all())
        if not rows:
            return None

        types = {c.id: c.spending_type for c in Category.query.filter(
            Category.user_id.in_(household_ids)).all()}
        fixed = Decimal('0')
        total = Decimal('0')
        for row in rows:
            amount = Decimal(str(row.amount or 0))
            total += amount
            if types.get(row.category_id) == 'fixed':
                fixed += amount

        if fixed > 0:
            return fixed
        # Nothing sorted yet: the whole month is the honest stand-in, and it
        # errs SHORT (a bigger divisor, fewer months) rather than long.
        return total or None

    def get_financial_health(self, user_id, scope_ids=None):
        """Calculate financial health metrics"""
        from datetime import datetime

        # Get dashboard data for base calculations
        dashboard_data = self.get_dashboard_data(user_id, scope_ids=scope_ids)

        total_income = dashboard_data.get('total_income', 0)
        total_expenses = dashboard_data.get('total_expenses_only', 0)
        total_assets = dashboard_data.get('total_assets', 0)
        total_debts = dashboard_data.get('total_debts', 0)
        net_savings = total_income - total_expenses

        # Calculate savings rate
        savings_rate = 0
        if total_income > 0:
            savings_rate = round((net_savings / total_income) * 100, 1)

        # Calculate debt-to-income ratio
        debt_to_income = 0
        if total_income > 0:
            # Assume monthly debt payments are roughly 5% of total debt
            # D-58: `Decimal * float` raises, so these four rule-of-thumb ratios
            # are written as exact fractions rather than binary-float literals.
            # They are heuristics either way; the change is the type, not the rule.
            monthly_debt_payment = total_debts * Decimal('0.05')
            debt_to_income = round(monthly_debt_payment / (total_income / 12), 2) if total_income > 0 else 0

        # Calculate emergency fund months
        #
        # *** LIQUID ASSETS ARE SUMMED, NOT GUESSED AT 30%. *** This read
        # `total_assets * Decimal('0.3')` with the comment "Assume liquid
        # assets are 30% of total assets". Measured on the demo: demo1 holds
        # 5,000.00 in checking and 3,000.00 in savings, so the knowable figure
        # is 8,000.00 and the guess produced 2,400.00 — the headline was
        # understating their buffer by 3.3x. Which accounts are liquid is not
        # something finPal has to estimate; `Account.type` says so.
        #
        # The other rule-of-thumb ratios in this method are heuristics over
        # figures nobody can know (what share of a debt is paid monthly). This
        # one was a heuristic over a figure sitting in the database, which is
        # the fabricated-figures shape rather than an honest approximation.
        emergency_fund_months = 0
        monthly_need = self._essential_monthly_spend(user_id, scope_ids)
        if monthly_need and monthly_need > 0:
            liquid_assets = self._liquid_assets(user_id, scope_ids)
            emergency_fund_months = round(liquid_assets / monthly_need, 1)

        # Calculate liquidity ratio (current assets / current liabilities)
        liquidity_ratio = 0
        if total_debts > 0:
            # Assume 30% of assets are liquid and 50% of debts are current
            current_assets = total_assets * Decimal('0.3')
            current_liabilities = total_debts * Decimal('0.5')
            liquidity_ratio = round(current_assets / current_liabilities, 1) if current_liabilities > 0 else 0
        else:
            liquidity_ratio = 5.0  # Very high liquidity if no debt

        # Calculate actual weighted-average investment return from stored prices
        investment_return = self._calculate_investment_return(user_id)

        return {
            'totalIncome': round(total_income, 2),
            'totalExpenses': round(total_expenses, 2),
            'netSavings': round(net_savings, 2),
            'savingsRate': savings_rate,
            'debtToIncome': debt_to_income,
            'emergencyFundMonths': emergency_fund_months,
            'liquidityRatio': liquidity_ratio,
            'investmentReturn': investment_return
        }

    def _calculate_investment_return(self, user_id):
        """
        Compute the user's weighted-average investment return (%) using stored
        current_price and purchase_price values.

        Weighting is by cost basis (shares × purchase_price) so larger positions
        have more influence on the result.

        Returns None when the user holds no priced positions. It used to return
        7.5, which showed a fresh user a 7.5% portfolio return on an empty
        portfolio — an invented number presented as their own performance.
        Callers must render the absence, not a default.
        """
        from src.models.investment import Portfolio, Investment

        portfolios = Portfolio.query.filter_by(user_id=user_id).all()
        # Both receive `shares * price`, which is `Decimal` since D-58.
        total_cost = Decimal('0')
        total_current = Decimal('0')

        for portfolio in portfolios:
            for inv in portfolio.investments:
                if inv.purchase_price and inv.purchase_price > 0 \
                        and inv.current_price and inv.current_price > 0:
                    cost = inv.shares * inv.purchase_price
                    current = inv.shares * inv.current_price
                    total_cost += cost
                    total_current += current

        if total_cost > 0:
            return round(((total_current - total_cost) / total_cost) * 100, 2)

        return None  # No priced positions — there is no return to report

    def get_networth_trend(self, user_id, months=12, scope_ids=None):
        """Net worth over the months we have data for. Never more than that.

        There used to be a synthetic fallback that manufactured a 12-month series
        from the current balances whenever fewer than `months` real months
        existed — which was almost always, because the underlying trend only
        emits months containing transactions. It was also inverted:
        `growth_factor = (months - i - 1) * 0.02` gave the oldest month a factor
        of 0 and the newest 0.22, so assets were divided by 1.22 at the present
        day and the chart showed net worth declining steadily to today. The final
        datapoint did not even equal the `total_assets` computed a few lines
        above it.

        A short honest series is better than a long invented one, so this returns
        only real months, and the newest point is pinned to the totals the rest
        of the payload reports. An empty list is a valid answer; the caller shows
        an empty state.
        """
        dashboard_data = self.get_dashboard_data(user_id, scope_ids=scope_ids)

        current_assets = dashboard_data.get('total_assets', 0) or 0
        current_liabilities = dashboard_data.get('total_debts', 0) or 0

        trend_months = dashboard_data.get('asset_trends_months') or []
        assets_series = dashboard_data.get('asset_trends') or []
        debts_series = dashboard_data.get('debt_trends') or []

        if not trend_months:
            return []

        # Most recent `months` points, however few that is.
        window = trend_months[-months:]
        offset = len(trend_months) - len(window)

        trend_data = []
        for position, label in enumerate(window):
            index = offset + position
            assets = assets_series[index] if index < len(assets_series) else current_assets
            liabilities = debts_series[index] if index < len(debts_series) else current_liabilities

            trend_data.append({
                'month': label,
                'netWorth': round(assets - liabilities, 2),
                'assets': round(assets, 2),
                'liabilities': round(liabilities, 2)
            })

        # The newest point is now, so it must agree with the totals shown on the
        # cards beside the chart. Otherwise the two contradict each other on the
        # same screen.
        trend_data[-1] = {
            'month': trend_data[-1]['month'],
            'netWorth': round(current_assets - current_liabilities, 2),
            'assets': round(current_assets, 2),
            'liabilities': round(current_liabilities, 2)
        }

        return trend_data

    def current_month_income(self, user_id, scope_ids=None):
        """Income recorded in the CURRENT calendar month, or None if there is none.

        *** None MEANS "finPal DOES NOT KNOW", AND IT IS NOT 0.0. *** Zero is a
        claim that the user earned nothing this month; None says nothing has been
        recorded yet. The budget page turns the first into "-$1,400 left to
        budget" and the second into "income not recorded yet", and only one of
        those is true of somebody who has not been paid on the 3rd.

        *** MEASURED ON THE LIVE DEMO, 2026-09-10: total_income 9950,
        current_month_income 0 *** -- every seeded income row is in an earlier
        month. So this is the demo's actual shape, not a hypothetical.

        *** THIS DELIBERATELY DOES NOT CALL `get_dashboard_data`, WHICH COMPUTES
        THE SAME FIGURE. *** That method calls `sync_investments_with_accounts`
        (service.py:87), a WRITE, and a budget page load has no business
        triggering an investment sync. The duplication is instead pinned by a
        test asserting the two agree on the same fixture -- one rule with a gate,
        rather than two implementations drifting.

        Scope and currency follow the dashboard exactly: `read_scope`/`scope_query`
        for whose money this is, and `RateTable` into the reader's base currency,
        because a figure must be restated in the currency that labels it (D-156).
        """
        now = datetime.now()
        month_start = datetime(now.year, now.month, 1)
        total = self.income_between(user_id, month_start, None, scope_ids=scope_ids)
        if total is None:
            return None
        # float, not Decimal: the budget overview subtracts a float planned total from this.
        return round(float(total), 2)

    def income_between(self, user_id, start, end=None, scope_ids=None):
        """Income recorded from `start` to `end` (inclusive; open-ended when None), or None if none.

        *** THE ONE "WHAT CAME IN" (UI audit 2026-11-20, P1-5). *** The Dashboard's month,
        the budget page's income and the short lessons' "Came in" all read this, so for the
        same window and the same people they cannot disagree. The lessons used to sum
        `Expense.amount` raw, so a row in another currency was added as if it were dollars.

        Scope follows the dashboard (`read_scope`/`scope_query`) unless the caller passes
        `scope_ids` (the lessons pass the person alone); amounts are converted with
        `RateTable` into the reader's base currency (D-156). Returns a Decimal.
        """
        from src.utils.helpers import get_base_currency
        from src.utils.household import read_scope, scope_query
        from src.models.user import User

        current_user = db.session.get(User, user_id)
        base_currency = get_base_currency(current_user)

        if scope_ids is None:
            scope_ids = read_scope(user_id)

        query = (scope_query(scope_ids)
                 .filter(Expense.date >= start)
                 .filter(Expense.transaction_type == 'income'))
        if end is not None:
            query = query.filter(Expense.date <= end)
        rows = query.all()

        if not rows:
            return None

        rates = RateTable()
        amounts = rates.amounts_for(rows, base_currency['code'])
        return sum((Decimal(str(amounts[row.id])) for row in rows), Decimal('0'))
