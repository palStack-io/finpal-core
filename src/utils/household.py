"""
Household utility
One finPal instance = one household. All users share the same data.

**A demo account is a row on the instance but is NOT a household member**, and that
distinction is the whole subject of this module. `get_all_user_ids()` does not make
it: it returns every user, demo accounts included. Demo accounts ship with a
**published** password (`src/services/demo/service.py`) and sign in through the
ordinary `/auth/login`, so on any instance running `DEMO_MODE=true` anyone who knows
those credentials is inside any permission keyed to that function. That is exactly
how D-42 happened — one hour after D-20 made categories household property, a demo
login could rename and delete the real household's categories.

So there are three functions here and choosing between them is a decision:

  * `get_all_user_ids()` — every user, demo included. It has ~38 callers (accounts,
    budgets, every analytics query) and some of them may want demo rows so the demo
    experience works at all. **Left exactly as it was**; narrowing it globally is a
    change to make with all 38 in view, not a tidy-up.
  * `household_user_ids()` — the real household. Promoted here from
    `CategoryService`, where D-42's fix first introduced it, so that the next
    permission does not re-derive it slightly differently.
  * `visible_user_ids(caller_id)` — what a *particular* caller may see, which is the
    one a route almost always wants. It collapses to the caller alone for a demo
    account, which keeps the sandbox symmetric: a demo visitor must not reach the
    household's data, and the household must not delete the rows a demo persona is
    built from, or the tour breaks for the next visitor.

**Use `visible_user_ids` for both the list and the detail of a resource, or they
disagree.** A list built from `get_all_user_ids()` beside a detail route built from
`household_user_ids()` puts a row on screen that its viewer cannot open — which is
D-43, the defect the account work exists to fix.
"""

from src.models.user import User


def get_all_user_ids():
    """Every user ID on this instance, **including demo accounts**.

    Prefer `household_user_ids()` or `visible_user_ids()` for anything that decides
    a permission. See this module's docstring for why.
    """
    return [u.id for u in User.query.with_entities(User.id).all()]


def household_user_ids():
    """The real household: everyone on the instance except demo accounts."""
    return [u.id for u in User.query.with_entities(User.id)
            .filter(User.is_demo_user.isnot(True)).all()]


def is_demo_user(user_id):
    """Whether this id belongs to a demo account."""
    return bool(User.query.with_entities(User.is_demo_user)
                .filter_by(id=user_id).scalar())


def is_household_member(user_id):
    """Whether an id may be assigned ownership of household property.

    False for a demo account and False for an id that is not on the instance at
    all — an owner picker must refuse both, and refuse them the same way.
    """
    if not user_id:
        return False
    row = User.query.with_entities(User.is_demo_user).filter_by(id=user_id).first()
    if row is None:
        return False
    return not bool(row[0])


def on_the_same_side(user_a, user_b):
    """Whether two ids sit on the same side of the demo boundary (D-94).

    For membership of a *shared* thing — a group — where the household and the sandbox each
    need to work internally but must never mix. True for two household members, true for two
    demo accounts, **False for one of each**, and False if either id is not on the instance.

    *** THIS IS NOT `is_household_member` ON BOTH SIDES, AND THE DIFFERENCE IS DELIBERATE. ***
    `is_household_member(a) and is_household_member(b)` is the right rule for *ownership* of
    household property, which is why `accounts.py` uses it (D-81): a demo account may not own
    household rows at all. Applied to group membership it would forbid **demo-to-demo** adds
    and break the public demo, whose seeded groups are multi-member. What the sandbox actually
    requires is symmetry (D-42): household property must not reach a demo persona, and demo
    rows must not reach the household. That is this predicate, not that one.
    """
    if not user_a or not user_b:
        return False
    rows = {u.id: bool(u.is_demo_user) for u in
            User.query.with_entities(User.id, User.is_demo_user)
            .filter(User.id.in_([user_a, user_b])).all()}
    # An id that is not on the instance has no side, so it can never match one.
    if user_a not in rows or user_b not in rows:
        return False
    return rows[user_a] == rows[user_b]


def same_side_user_ids(caller_id):
    """`on_the_same_side` as a SET, for use in a query.

    Lives here, next to the pairwise form, so there is one definition of "the same
    side of the demo boundary" rather than two -- a filter built ad hoc in a
    handler is exactly the drift D-18 was opened to remove.

    *** THIS IS NOT `visible_user_ids`, AND THE DIFFERENCE IS THE PUBLIC DEMO. ***
    `visible_user_ids` collapses a demo caller to ITSELF, which is right for reading
    a housemate's money and wrong for a *shared* thing: on the public demo, one demo
    persona must be able to see the household goal another demo persona owns. Use
    this only for shared things, never to widen a read of owned data.
    """
    if not caller_id:
        return []
    caller = User.query.with_entities(User.is_demo_user).filter_by(
        id=caller_id).first()
    # An id that is not on the instance has no side, so nothing matches it.
    if caller is None:
        return []
    # `is_(True)` / `isnot(True)`, never `== False`. `User.is_demo_user` is NULLABLE
    # with a PYTHON-side default, so a row written by anything other than the ORM --
    # a seed script, a backfill, `psql` -- can hold NULL, and `== False` does not
    # match a NULL in SQL. `on_the_same_side` reads it as `bool(...)` in Python,
    # where NULL is False, so the two would disagree about exactly the rows the ORM
    # cannot create (D-155). `household_user_ids` above already uses this idiom.
    side = (User.is_demo_user.is_(True) if caller.is_demo_user
            else User.is_demo_user.isnot(True))
    return [u.id for u in User.query.with_entities(User.id).filter(side).all()]


def visible_user_ids(caller_id):
    """The user IDs whose data `caller_id` may see.

    The household for a member; the caller alone for a demo account.

    **Reads only.** Seeing a housemate's account and being allowed to change it are
    different questions — see `can_manage_owned`.
    """
    if is_demo_user(caller_id):
        return [caller_id]
    return household_user_ids()


def current_viewer_ids():
    """`visible_user_ids` for whoever is making THIS request.

    Exists because the budget **arithmetic** needs the caller's scope and cannot be
    handed it: `spent` is produced inside `BudgetSchema.get_spent`, which marshmallow
    calls with the model instance and nothing else. The obvious alternative — stashing
    the caller on the schema's `context` — is not available, because `budgets_schema`
    is a module-level singleton shared across requests.

    **This is what D-66 got wrong.** `calculate_spent_amount` called
    `household_user_ids()` regardless of whose budget it was, so on an instance with
    demo accounts *and* one real user, every budget — including a demo's own —
    reported the REAL household's spending, and on an all-demo instance the set was
    empty and every budget read $0.00 and "on track" forever.

    Falls back to `household_user_ids()` outside a request (schedulers, shell), which
    is the pre-existing behaviour for those callers and is correct: no caller means no
    sandbox to respect.
    """
    try:
        from flask_jwt_extended import get_jwt_identity
        caller = get_jwt_identity()
    except Exception:
        caller = None
    if not caller:
        return household_user_ids()
    # A personal access token reads only its owner's data (D-50), so the arithmetic behind a list narrowed by
    # `read_scope` must narrow the same way: a budget's `spent` showed a housemate's spending through a token
    # until review 2026-12-11.
    return read_scope(caller)


def is_admin(user_id):
    """Whether this id is a household admin.

    `is_admin` is already the household's authority flag: `api/v1/team.py` gates
    adding, removing and re-roling members on it, `api/v1/import_sources.py` gates on
    it, and the first registered user gets it (`api/v1/auth.py`).
    """
    return bool(User.query.with_entities(User.is_admin)
                .filter_by(id=user_id).scalar())


def can_manage_owned(owner_id, caller_id, account_id=None):
    """Whether `caller_id` may MUTATE a thing owned by `owner_id`.

    **Owner or admin — owner decision, 2026-08-06.** Everyone in the household still
    *sees* every account and portfolio; only its owner and the admin may rename,
    reassign or delete it. Between 2026-08-06 and this change the deployed rule was
    "any household member", which let a housemate delete another member's account and
    null `account_id` across its entire transaction history.

    This is deliberately NOT the rule for categories. Categories are household
    property with no owner at all (D-20), so there is nothing for an owner check to
    key on. Accounts and investments are *assignable to a member*, and that is exactly
    what makes an owner check meaningful for them.

    It is also NOT the rule for SimpleFin sync, which stays household-scoped — see
    `SimpleFinService.sync_account`. Refreshing an account is driven by whoever holds
    the credential, not by who owns the money, and `SimpleFin.user_id` is unique per
    user; keying sync to the owner would leave a reassigned account syncable by nobody.

    Demo accounts collapse to plain ownership in both directions, keeping the sandbox
    symmetric (D-42): a demo visitor manages only its own rows, and no demo account is
    ever treated as an admin over real household data.

    *** CO-OWNERS ARE ADMITTED FOR ONE ACCOUNT, NOT FOR AN OWNER (B2/B3). ***
    `account_id` is optional so every existing two-argument caller keeps its exact
    meaning. When it is supplied, a row in `account_owners` for THAT account also
    grants management. Scoping to the account is the whole safety property: without
    it, co-owning one joint account would promote the partner to manager of every
    account the owner has -- the housemate-deletes-your-account defect with an extra
    step. Omitting it fails CLOSED: the two-argument question ("may this caller
    manage things owned by that owner") is one co-ownership does not answer.

    Deliberately NOT "anyone on the same side". `on_the_same_side` is the right
    predicate for reading a SHARED thing; it is the wrong one for mutating an OWNED
    thing, and conflating the two is what this function was tightened to stop.

    The demo check stays ABOVE the co-owner check, so D-42 wins over co-ownership in
    both directions: a demo persona co-owning a real account is still refused, and a
    real member co-owning a demo account is still refused.

    No verb carve-out. A co-owner may delete the joint account, which nulls
    `account_id` across its transaction history -- granted deliberately, because a
    co-owner is not a housemate (the owner named them on that specific account) and
    a per-verb rule is one nobody remembers, which is how two halves of a permission
    drift apart (D-99's shape).
    """
    if not owner_id or not caller_id:
        return False
    if owner_id == caller_id:
        return True
    if is_demo_user(owner_id) or is_demo_user(caller_id):
        return False
    if account_id is not None and _is_co_owner(account_id, caller_id):
        return True
    return is_admin(caller_id)


def _is_co_owner(account_id, user_id):
    """One row lookup. Kept private so nothing outside this module invents a
    second definition of co-ownership -- the duplication D-18 was opened for."""
    from src.extensions import db
    from src.models.associations import account_owners
    return db.session.execute(
        db.select(account_owners.c.user_id).where(
            account_owners.c.account_id == account_id,
            account_owners.c.user_id == user_id)).first() is not None


# --- Attribution ------------------------------------------------------------
#
# Promoted here from `api/v1/transactions.py` during D-18 item E, for the reason
# that file's own docstring gives: the predicate has to be written ONCE. The
# transactions list, the member filter and now the dashboard's figures are all
# built from it, so they cannot disagree about which rows a member owns. A second
# copy inside the analytics service is exactly what would let the list and the
# totals drift, which is the shape D-18 was opened for.


def owner_scope_filter(user_ids):
    """Rows attributed to any of `user_ids`.

    **A row belongs to whoever owns its ACCOUNT, full stop** — owner decision,
    2026-08-06. `split_with` stays in the product for settling up, and the group
    and settlement screens still read it, but it no longer answers "whose
    transaction is this". A row Alice paid for on her card and split with Bob is
    Alice's; Bob's share is a settlement matter, not an attribution one.

    The second clause is the orphan rule, and it is not defensive padding.
    `Expense.account_id` is nullable and
    `AccountRepository.nullify_account_on_transactions` nulls it across an
    account's entire history when the account is deleted, so account-less rows are
    reachable and permanent. They fall back to `Expense.user_id` — who entered the
    row — which is the only non-null field that can carry them.

    Because it reads `Account.user_id`, every caller must join `Account` in — see
    `scope_query`.
    """
    from sqlalchemy import and_, or_

    from src.models.account import Account
    from src.models.transaction import Expense

    return or_(
        Account.user_id.in_(user_ids),
        and_(Expense.account_id.is_(None), Expense.user_id.in_(user_ids)),
    )


def scope_query(user_ids):
    """`owner_scope_filter` with the outer join it depends on.

    The join must be OUTER: an inner join drops every account-less row before the
    orphan clause can catch it, which would silently hide rows rather than
    misattribute them. The ON clause is explicit because `Expense` has two foreign
    keys to `accounts` (`account_id` and `destination_account_id`) and SQLAlchemy
    cannot choose between them.
    """
    from src.models.account import Account
    from src.models.transaction import Expense

    return (Expense.query
            .outerjoin(Account, Expense.account_id == Account.id)
            .filter(owner_scope_filter(user_ids)))


def read_scope(user_id):
    """The user IDs a *read* by `user_id` may cover.

    `visible_user_ids`, never `household_user_ids` — it collapses to the caller
    alone for a demo account. Demo accounts ship with a published password, so a
    read keyed to the household puts the real household's money behind credentials
    that are in the repository. That is D-42, and this is the same guard one level
    down.

    **A personal access token stays caller-scoped — D-50.** Widening reads to the
    household would otherwise have widened them for PATs too, silently, as a side
    effect rather than a decision. `AgentAccess.tsx:386` promises the user in as
    many words: *"A token reads only your own data."* A PAT is a long-lived
    credential pasted into an MCP client or a script, so quietly handing it a
    housemate's money breaks a stated promise on exactly the surface where the
    promise matters most. `g.pat` is set by `api_auth_required` and is None for an
    ordinary session, which is what makes the two cases distinguishable at all.

    **This is what `analytics` was missing.** Every query in the analytics service
    scoped on `get_all_user_ids()`, which has no `is_demo_user` filter at all — so
    a demo login's figures covered the real household's money and vice versa. Same
    hole as D-42, one service over, and it had never been narrowed because nothing
    in analytics had a scope decision written down.
    """
    from flask import g

    if getattr(g, 'pat', None) is not None:
        return [user_id]
    return visible_user_ids(user_id)


def member_read_scope(user_id, member_id):
    """`read_scope`, optionally narrowed to one member.

    Returns `None` when `member_id` names someone outside the caller's scope. The
    caller answers **403** for that, never an empty list: an empty list is
    indistinguishable from "that member has nothing", and a filter that silently
    returns nothing for an id it refuses to honour is the affordance-that-lies
    shape D-18 exists to remove.
    """
    scope = read_scope(user_id)
    if member_id is None:
        return scope
    return [member_id] if member_id in scope else None

def default_currency_for(user_id, fallback='USD'):
    """The currency a new row should take when the client did not name one.

    #126: both `POST /accounts` and `build_transaction` fell back to the literal
    'USD' here, which overrode a profile that said something else — so a user whose
    default was EUR had to set it by hand on every account and every transaction.
    'USD' survives only as the last resort for a user row that has no preference
    recorded at all, which is what `register()` still writes.

    Lives beside the other user-scoped predicates rather than in either caller, so the
    two cannot drift; that duplication is what made the account colour defect (#123)
    land in two forms at once.
    """
    from src.models.user import User

    user = User.query.filter_by(id=user_id).first()
    if user is None:
        return fallback
    return getattr(user, 'default_currency_code', None) or fallback


def number_locale_for(user_id):
    """The user's BCP-47 number-format tag, or `None` for the app default.

    Beside `default_currency_for` for the reason that one gives: a server-rendered
    figure needs BOTH — the unit and the grouping — and a caller that reached for
    `User` itself would be a second place for the pair to drift. `None` is a real
    answer here and is NOT replaced with a fallback string: `format_money` reads it
    as "use the app default", and inventing `'en-US'` at this layer would make a
    user who never chose one indistinguishable from a user who chose American.
    """
    from src.models.user import User

    user = User.query.filter_by(id=user_id).first()
    return getattr(user, 'number_locale', None) if user else None


def display_name(user_id, name=None):
    """Something printable for a user, **never `None`** (D-154).

    `User.name` is `nullable=True` and nothing backfills it: registration writes
    `email.split('@')[0]` (`api/v1/auth.py:389`) but the OIDC path takes whatever the
    provider sent, and a row can be edited to empty. `api/v1/auth.py:777,823` already
    spell this fallback inline as `user.name or user.id.split('@')[0]`, which is the
    evidence that a null name is reachable rather than theoretical.

    *** IT IS HERE BECAUSE THE REPORT EMAIL CRASHED ON IT AND TOOK THE WHOLE HOUSEHOLD
    WITH IT. *** `render_html` escapes every name, and `html.escape(None)` raises
    `AttributeError`. The report's `household.names` block lists **every** member, so one
    nameless row stopped the report rendering for everyone on the instance, not just for
    that member — a one-row data condition silencing the entire cron.

    **Fixed at the payload boundary, deliberately, not in analytics.**
    `_calculate_iou_data` puts `payer.name` straight into its dict and the dashboard
    renders it in React, where `null` is an empty string and not a crash. Normalising
    there would change a payload two clients already consume, to fix a defect that only
    exists in the third. So the report builder normalises what it copies out, and the
    analytics contract is untouched.

    The two inline copies in `auth.py` are the same expression and are left alone: they
    sit in the login path, and consolidating them is not this change. If a third caller
    appears, use this one — D-145's "five copies, five disagreements" started this way.
    """
    if name:
        return name
    if not user_id:
        # `_calculate_iou_data` already answers 'Unknown' for a party whose user row
        # is gone, so this agrees with it rather than inventing a second wording.
        return 'Unknown'
    return str(user_id).split('@')[0]
