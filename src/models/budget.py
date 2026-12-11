"""
Budget model
"""

from datetime import datetime, timedelta
from src.extensions import db
from sqlalchemy import or_

class Budget(db.Model):
    __tablename__ = 'budgets'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.String(120), db.ForeignKey('users.id'), nullable=False)
    category_id = db.Column(db.Integer, db.ForeignKey('categories.id'), nullable=False)
    name = db.Column(db.String(100), nullable=True)  # Optional custom name for the budget
    amount = db.Column(db.Numeric(18, 2), nullable=False)
    period = db.Column(db.String(20), nullable=False)  # 'weekly', 'monthly', 'yearly'
    include_subcategories = db.Column(db.Boolean, default=True)
    start_date = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    is_recurring = db.Column(db.Boolean, default=True)
    active = db.Column(db.Boolean, default=True)
    rollover = db.Column(db.Boolean, default=False)  # Rollover unused budget to next period
    rollover_amount = db.Column(db.Numeric(18, 2), default=0)  # Amount rolled over from previous period
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    transaction_types = db.Column(db.String(100), default='expense')  # comma-separated list of types to include
    
    # Relationships
    user = db.relationship('User', backref=db.backref('budgets', lazy=True))
    category = db.relationship('Category', backref=db.backref('budgets', lazy=True))
    
    def get_current_period_dates(self):
        """Get start and end dates for the current budget period"""
        today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
        
        if self.period == 'weekly':
            start_of_week = today - timedelta(days=today.weekday())
            end_of_week = start_of_week + timedelta(days=6, hours=23, minutes=59, seconds=59)
            return start_of_week, end_of_week
            
        elif self.period == 'monthly':
            start_of_month = today.replace(day=1)
            if today.month == 12:
                end_of_month = today.replace(year=today.year + 1, month=1, day=1) - timedelta(seconds=1)
            else:
                end_of_month = today.replace(month=today.month + 1, day=1) - timedelta(seconds=1)
            return start_of_month, end_of_month
            
        elif self.period == 'yearly':
            start_of_year = today.replace(month=1, day=1)
            end_of_year = today.replace(year=today.year + 1, month=1, day=1) - timedelta(seconds=1)
            return start_of_year, end_of_year
            
        return today, today.replace(hour=23, minute=59, second=59)
    
    def calculate_spent_amount(self, year=None, month=None):
        """Calculate how much has been spent in this budget's category during the specified or current period"""
        from src.models.transaction import Expense, CategorySplit
        from src.models.category import Category

        # If year and month are provided, calculate dates for that specific month
        if year and month:
            from datetime import datetime
            from calendar import monthrange

            start_date = datetime(year, month, 1)
            last_day = monthrange(year, month)[1]
            end_date = datetime(year, month, last_day, 23, 59, 59)
        else:
            start_date, end_date = self.get_current_period_dates()
        
        if self.include_subcategories:
            subcategories = Category.query.filter_by(parent_id=self.category_id).all()
            # *** A CHILD WITH ITS OWN ACTIVE BUDGET IS COUNTED THERE, NOT AGAIN HERE. *** Rolling it up too counted
            # the same spending twice: a Groceries 132.90 sat in its own budget and again in Food & Dining's, and the
            # overview total disagreed with the ledger (transactions review, T-04).
            # Only budgets the caller can see decide this (core has no row-level security): someone else's budget on
            # a child category must not take that child out of this one.
            from src.utils.household import current_viewer_ids
            budgeted_children = {
                row.category_id for row in Budget.query.filter(
                    Budget.category_id.in_([c.id for c in subcategories] or [-1]),
                    Budget.user_id.in_(current_viewer_ids()),
                    Budget.active.is_(True), Budget.id != self.id).all()}
            subcategory_ids = [subcat.id for subcat in subcategories if subcat.id not in budgeted_children]

            category_filter = or_(
                Expense.category_id == self.category_id,
                Expense.category_id.in_(subcategory_ids) if subcategory_ids else False
            )
        else:
            category_filter = (Expense.category_id == self.category_id)
        
        # *** A BUDGET IS THE HOUSEHOLD'S — owner decision 2026-08-06, recorded in
        # AUDIT D-20 ("budget, categories and rest is for household"). Categories
        # were converged onto it then; this arithmetic never was, and the two
        # halves of budgeting have disagreed ever since.
        #
        # WHAT THIS USED TO DO, AND WHY BOTH HALVES WERE WRONG:
        #
        #   Expense.user_id == self.user_id      -- only rows the budget's owner
        #                                           TYPED IN, while the list
        #                                           endpoint above it has always
        #                                           been household-wide. Budgets
        #                                           were PRESENTED as the
        #                                           household's and COMPUTED as
        #                                           one person's.
        #
        #   then a split_with apportionment       -- the payer's share, or this
        #                                           user's slice of a split. That
        #                                           is THE ATTRIBUTION MODEL D-18
        #                                           RETIRED: "a row belongs to
        #                                           whoever owns its account, full
        #                                           stop; split_with settles up, it
        #                                           does not decide attribution."
        #
        # So Bob buying groceries on Alice's card counted against BOB and was
        # halved, while the transactions list, the dashboard and
        # `group_by=owner` all called it Alice's in full. Three surfaces on the
        # new model, one on the old.
        #
        # Household scope makes the apportionment meaningless as well as wrong:
        # if every member's spending counts, splitting a row between members and
        # then adding the pieces back up is the same number with extra steps —
        # and a lossy one, because `calculate_splits` rounds. Summing the
        # amounts once is both simpler and more exact.
        #
        # `household_user_ids()` and not `get_all_user_ids()`: the latter
        # INCLUDES DEMO ACCOUNTS by its own docstring. D-42 is the row where
        # that leaked, and it was fixed for categories only, deliberately, with
        # the other callers deferred. This is one of them.
        # `current_viewer_ids()` and not `household_user_ids()`: the latter ignores
        # WHO IS ASKING, which is D-66's second half. A demo account's own budget
        # reported the real household's spending, and on an all-demo instance the
        # set was empty so every budget read $0.00 and "on track" forever.
        from src.utils.household import current_viewer_ids

        household = current_viewer_ids()

        # *** D-183: THIS FILTER WAS MISSING AND A REFUND INCREASED YOUR SPEND. ***
        #
        # `transaction_types` has existed on this model since it was written, is
        # a comma-separated list, and DEFAULTS TO 'expense' -- a column the
        # schema wrote and nothing read. Without it an `income` row filed
        # against a budgeted category counted as money going out, and a refund
        # is normally recorded exactly that way: returning a £90 coat moved the
        # clothing figure UP by £90 instead of down. Measured before the fix:
        # 100 expense + 5000 income + 70 transfer on a 600 budget reported
        # 5170.00 spent and -4570.00 remaining.
        #
        # `or 'expense'` covers both NULL (rows written before the Python-side
        # default existed) and the empty string. A budget that deliberately
        # asks for 'expense,income' still gets both -- the defect was IGNORING
        # the column, not the value anyone put in it.
        wanted = [t.strip() for t in (self.transaction_types or 'expense').split(',')
                  if t.strip()] or ['expense']

        expenses = Expense.query.filter(
            Expense.user_id.in_(household),
            Expense.date >= start_date,
            Expense.date <= end_date,
            Expense.transaction_type.in_(wanted),
            category_filter
        ).all()

        # D-58: a `Decimal` accumulator, because every amount added to it is now
        # `Decimal` and `float += Decimal` raises rather than converting. Started
        # as `0.0` before, which is what made this the loudest site in the suite.
        from decimal import Decimal
        total_spent = Decimal('0')

        for expense in expenses:
            # A row whose amount is carried by CategorySplit rows is counted
            # below instead, or it would be counted twice.
            if expense.has_category_splits:
                continue
            total_spent += expense.amount

        if self.include_subcategories:
            category_ids = [self.category_id] + subcategory_ids
        else:
            category_ids = [self.category_id]

        category_splits = CategorySplit.query.join(
            Expense, CategorySplit.expense_id == Expense.id
        ).filter(
            Expense.user_id.in_(household),
            Expense.date >= start_date,
            Expense.date <= end_date,
            # *** THE SAME D-183 FILTER, EIGHT LINES BELOW THE OTHER ONE. ***
            # This method runs TWO queries and the first fix only reached the
            # first, so a refund whose amount is carried by CategorySplit rows
            # still counted as spending -- 190.00 where 100.00 was correct.
            # Fixing the reported half is not fixing the defect (D-99).
            Expense.transaction_type.in_(wanted),
            CategorySplit.category_id.in_(category_ids)
        ).all()

        for cat_split in category_splits:
            total_spent += cat_split.amount

        return total_spent
    
    def get_spent(self):
        """Alias for calculate_spent_amount() for schema compatibility"""
        return self.calculate_spent_amount()

    def get_remaining(self):
        """Alias for get_remaining_amount() for schema compatibility"""
        return self.get_remaining_amount()

    def get_percentage(self):
        """Alias for get_progress_percentage() for schema compatibility"""
        return self.get_progress_percentage()

    def get_remaining_amount(self):
        """Calculate remaining budget amount including rollover"""
        total_budget = self.amount + (self.rollover_amount if self.rollover else 0)
        return total_budget - self.calculate_spent_amount()

    def get_total_budget(self):
        """Get total budget including rollover amount"""
        return self.amount + (self.rollover_amount if self.rollover else 0)

    def get_progress_percentage(self):
        spent = self.calculate_spent_amount()
        total_budget = self.get_total_budget()
        if total_budget <= 0:
            return 100
        percentage = (spent / total_budget) * 100
        return min(percentage, 100)

    def get_status(self):
        """Return the budget status: 'under', 'approaching', 'over'"""
        percentage = self.get_progress_percentage()
        if percentage >= 100:
            return 'over'
        elif percentage >= 80:
            return 'approaching'
        else:
            return 'under'
