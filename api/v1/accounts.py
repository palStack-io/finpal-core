"""Accounts API endpoints"""
from flask import request, current_app
from flask_restx import Namespace, Resource, fields, reqparse
from werkzeug.datastructures import FileStorage
from flask_jwt_extended import jwt_required, get_jwt_identity
from src.utils.messages import GENERIC_ERROR
from src.models.account import Account
from src.extensions import db
from schemas import account_schema, accounts_schema
from schemas.input_schemas import account_input
from src.utils.validation import validate_request, validation_error_response
from src.utils.household import visible_user_ids, is_household_member, can_manage_owned
from src.utils.money import is_a_known_currency
from src.repositories.account import AccountRepository
from src.services.account.service import AccountService
from datetime import datetime
import logging
from src.models.personal_access_token import SCOPE_READ
from src.utils.api_auth import api_auth_required
from src.utils.household import default_currency_for

logger = logging.getLogger(__name__)

# Create namespace
ns = Namespace('accounts', description='Account operations')

# Define request/response models
#
# This is the body POST and PUT advertise via `@ns.expect`, so it has to be a
# body that works. It listed two fields that were never real (AUDIT.md D-05):
#
#   'account_number'  no column on Account, no handler, nothing anywhere. The
#                     mobile form had an "Account Number (last 4 digits)" input
#                     because of this line, and every value typed into it was
#                     discarded on save.
#   'is_active'       also not a column. The nearest real thing is `status`
#                     ('active' / 'inactive' / 'closed'), which no write handler
#                     accepts, so advertising a boolean spelling of it would just
#                     be a second way to be ignored.
#
# Nothing rejected them: `validate_request` loads with `unknown=EXCLUDE`, so a
# client following the docs got a 201 and silently lost part of what it sent.
# The fields below are the ones `AccountInput` accepts and the handlers apply.
# `tests/integration/test_accounts_documented_fields.py` asserts that, by
# POSTing every documented field and reading the row back out of the database.
# B3. Declared because `test_every_request_body_is_documented.py` requires it, and
# the reason it requires it is D-05: a generated client that knows a route exists
# and not what to send it is worse than no route, and a documented body nothing
# reads is the same defect from the other side. One field, and the handler applies
# exactly it.
co_owner_model = ns.model('AccountCoOwner', {
    'user_id': fields.String(
        required=True,
        description='Household member to add as a co-owner. Must be on the same '
                    'side of the demo boundary as the account owner, and must not '
                    'already be the primary owner — both are refused with 400.'),
})

simplefin_connect_model = ns.model('SimplefinConnect', {
    'setup_token': fields.String(
        required=False,
        description='Base64 setup token from SimpleFin Bridge. Single use — the server '
                    'exchanges it for an access URL. Send this or access_url.'),
    'access_url': fields.String(
        required=False,
        description='An existing SimpleFin access URL, for callers that already hold '
                    'one. Send this or setup_token.'),
})

simplefin_import_model = ns.model('SimplefinImport', {
    'account_ids': fields.List(fields.String, required=True,
                               description='SimpleFin account ids to import'),
    'owner_id': fields.String(required=False,
                              description='Household member to attribute the accounts to'),
})

# formData, not JSON: this endpoint reads request.files and request.form.
csv_import_parser = reqparse.RequestParser()
csv_import_parser.add_argument('csv_file', location='files', type=FileStorage,
                               required=True, help='CSV file to import')
csv_import_parser.add_argument('account_id', location='form', required=False,
                               help='Account to import into')

account_model = ns.model('Account', {
    'name': fields.String(required=True, description='Account name'),
    'account_type': fields.String(required=True, description='Account type (checking, savings, credit, etc.)'),
    'balance': fields.Float(description='Initial balance'),
    'currency_code': fields.String(description='Currency code'),
    'institution': fields.String(description='Financial institution name'),
    'color': fields.String(description='Account color (hex code)'),
    # Deliberately NOT required: omitting it assigns the account to the caller, and
    # a required-field claim the server does not enforce breaks a generated client
    # exactly as badly as a missing route (#68).
    'owner_id': fields.String(
        description='Household member to assign this account to. '
                    'Defaults to the calling user. Must be a household member — '
                    'a demo account or an unknown id is refused with 400.'),
    # B1. Documented on BOTH verbs because `@ns.expect(account_model)` decorates
    # POST and PUT alike, so a field applied by only one of them is D-05 with a
    # single door -- `test_accounts_documented_fields.py` fails on exactly that.
    'credit_limit': fields.Float(
        description='Credit limit for a card account. Optional and nullable: '
                    'omitting it is "not stated", not "zero".'),
    'apr': fields.Float(
        description='Annual percentage rate, e.g. 19.99. Optional and nullable.'),
    'min_payment': fields.Float(
        description='Minimum monthly payment. Optional and nullable.'),
})


@ns.route('/')
class AccountList(Resource):
    @ns.doc('list_accounts', security='Bearer')
    # Accepts a personal access token as well as a session, so an MCP
    # client or script can read. Reads need authentication only; the
    # write tiering is separate and unchanged.
    @api_auth_required(scope=SCOPE_READ)
    def get(self):
        """Get all accounts for household"""
        current_user_id = get_jwt_identity()

        try:
            # `visible_user_ids`, not `get_all_user_ids`: the latter includes demo
            # accounts, and the detail route below excludes them. Leaving this one
            # wider would put a row in the list that its viewer cannot open — the
            # exact list/detail disagreement D-43 is.
            # `read_scope`: the same set for a session, the caller alone for a personal access token (D-50; this
            # list read the household for a token until review 2026-12-11).
            from src.utils.household import read_scope
            accounts = AccountRepository().get_all_for_household(read_scope(current_user_id))

            # Serialize
            result = accounts_schema.dump(accounts)

            return {
                'success': True,
                'accounts': result
            }, 200
        except Exception as e:
            logger.exception("Failed to list accounts")
            return {'success': False, 'error': GENERIC_ERROR}, 500

    @ns.doc('create_account', security='Bearer')
    @ns.expect(account_model)
    @jwt_required()
    def post(self):
        """Create a new account"""
        current_user_id = get_jwt_identity()
        data = request.get_json()

        validated, errors = validate_request(account_input, data)
        if errors:
            return validation_error_response(errors)

        # D-215: the client's currency reaches a foreign key. An account
        # created with a code the server does not stock was a 500, not a
        # refusal — the same hole as the profile's, one table over.
        if validated.get('currency_code') and not is_a_known_currency(
                validated['currency_code']):
            return {'error': 'currency_code is not a currency this server knows'}, 400

        svc = AccountService()
        success, message, new_account = svc.add_account(
            user_id=current_user_id,
            name=validated['name'],
            account_type=validated['account_type'],
            institution=validated.get('institution', ''),
            balance=validated.get('balance', 0),
            # #126: was `'USD'`, which ignored the profile default.
            currency_code=validated.get('currency_code')
            or default_currency_for(current_user_id),
            color=validated.get('color'),
            owner_id=validated.get('owner_id'),
            # #129: the form has collected this since it was written and it was dropped
            # at every link in the chain, including this one.
            description=validated.get('description'),
            # B1. Passed through rather than defaulted here: `None` and "not sent"
            # mean the same thing on create, and the service writes NULL for both.
            credit_limit=validated.get('credit_limit'),
            apr=validated.get('apr'),
            min_payment=validated.get('min_payment'),
        )

        if not success:
            return {'success': False, 'error': message}, 400

        result = account_schema.dump(new_account)
        return {'success': True, 'account': result, 'message': 'Account created successfully'}, 201


@ns.route('/summary')
class AccountSummary(Resource):
    @ns.doc('account_summary', security='Bearer')
    @api_auth_required(scope=SCOPE_READ)
    def get(self):
        """Net worth, assets and debts: the one definition the Dashboard and Accounts share.

        Read-only (`get_dashboard_data` syncs investments, a write). In the reader's
        currency, over the reader's scope. See `src/services/account/net_worth.py`.
        """
        from src.models.user import User
        from src.services.account.net_worth import as_numbers, net_worth_summary
        user = db.session.get(User, get_jwt_identity())
        if user is None:
            return {'success': False, 'error': 'Not found.'}, 404
        try:
            return {'success': True, **as_numbers(net_worth_summary(user))}, 200
        except Exception:
            logger.exception('Failed to total accounts')
            return {'success': False, 'error': GENERIC_ERROR}, 500


@ns.route('/<int:id>')
@ns.param('id', 'Account ID')
class AccountDetail(Resource):
    @ns.doc('get_account', security='Bearer')
    @jwt_required()
    def get(self, id):
        """Get a specific account by ID"""
        current_user_id = get_jwt_identity()

        # Household-scoped, matching the list route. Caller-scoped here was D-43: the
        # list showed a housemate's account and opening it answered 404.
        account = AccountRepository().get_by_id_in_household(
            id, visible_user_ids(current_user_id))

        if not account:
            return {'success': False, 'error': 'Account not found'}, 404

        result = account_schema.dump(account)

        return {
            'success': True,
            'account': result
        }, 200

    @ns.doc('update_account', security='Bearer')
    @ns.expect(account_model)
    @jwt_required()
    def put(self, id):
        """Update an account"""
        current_user_id = get_jwt_identity()

        # Household-scoped, matching the list route. Caller-scoped here was D-43: the
        # list showed a housemate's account and opening it answered 404.
        account = AccountRepository().get_by_id_in_household(
            id, visible_user_ids(current_user_id))

        if not account:
            return {'success': False, 'error': 'Account not found'}, 404

        # Seeing a housemate's account and being allowed to change it are different
        # questions. Reads above stay household-wide (D-43); mutation is owner-or-admin
        # (D-47). Checked after the fetch so a non-existent id still answers 404 rather
        # than leaking existence through a 403.
        # `account_id` passed, so a CO-OWNER of this account counts (B2/B3) — the
        # point of a joint account is that both partners can edit it. Scoped to this
        # account: co-owning one account grants nothing over the owner's others.
        if not can_manage_owned(account.user_id, current_user_id, account_id=account.id):
            return {
                'success': False,
                'error': 'Only the account owner, a co-owner or a household admin can '
                         'change this account',
            }, 403

        data = request.get_json() or {}
        if not data:
            return {'success': False, 'error': 'Request body required'}, 400

        # #123's constraints guarded the POST and NOTHING guarded this. The 7-character
        # colour ceiling matching `Account.color = db.String(7)`, the `OneOf` on type, the
        # 100-char name -- all create-only, so the very values that made #123 unreportable
        # were still accepted here. That is the D-99 shape: a defect fixed where it was
        # reported, left open everywhere else the same value can enter.
        #
        # `partial=True` because a PUT is a partial update and `AccountInput` marks `name`
        # and `account_type` required -- a full load would refuse every ordinary edit the
        # form makes, since it sends only what changed.
        validated, errors = validate_request(account_input, data, partial=True)
        if errors:
            return validation_error_response(errors)
        # Read from `validated` below, not `data`: that is what applies the ceilings. The
        # `in data` tests stay, so "sent as null" and "not sent" remain distinguishable.
        data = validated

        try:
            if 'name' in data:
                account.name = data['name']
            if 'account_type' in data:
                account.type = data['account_type']
                # *** A USER WHO SETS THE TYPE HAS OVERRULED THE GUESS, AND
                # NOTHING RECORDED THAT. *** `type_source` stayed `'inferred'`
                # after a hand edit, so the Review page would go on asking about
                # a row its owner had already answered — a chore that cannot be
                # cleared from the screen built to clear it. Worse, it reads as
                # a guess to anything else that trusts the column.
                #
                # Keyed on the field being PRESENT, not on its value: sending
                # the SAME type back is still a person stating it, and an
                # omitted key is not. That is D-197's rule, which fixed this
                # exact shape for `transaction.type_source`; this is the second
                # place it was missing and `spending_type_source` was the third.
                #
                # *** THE LIVE EDIT PATH IS HERE, NOT IN
                # `AccountService.update_account`. *** That method has zero
                # callers (D-187's shape) and also sets `account.type`, so it
                # looks like the place to fix and is not — a change made there
                # would ship nothing.
                account.type_source = 'user'
            if 'balance' in data:
                account.balance = data['balance']
            if 'currency_code' in data:
                # D-215, on the update path too.
                if not is_a_known_currency(data['currency_code']):
                    return {'error': 'currency_code is not a currency this '
                                     'server knows'}, 400
                account.currency_code = data['currency_code']
            if 'institution' in data:
                account.institution = data['institution']
            if 'color' in data:
                account.color = data['color']
            if 'external_id' in data:
                account.external_id = data['external_id']
            # #129. `in data` rather than a truthiness test, so a description can be
            # CLEARED as well as set -- `update_recurring`'s `value is not None` guard is
            # the cautionary sibling, where a field becomes un-emptiable once written.
            if 'description' in data:
                account.description = data['description']
            # B1. `in data` rather than a truthiness test, for #129's reason and one
            # more: 0 is a legitimate `min_payment` and a truthiness test would make
            # it unsettable. Sending null clears the field back to "not stated".
            if 'credit_limit' in data:
                account.credit_limit = data['credit_limit']
            if 'apr' in data:
                account.apr = data['apr']
            if 'min_payment' in data:
                account.min_payment = data['min_payment']
            if 'owner_id' in data and data['owner_id'] != account.user_id:
                # A REASSIGNMENT, which this now checks for FIRST. D-81: the membership
                # test used to run whenever `owner_id` was merely present, and
                # `EditAccountForm.tsx` always sends it -- prefilled from the account's
                # own owner (`Accounts.tsx:65`) -- so on a `DEMO_MODE=true` instance every
                # ordinary balance edit answered 400 "Owner must be a member of this
                # household" and no account could be edited at all. A no-op assignment
                # grants nothing, so membership is the wrong question for it. Both sibling
                # sites already got this right: `AccountService.create_account` guards
                # with `if owner_id and owner_id != user_id`, the SimpleFin import with
                # `if owner != user_id`, and `can_manage_owned` returns True outright when
                # `owner_id == caller_id`.
                #
                # BOTH SIDES ARE CHECKED, and the caller half is a second live defect this
                # found: a demo account could reassign its OWN account TO a real member,
                # pushing sandbox rows into the household's totals. The sandbox is
                # symmetric (D-42) -- household property must not reach a demo persona,
                # and demo rows must not reach the household.
                if not is_household_member(data['owner_id']) or                         not is_household_member(current_user_id):
                    db.session.rollback()
                    return {
                        'success': False,
                        'error': 'Owner must be a member of this household',
                    }, 400
                account.user_id = data['owner_id']

            db.session.commit()

            result = account_schema.dump(account)

            return {
                'success': True,
                'account': result,
                'message': 'Account updated successfully'
            }, 200

        except Exception as e:
            # Logged, not swallowed: this handler used to discard the exception
            # entirely, so a 500 reached the user as a bare "Internal server
            # error" with NOTHING in the container log. See #124.
            logger.exception('AccountDetail.put failed')
            db.session.rollback()
            return {
                'success': False,
                'error': GENERIC_ERROR
            }, 400

    @ns.doc('delete_account', security='Bearer')
    @jwt_required()
    def delete(self, id):
        """Delete an account"""
        current_user_id = get_jwt_identity()

        svc = AccountService()
        success, message = svc.delete_account(id, current_user_id)

        if not success:
            # Three outcomes, not two. "A goal is measuring progress against this
            # account" is neither a missing row nor a permission problem, and
            # answering 403 to it tells the user to ask an admin for something no
            # admin can grant.
            if 'not found' in message.lower():
                status = 404
            elif 'permission' in message.lower():
                status = 403
            else:
                status = 400
            return {'success': False, 'error': message}, status

        return {'success': True, 'message': 'Account deleted successfully'}, 200


@ns.route('/<int:id>/owners')
class AccountOwners(Resource):
    """Co-owners: permission and presentation, never attribution (B3).

    *** THE MEMBERSHIP PREDICATE IS `on_the_same_side`, NOT `is_household_member`
    ON BOTH SIDES. *** `account_owners` is a membership list on a shared thing --
    the same shape as `group_users` -- and D-94 settled that one. The other rule is
    right for OWNERSHIP (D-81) and still guards reassigning `Account.user_id` in
    the PUT above; it also forbids demo->demo, which would make co-ownership
    undemonstrable on the public demo, invisibly to any test built from real users.

    Assigning the account to someone and letting someone co-manage it are two
    different questions, and only the first moves attribution.
    """

    @ns.doc('add_account_owner', security='Bearer')
    @ns.expect(co_owner_model)
    @jwt_required()
    def post(self, id):
        """Add a co-owner. Idempotent -- a double click must not 500 on the PK."""
        from src.models.associations import account_owners
        from src.utils.household import on_the_same_side

        current_user_id = get_jwt_identity()
        account = AccountRepository().get_by_id_in_household(
            id, visible_user_ids(current_user_id))
        if not account:
            return {'success': False, 'error': 'Account not found'}, 404
        # Granting co-ownership is a management action. Without this any member
        # could quietly add themselves to a housemate's account.
        if not can_manage_owned(account.user_id, current_user_id, account_id=account.id):
            return {'success': False,
                    'error': 'Only the account owner, a co-owner or a household '
                             'admin can add a co-owner'}, 403

        data = request.get_json() or {}
        user_id = data.get('user_id')
        if not user_id:
            return {'success': False, 'error': 'user_id is required'}, 400
        if user_id == account.user_id:
            return {'success': False,
                    'error': 'That member already owns this account'}, 400
        if not on_the_same_side(account.user_id, user_id):
            return {'success': False,
                    'error': 'Co-owner must be a member of this household'}, 400

        already = db.session.execute(
            db.select(account_owners.c.user_id).where(
                account_owners.c.account_id == account.id,
                account_owners.c.user_id == user_id)).first()
        if already is None:
            db.session.execute(account_owners.insert().values(
                account_id=account.id, user_id=user_id))
            db.session.commit()

        return {'success': True, 'account': account_schema.dump(account),
                'message': 'Co-owner added'}, 200


@ns.route('/<int:id>/owners/<path:user_id>')
class AccountOwnerDetail(Resource):
    @ns.doc('remove_account_owner', security='Bearer')
    @jwt_required()
    def delete(self, id, user_id):
        """Remove a co-owner.

        *** DELETING THE ROW AND REVOKING THE PERMISSION ARE THE SAME ACT ***, since
        `can_manage_owned` reads this table directly. A stale grant is worse than no
        grant, because nothing shows it.

        A co-owner may remove THEMSELVES -- leaving a joint account should not
        require the other person -- which is why the self case is checked before the
        management predicate.

        `<path:user_id>` because user ids are email addresses and the default
        converter stops at a dot.
        """
        from src.models.associations import account_owners

        current_user_id = get_jwt_identity()
        account = AccountRepository().get_by_id_in_household(
            id, visible_user_ids(current_user_id))
        if not account:
            return {'success': False, 'error': 'Account not found'}, 404
        if user_id != current_user_id and not can_manage_owned(
                account.user_id, current_user_id, account_id=account.id):
            return {'success': False,
                    'error': 'Only the account owner, a co-owner or a household '
                             'admin can remove a co-owner'}, 403

        db.session.execute(account_owners.delete().where(
            account_owners.c.account_id == account.id,
            account_owners.c.user_id == user_id))
        db.session.commit()
        return {'success': True, 'account': account_schema.dump(account),
                'message': 'Co-owner removed'}, 200


@ns.route('/<int:id>/balance')
@ns.param('id', 'Account ID')
class AccountBalance(Resource):
    @ns.doc('get_account_balance', security='Bearer')
    @jwt_required()
    def get(self, id):
        """Get calculated balance for an account"""
        current_user_id = get_jwt_identity()

        # Household-scoped, matching the list route. Caller-scoped here was D-43: the
        # list showed a housemate's account and opening it answered 404.
        account = AccountRepository().get_by_id_in_household(
            id, visible_user_ids(current_user_id))

        if not account:
            return {'success': False, 'error': 'Account not found'}, 404

        # Get calculated balance if method exists
        calculated_balance = account.get_balance() if hasattr(account, 'get_balance') else account.balance

        return {
            'success': True,
            'account_id': account.id,
            'account_name': account.name,
            'balance': calculated_balance,
            'currency_code': account.currency_code
        }, 200


def _simplefin_required():
    """Return a 503 error dict if SimpleFin is disabled, else None."""
    if not current_app.config.get('SIMPLEFIN_ENABLED', False):
        return {'success': False, 'error': 'SimpleFin integration is not enabled on this server'}, 503
    return None


@ns.route('/<int:id>/sync')
@ns.param('id', 'Account ID')
class AccountSync(Resource):
    @ns.doc('sync_account', security='Bearer')
    @jwt_required()
    def post(self, id):
        """Sync SimpleFin account"""
        err = _simplefin_required()
        if err:
            return err
        from src.services.account.service import SimpleFinService

        current_user_id = get_jwt_identity()
        simplefin_service = SimpleFinService()

        success, message, synced_count = simplefin_service.sync_account(id, current_user_id)

        if success:
            return {
                'success': True,
                'message': message,
                'syncedCount': synced_count,
                'lastSync': datetime.utcnow().isoformat()
            }, 200
        else:
            return {'success': False, 'error': message}, 400


@ns.route('/simplefin/connect')
class SimpleFinConnect(Resource):
    @ns.doc('connect_simplefin', security='Bearer')
    @ns.expect(simplefin_connect_model)
    @jwt_required()
    def post(self):
        """Save SimpleFin access token"""
        err = _simplefin_required()
        if err:
            return err
        from src.services.account.service import SimpleFinService

        current_user_id = get_jwt_identity()
        data = request.get_json()

        # `setup_token` is what a user can actually obtain from SimpleFin Bridge and is
        # what both clients now send; `access_url` stays accepted because scripts and
        # older builds send that, and the service tells the two apart itself.
        credential = data.get('setup_token') or data.get('access_url')
        if not credential:
            return {'success': False, 'error': 'A SimpleFin setup token is required'}, 400

        simplefin_service = SimpleFinService()
        success, message = simplefin_service.connect_simplefin(current_user_id, credential)

        if success:
            # Get updated status
            settings = simplefin_service.get_simplefin_settings(current_user_id)
            return {
                'connected': True,
                'lastSync': settings.last_sync.isoformat() if settings and settings.last_sync else None,
                'syncFrequency': settings.sync_frequency if settings else 'daily',
                'enabled': settings.enabled if settings else True
            }, 200
        else:
            return {'success': False, 'error': message}, 400


@ns.route('/simplefin/status')
class SimpleFinStatus(Resource):
    @ns.doc('get_simplefin_status', security='Bearer')
    @jwt_required()
    def get(self):
        """Get SimpleFin connection status.

        *** THIS ONE DOES NOT 503 WHEN THE INTEGRATION IS OFF, AND THE OTHER
        FOUR STILL DO. *** D-275. `_simplefin_required` is right for connect,
        sync and disconnect: those are ACTIONS, and refusing an action the
        server cannot perform is what 503 is for. This is a QUESTION — "is
        SimpleFin connected?" — and when the integration is disabled the
        answer is a knowable, correct `no`, not "the service is unavailable".

        It mattered because the Accounts page asks on every visit: the
        deployed demo logged **six 503s per walkthrough**, on one page, for
        months, and a page that always has an error in its console is a page
        whose console nobody reads. It was the only console error left in the
        finPal sweep after the badge 404s went, and it took a request-level
        probe to find — the walkthrough's manifest records the status and not
        the URL.

        `enabled` is sent beside `connected` so a client can still tell
        "switched off on this server" from "switched on and not linked". The
        two are different sentences to show a user and the old shape could
        express neither.
        """
        if not current_app.config.get('SIMPLEFIN_ENABLED', False):
            return {'connected': False, 'enabled': False}, 200

        from src.services.account.service import SimpleFinService
        from src.models.account import SimpleFin

        current_user_id = get_jwt_identity()
        simplefin_service = SimpleFinService()

        settings = simplefin_service.get_simplefin_settings(current_user_id)

        if settings:
            # Count SimpleFin accounts
            account_count = Account.query.filter_by(
                user_id=current_user_id,
                import_source='simplefin'
            ).count()

            return {
                'connected': True,
                'lastSync': settings.last_sync.isoformat() if settings.last_sync else None,
                'accountCount': account_count,
                # *** `settings.enabled` IS THE USER'S SYNC TOGGLE, NOT THE
                # SERVER'S. *** Same key, two meanings, and that is deliberate
                # only because the branch above cannot be reached with the
                # server switch off: `enabled: False` from here means "you
                # paused syncing", from there it means "this server does not
                # offer it". Both render as "not syncing", which is the honest
                # summary in each case.
                'syncFrequency': settings.sync_frequency,
                'enabled': settings.enabled
            }, 200
        else:
            return {
                'connected': False,
                'enabled': True
            }, 200


@ns.route('/simplefin/disconnect')
class SimpleFinDisconnect(Resource):
    @ns.doc('disconnect_simplefin', security='Bearer')
    @jwt_required()
    def post(self):
        """Disconnect SimpleFin integration"""
        err = _simplefin_required()
        if err:
            return err
        from src.services.account.service import SimpleFinService

        current_user_id = get_jwt_identity()
        simplefin_service = SimpleFinService()

        success, message = simplefin_service.disconnect_simplefin(current_user_id)

        if success:
            return {'success': True, 'message': message}, 200
        else:
            return {'success': False, 'error': message}, 400


@ns.route('/simplefin/import')
class SimpleFinImport(Resource):
    @ns.doc('import_simplefin_accounts', security='Bearer')
    @ns.expect(simplefin_import_model)
    @jwt_required()
    def post(self):
        """
        Import selected SimpleFin accounts into finPal.
        Body: {"account_ids": ["sf_id_1", "sf_id_2"]}
        """
        err = _simplefin_required()
        if err:
            return err
        from src.services.account.service import SimpleFinService

        current_user_id = get_jwt_identity()
        data = request.get_json() or {}
        account_ids = data.get('account_ids', [])

        if not account_ids:
            return {'success': False, 'error': 'account_ids is required'}, 400

        simplefin_service = SimpleFinService()
        success, message, results = simplefin_service.import_simplefin_accounts(
            current_user_id, account_ids, owner_id=data.get('owner_id')
        )

        if success:
            return {'success': True, 'message': message, 'accounts': results}, 200
        return {'success': False, 'error': message}, 400


@ns.route('/simplefin/sync-all')
class SimpleFinSyncAll(Resource):
    @ns.doc('sync_all_simplefin', security='Bearer')
    @jwt_required()
    def post(self):
        """Sync all SimpleFin accounts for the current user."""
        err = _simplefin_required()
        if err:
            return err
        from src.services.account.service import SimpleFinService

        current_user_id = get_jwt_identity()
        simplefin_service = SimpleFinService()
        success, message, results = simplefin_service.sync_all_accounts(current_user_id)

        return {
            'success': success,
            'message': message,
            'results': results,
        }, 200


@ns.route('/simplefin/fetch')
class SimpleFinFetch(Resource):
    @ns.doc('fetch_simplefin_accounts', security='Bearer')
    @jwt_required()
    def post(self):
        """Fetch available SimpleFin accounts"""
        err = _simplefin_required()
        if err:
            return err
        from src.services.account.service import SimpleFinService
        from integrations.simplefin.client import SimpleFin as SimpleFinClient
        from flask import current_app

        current_user_id = get_jwt_identity()
        simplefin_service = SimpleFinService()

        # Get SimpleFin settings
        settings = simplefin_service.get_simplefin_settings(current_user_id)

        if not settings:
            return {'success': False, 'error': 'Connect your bank first, or add your accounts by hand.'}, 400

        try:
            # Initialize SimpleFin client
            sf_client = SimpleFinClient(current_app)

            # Fetch accounts with transactions
            raw_data = sf_client.get_accounts_with_transactions(settings.access_url, days_back=30)

            if not raw_data:
                return {'success': False, 'error': "We couldn't reach your bank this time. Try syncing again in a moment."}, 500

            # Process accounts
            processed_accounts = sf_client.process_raw_accounts(raw_data)

            # Convert to API format
            accounts = []
            for acc in processed_accounts:
                accounts.append({
                    'id': acc['id'],
                    'name': acc['name'],
                    'type': acc['type'],
                    'institution': acc['institution'],
                    'balance': acc['balance'],
                    'currency': acc['currency_code'],
                    'color': acc.get('color', '#3b82f6')
                })

            return {
                'success': True,
                'accounts': accounts
            }, 200

        except Exception as e:
            current_app.logger.error(f"Error fetching SimpleFin accounts: {str(e)}")
            return {'success': False, 'error': GENERIC_ERROR}, 500


@ns.route('/import-csv')
class CSVImport(Resource):
    @ns.doc('import_csv', security='Bearer')
    @ns.expect(csv_import_parser)
    @jwt_required()
    def post(self):
        """Import transactions from CSV file"""
        from src.services.account.service import AccountService

        current_user_id = get_jwt_identity()

        if 'csv_file' not in request.files:
            return {'success': False, 'error': 'No file uploaded'}, 400

        csv_file = request.files['csv_file']

        if csv_file.filename == '':
            return {'success': False, 'error': 'No file selected'}, 400

        if not csv_file.filename.lower().endswith('.csv'):
            return {'success': False, 'error': 'File must be a CSV'}, 400

        # Get account ID if specified
        account_id = request.form.get('account_id')
        if account_id:
            try:
                account_id = int(account_id)
            except ValueError:
                account_id = None

        account_service = AccountService()
        success, message, imported_count, skipped_count = account_service.import_csv(
            current_user_id, csv_file, account_id
        )

        if success:
            return {
                'success': True,
                'importedCount': imported_count,
                'skippedCount': skipped_count,
                'message': message
            }, 200
        else:
            return {
                'success': False,
                'error': message
            }, 400


@ns.route('/export-csv')
class CSVExport(Resource):
    @ns.doc('export_csv', security='Bearer')
    @jwt_required()
    def get(self):
        """Export transactions to CSV"""
        from src.models.transaction import Expense
        from flask import make_response
        import csv
        import io
        from datetime import datetime

        current_user_id = get_jwt_identity()

        # Get query parameters
        account_id = request.args.get('account_id', type=int)
        start_date = request.args.get('start_date')
        end_date = request.args.get('end_date')

        # Build query. Household-scoped, same predicate as the transactions list —
        # `filter_by(user_id=current_user_id)` was D-43's shape in a second file:
        # `/accounts` lists a housemate's account, so exporting it handed back a
        # file with a header row and nothing under it.
        from api.v1.transactions import _transactions_in_scope

        query = _transactions_in_scope(current_user_id)

        if account_id:
            query = query.filter(Expense.account_id == account_id)

        if start_date:
            try:
                start_dt = datetime.strptime(start_date, '%Y-%m-%d')
                query = query.filter(Expense.date >= start_dt)
            except ValueError:
                pass

        if end_date:
            try:
                end_dt = datetime.strptime(end_date, '%Y-%m-%d')
                query = query.filter(Expense.date <= end_dt)
            except ValueError:
                pass

        transactions = query.order_by(Expense.date.desc()).all()

        # Create CSV in memory
        output = io.StringIO()
        writer = csv.writer(output)

        # Write header
        writer.writerow(['Date', 'Description', 'Amount', 'Type', 'Category', 'Account', 'Currency'])

        # Write data
        for trans in transactions:
            writer.writerow([
                trans.date.strftime('%Y-%m-%d'),
                trans.description,
                trans.amount,
                trans.transaction_type or 'expense',
                trans.category.name if trans.category else '',
                trans.card_used,
                trans.currency_code or 'USD'
            ])

        # Create response
        output.seek(0)
        response = make_response(output.getvalue())
        response.headers['Content-Disposition'] = 'attachment; filename=transactions.csv'
        response.headers['Content-Type'] = 'text/csv'

        return response
