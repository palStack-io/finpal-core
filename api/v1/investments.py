"""Investments API endpoints"""
from flask import request, current_app
from flask_restx import Namespace, Resource, fields
from flask_jwt_extended import jwt_required, get_jwt_identity
from src.utils.messages import GENERIC_ERROR
from src.models.investment import Portfolio, Investment, InvestmentTransaction
from src.extensions import db
from src.utils.household import visible_user_ids, is_household_member, can_manage_owned, read_scope
from schemas import (
    portfolio_schema, portfolios_schema,
    investment_schema, investments_schema,
    investment_transaction_schema, investment_transactions_schema
)
from src.services.investment.summary import feed_currency, holding_breakdown, holding_totals, performance, reader_code
from integrations.investments.yfinance import YFinanceCache, get_stock_data_with_fallback
from datetime import datetime
import logging

logger = logging.getLogger(__name__)


def _refuse_holding_change(portfolio, caller_id):
    """A 403 unless the caller may change this portfolio's holdings: its owner or an admin, as for the portfolio (D-47)."""
    if can_manage_owned(portfolio.user_id, caller_id):
        return None
    return {
        'success': False,
        'error': 'Only the portfolio owner or a household admin can change these investments',
    }, 403


def _refuse_account_link(account_id, caller_id):
    """A 404 or 403 unless the caller may change the account a portfolio is about to be linked to.

    A link lets the holdings write that account's balance. Ask about the CALLER, never the member a portfolio is made for."""
    if account_id is None:
        return None
    from src.models.account import Account
    account = Account.query.filter(
        Account.id == account_id, Account.user_id.in_(visible_user_ids(caller_id))).first()
    if not account:
        return {'success': False, 'error': 'Account not found'}, 404
    if not can_manage_owned(account.user_id, caller_id, account_id=account.id):
        return {
            'success': False,
            'error': 'Only the account owner or a household admin can link investments to this account',
        }, 403
    return None


def _investments_required():
    """Return a 503 error dict if Investments module is disabled, else None."""
    if not current_app.config.get('INVESTMENT_TRACKING_ENABLED', False):
        return {'success': False, 'error': 'Investments module is not enabled on this server'}, 503
    return None


# Create namespace
ns = Namespace('investments', description='Investment operations')

# Initialize yfinance cache
yf_cache = YFinanceCache()

# Define request/response models
portfolio_model = ns.model('Portfolio', {
    'name': fields.String(required=True, description='Portfolio name'),
    'description': fields.String(description='Portfolio description'),
    'account_id': fields.Integer(description='Linked account ID'),
    # Not required — omitting it assigns the portfolio to the caller.
    'owner_id': fields.String(
        description='Household member to assign this portfolio to. '
                    'Defaults to the calling user. Must be a household member — '
                    'a demo account or an unknown id is refused with 400.'),
})

investment_model = ns.model('Investment', {
    'portfolio_id': fields.Integer(required=True, description='Portfolio ID'),
    'symbol': fields.String(required=True, description='Stock symbol (e.g., AAPL)'),
    'shares': fields.Float(required=True, description='Number of shares'),
    'purchase_price': fields.Float(required=True, description='Purchase price per share'),
    'purchase_date': fields.DateTime(description='Purchase date'),
    'notes': fields.String(description='Investment notes'),
})

transaction_model = ns.model('InvestmentTransaction', {
    'investment_id': fields.Integer(required=True, description='Investment ID'),
    'transaction_type': fields.String(required=True, description='Transaction type (buy, sell, dividend, split)'),
    'shares': fields.Float(required=True, description='Number of shares'),
    'price': fields.Float(required=True, description='Price per share'),
    'date': fields.DateTime(description='Transaction date'),
    'fees': fields.Float(description='Transaction fees'),
    'notes': fields.String(description='Transaction notes'),
})


@ns.route('/portfolios')
class PortfolioList(Resource):
    @ns.doc('list_portfolios', security='Bearer')
    @jwt_required()
    def get(self):
        """Get all portfolios for household"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()

        # `visible_user_ids`, not `get_all_user_ids`: the latter includes demo
        # accounts while the detail route below excludes them, which would leave a
        # row in the list that its viewer cannot open (D-43).
        portfolios = Portfolio.query.filter(
            Portfolio.user_id.in_(visible_user_ids(current_user_id))).all()

        # Serialize
        result = portfolios_schema.dump(portfolios)

        return {
            'success': True,
            'portfolios': result
        }, 200

    @ns.doc('create_portfolio', security='Bearer')
    @ns.expect(portfolio_model)
    @jwt_required()
    def post(self):
        """Create a new portfolio"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()
        data = request.get_json()

        refused = _refuse_account_link((data or {}).get('account_id'), current_user_id)
        if refused:
            return refused

        # Investments are assignable to a member exactly as accounts are; the settled
        # model names them in the same breath. Refused for a non-member so a demo
        # account cannot be handed household property.
        owner_id = (data or {}).get('owner_id')
        if owner_id and owner_id != current_user_id:
            if not is_household_member(owner_id):
                return {
                    'success': False,
                    'error': 'Owner must be a member of this household',
                }, 400
            current_user_id = owner_id

        try:
            new_portfolio = Portfolio(
                name=data.get('name'),
                description=data.get('description', ''),
                account_id=data.get('account_id'),
                user_id=current_user_id
            )

            db.session.add(new_portfolio)
            db.session.commit()

            result = portfolio_schema.dump(new_portfolio)

            return {
                'success': True,
                'portfolio': result,
                'message': 'Portfolio created successfully'
            }, 201

        except Exception as e:
            # Logged, not swallowed: this handler used to discard the exception
            # entirely, so a 500 reached the user as a bare "Internal server
            # error" with NOTHING in the container log. See #124.
            logger.exception('PortfolioList.post failed')
            db.session.rollback()
            return {
                'success': False,
                'error': GENERIC_ERROR
            }, 400


@ns.route('/portfolios/<int:id>')
@ns.param('id', 'Portfolio ID')
class PortfolioDetail(Resource):
    @ns.doc('get_portfolio', security='Bearer')
    @jwt_required()
    def get(self, id):
        """Get a specific portfolio by ID"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()

        # Household-scoped, matching the list route above (D-43).
        portfolio = Portfolio.query.filter(
            Portfolio.id == id,
            Portfolio.user_id.in_(visible_user_ids(current_user_id))).first()

        if not portfolio:
            return {'success': False, 'error': 'Portfolio not found'}, 404

        result = portfolio_schema.dump(portfolio)

        return {
            'success': True,
            'portfolio': result
        }, 200

    @ns.doc('update_portfolio', security='Bearer')
    @ns.expect(portfolio_model)
    @jwt_required()
    def put(self, id):
        """Update a portfolio"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()
        data = request.get_json()

        # Household-scoped, matching the list route above (D-43).
        portfolio = Portfolio.query.filter(
            Portfolio.id == id,
            Portfolio.user_id.in_(visible_user_ids(current_user_id))).first()

        if not portfolio:
            return {'success': False, 'error': 'Portfolio not found'}, 404

        # Owner or admin (D-47). Reads above stay household-wide; only mutation is
        # narrowed. Checked after the fetch so an unknown id still answers 404.
        if not can_manage_owned(portfolio.user_id, current_user_id):
            return {
                'success': False,
                'error': 'Only the portfolio owner or a household admin can change this portfolio',
            }, 403

        # Only a NEW link is checked: clients send the whole form back.
        if data.get('account_id', portfolio.account_id) != portfolio.account_id:
            refused = _refuse_account_link(data.get('account_id'), current_user_id)
            if refused:
                return refused

        try:
            portfolio.name = data.get('name', portfolio.name)
            portfolio.description = data.get('description', portfolio.description)
            portfolio.account_id = data.get('account_id', portfolio.account_id)
            portfolio.updated_at = datetime.utcnow()

            db.session.commit()

            result = portfolio_schema.dump(portfolio)

            return {
                'success': True,
                'portfolio': result,
                'message': 'Portfolio updated successfully'
            }, 200

        except Exception as e:
            # Logged, not swallowed: this handler used to discard the exception
            # entirely, so a 500 reached the user as a bare "Internal server
            # error" with NOTHING in the container log. See #124.
            logger.exception('PortfolioDetail.put failed')
            db.session.rollback()
            return {
                'success': False,
                'error': GENERIC_ERROR
            }, 400

    @ns.doc('delete_portfolio', security='Bearer')
    @jwt_required()
    def delete(self, id):
        """Delete a portfolio"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()

        # Household-scoped, matching the list route above (D-43).
        portfolio = Portfolio.query.filter(
            Portfolio.id == id,
            Portfolio.user_id.in_(visible_user_ids(current_user_id))).first()

        if not portfolio:
            return {'success': False, 'error': 'Portfolio not found'}, 404

        # Owner or admin (D-47). Reads above stay household-wide; only mutation is
        # narrowed. Checked after the fetch so an unknown id still answers 404.
        if not can_manage_owned(portfolio.user_id, current_user_id):
            return {
                'success': False,
                'error': 'Only the portfolio owner or a household admin can change this portfolio',
            }, 403

        try:
            db.session.delete(portfolio)
            db.session.commit()

            return {
                'success': True,
                'message': 'Portfolio deleted successfully'
            }, 200

        except Exception as e:
            # Logged, not swallowed: this handler used to discard the exception
            # entirely, so a 500 reached the user as a bare "Internal server
            # error" with NOTHING in the container log. See #124.
            logger.exception('PortfolioDetail.delete failed')
            db.session.rollback()
            return {
                'success': False,
                'error': GENERIC_ERROR
            }, 400


@ns.route('/holdings')
class InvestmentList(Resource):
    @ns.doc('list_holdings', security='Bearer')
    @jwt_required()
    def get(self):
        """Get all holdings (investments) for current user"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()

        # Get portfolio_id from query params if provided
        portfolio_id = request.args.get('portfolio_id', type=int)

        # Build query
        query = db.session.query(Investment).join(Portfolio).filter(
            Portfolio.user_id.in_(visible_user_ids(current_user_id))
        )

        if portfolio_id:
            query = query.filter(Investment.portfolio_id == portfolio_id)

        investments = query.all()

        # Update current prices from yfinance
        day_moves = {}
        for investment in investments:
            stock_data = yf_cache.get_ticker_info(investment.symbol)
            if stock_data:
                # Today's move a share, when the feed has one (a missing or zero change on a live price is "flat").
                if stock_data.get('price') and stock_data.get('change') is not None:
                    day_moves[investment.id] = stock_data.get('change')
                # A feed that knows the ticker but has no price today answers `price: None`: keep the last price.
                investment.current_price = stock_data.get('price') or investment.current_price
                investment.currency_code = feed_currency(stock_data) or investment.currency_code
                investment.name = stock_data.get('name', investment.name)
                investment.sector = stock_data.get('sector', investment.sector)
                investment.industry = stock_data.get('industry', investment.industry)
                investment.last_update = datetime.utcnow()

        # Commit price updates
        db.session.commit()

        # Serialize
        result = investments_schema.dump(investments)

        # The page's totals and pictures, one server sum each, restated in the reader's currency
        # (`src/services/investment/summary.py`; rows stay in each holding's own currency).
        to_code = reader_code(current_user_id)
        return {
            'success': True,
            'holdings': result,
            'totals': holding_totals(investments, to_code),
            'breakdown': holding_breakdown(investments, to_code, day_moves=day_moves),
        }, 200

    @ns.doc('create_holding', security='Bearer')
    @ns.expect(investment_model)
    @jwt_required()
    def post(self):
        """Add a new holding (investment)"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()
        data = request.get_json()

        # Verify the portfolio is one this caller may use. Household-scoped, matching
        # the portfolio routes — otherwise a housemate's portfolio opens but adding a
        # holding to it answers 404.
        portfolio = Portfolio.query.filter(
            Portfolio.id == data.get('portfolio_id'),
            Portfolio.user_id.in_(visible_user_ids(current_user_id))
        ).first()

        if not portfolio:
            return {'success': False, 'error': 'Portfolio not found'}, 404
        refused = _refuse_holding_change(portfolio, current_user_id)
        if refused:
            return refused

        # *** D-257: OMITTING THIS SILENTLY BECAME A ZERO AND THEN REPORTED THE
        # WHOLE MARKET VALUE AS PROFIT. *** `purchase_price` is
        # `nullable=False, default=0`, so `data.get(...)` returning None let
        # SQLAlchemy's Python-side default write 0 -- measured: ten VTI at no
        # recorded price came back `cost_basis 0.0`, `gain_loss 3712.60` and a
        # confident `gain_loss_percentage 0`. A $0 basis is indistinguishable
        # from "I do not know what I paid", so the page cannot even say it is
        # unsure.
        #
        # `required=True` in `investment_model` documents this and enforces
        # NOTHING: nothing in this app sets `RESTX_VALIDATE` or passes
        # `validate=True`, so every `required=True` across v1 is documentation
        # only. That is D-99's shape -- web's AddHoldingModal always sends a
        # price, so no web user can reach this, but a script, a token, an
        # importer or a mobile build can. Deleting an affordance is not
        # removing a capability.
        #
        # *** ONLY THE ABSENCE IS REFUSED. *** An explicit 0 is a statement and
        # stays legal; the defect is the silent default, not the value.
        if data.get('purchase_price') is None:
            return {
                'success': False,
                'error': 'purchase_price is required. Send 0 if the holding '
                         'genuinely cost nothing.',
            }, 400

        # *** `shares` IS `purchase_price`'S EXACT TWIN, FOUND BY ENUMERATING
        # THE CLASS RATHER THAN BY LUCK. *** `Investment.shares` is
        # `nullable=False, default=0`, so omitting it stored a holding of ZERO
        # shares and answered 201 — a position that exists, is worth nothing,
        # and drags every portfolio total it is part of. Proven: POST without
        # `shares` returned 201 with `shares = 0E-8`.
        #
        # An explicit 0 is refused here, unlike `purchase_price`: a holding of
        # no shares is not a statement, it is a row that should not exist.
        try:
            shares = float(data.get('shares'))
        except (TypeError, ValueError):
            shares = None
        if not shares or shares <= 0:
            return {
                'success': False,
                'error': 'Enter how many shares you hold.',
            }, 400

        # D-85: PARSE THE DATE BEFORE THE INSERT. Both clients send `purchase_date` as a
        # `YYYY-MM-DD` string (mobile's HoldingForm always includes it; web's
        # AddHoldingModal.tsx does too) and `Investment.purchase_date` is a `DateTime`, so
        # the string reached the column and raised `TypeError: SQLite DateTime type only
        # accepts Python datetime and date objects`. The bare `except` below then reported
        # it as "Internal server error", which is why adding a holding failed from every
        # UI while looking like a server fault. This is D-80's bug in a second handler.
        #
        # Parsed HERE, before the try, so an unparseable date is a NAMED refusal rather
        # than the opaque message. NOTE: `src/services/transaction/creation.py` and
        # `RecurringService._coerce_start_date` each carry their own version of this; their
        # fallback contracts differ, so unifying the three is a separate change and is
        # recorded rather than done here.
        purchase_date = data.get('purchase_date')
        if purchase_date is not None and not isinstance(purchase_date, datetime):
            try:
                purchase_date = datetime.fromisoformat(str(purchase_date).strip().replace('Z', '+00:00'))
            except (ValueError, TypeError):
                return {
                    'success': False,
                    'error': 'Purchase date is not a valid date',
                }, 400
        if purchase_date is None:
            purchase_date = datetime.utcnow()

        try:
            symbol = data.get('symbol').upper()

            # Get stock info from yfinance
            stock_data = yf_cache.get_ticker_info(symbol)
            if not stock_data:
                return {
                    'success': False,
                    'error': f'Could not find stock data for symbol: {symbol}'
                }, 400

            new_investment = Investment(
                portfolio_id=data.get('portfolio_id'),
                symbol=symbol,
                name=stock_data.get('name', ''),
                shares=data.get('shares'),
                purchase_price=data.get('purchase_price'),
                current_price=stock_data.get('price') or data.get('purchase_price'),
                purchase_date=purchase_date,
                notes=data.get('notes', ''),
                sector=stock_data.get('sector', ''),
                industry=stock_data.get('industry', ''),
                last_update=datetime.utcnow()
            )

            db.session.add(new_investment)
            db.session.commit()

            # Also create a "buy" transaction
            buy_transaction = InvestmentTransaction(
                investment_id=new_investment.id,
                transaction_type='buy',
                shares=new_investment.shares,
                price=new_investment.purchase_price,
                date=new_investment.purchase_date,
                fees=0,
                notes='Initial purchase'
            )
            db.session.add(buy_transaction)
            db.session.commit()

            result = investment_schema.dump(new_investment)

            return {
                'success': True,
                'holding': result,
                'message': 'Holding added successfully'
            }, 201

        except Exception:
            db.session.rollback()
            # `logger.exception`, not a bare swallow: this handler hid a plain TypeError
            # for as long as it existed, and the server knew exactly what was wrong. The
            # message stays sanitised (D-41) -- the diagnosis goes to the log, not the
            # client.
            logger.exception('Error adding holding')
            return {
                'success': False,
                'error': GENERIC_ERROR
            }, 400


@ns.route('/holdings/<int:id>')
@ns.param('id', 'Investment ID')
class InvestmentDetail(Resource):
    @ns.doc('get_holding', security='Bearer')
    @jwt_required()
    def get(self, id):
        """Get a specific holding by ID"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()

        investment = db.session.query(Investment).join(Portfolio).filter(
            Investment.id == id,
            Portfolio.user_id.in_(visible_user_ids(current_user_id))
        ).first()

        if not investment:
            return {'success': False, 'error': 'Holding not found'}, 404

        # Update current price
        stock_data = yf_cache.get_ticker_info(investment.symbol)
        if stock_data:
            # A feed that knows the ticker but has no price today answers `price: None`: keep the last price.
            investment.current_price = stock_data.get('price') or investment.current_price
            investment.currency_code = feed_currency(stock_data) or investment.currency_code
            investment.last_update = datetime.utcnow()
            db.session.commit()

        result = investment_schema.dump(investment)

        return {
            'success': True,
            'holding': result
        }, 200

    @ns.doc('update_holding', security='Bearer')
    @ns.expect(investment_model)
    @jwt_required()
    def put(self, id):
        """Update a holding"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()
        data = request.get_json()

        investment = db.session.query(Investment).join(Portfolio).filter(
            Investment.id == id,
            Portfolio.user_id.in_(visible_user_ids(current_user_id))
        ).first()

        if not investment:
            return {'success': False, 'error': 'Holding not found'}, 404

        refused = _refuse_holding_change(investment.portfolio, current_user_id)
        if refused:
            return refused

        try:
            investment.shares = data.get('shares', investment.shares)
            investment.purchase_price = data.get('purchase_price', investment.purchase_price)
            investment.notes = data.get('notes', investment.notes)

            db.session.commit()

            result = investment_schema.dump(investment)

            return {
                'success': True,
                'holding': result,
                'message': 'Holding updated successfully'
            }, 200

        except Exception as e:
            # Logged, not swallowed: this handler used to discard the exception
            # entirely, so a 500 reached the user as a bare "Internal server
            # error" with NOTHING in the container log. See #124.
            logger.exception('InvestmentDetail.put failed')
            db.session.rollback()
            return {
                'success': False,
                'error': GENERIC_ERROR
            }, 400

    @ns.doc('delete_holding', security='Bearer')
    @jwt_required()
    def delete(self, id):
        """Delete a holding"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()

        investment = db.session.query(Investment).join(Portfolio).filter(
            Investment.id == id,
            Portfolio.user_id.in_(visible_user_ids(current_user_id))
        ).first()

        if not investment:
            return {'success': False, 'error': 'Holding not found'}, 404

        refused = _refuse_holding_change(investment.portfolio, current_user_id)
        if refused:
            return refused

        try:
            db.session.delete(investment)
            db.session.commit()

            return {
                'success': True,
                'message': 'Holding deleted successfully'
            }, 200

        except Exception as e:
            # Logged, not swallowed: this handler used to discard the exception
            # entirely, so a 500 reached the user as a bare "Internal server
            # error" with NOTHING in the container log. See #124.
            logger.exception('InvestmentDetail.delete failed')
            db.session.rollback()
            return {
                'success': False,
                'error': GENERIC_ERROR
            }, 400


@ns.route('/transactions')
class TransactionList(Resource):
    @ns.doc('list_investment_transactions', security='Bearer')
    @jwt_required()
    def get(self):
        """Get all investment transactions for current user"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()

        # Get investment_id from query params if provided
        investment_id = request.args.get('investment_id', type=int)

        # Build query
        query = db.session.query(InvestmentTransaction).join(Investment).join(Portfolio).filter(
            Portfolio.user_id.in_(visible_user_ids(current_user_id))
        )

        if investment_id:
            query = query.filter(InvestmentTransaction.investment_id == investment_id)

        transactions = query.order_by(InvestmentTransaction.date.desc()).all()

        # Serialize
        result = investment_transactions_schema.dump(transactions)

        return {
            'success': True,
            'transactions': result
        }, 200

    @ns.doc('create_investment_transaction', security='Bearer')
    @ns.expect(transaction_model)
    @jwt_required()
    def post(self):
        """Create a new investment transaction"""
        err = _investments_required()
        if err:
            return err
        current_user_id = get_jwt_identity()
        data = request.get_json()

        # Verify investment belongs to user
        investment = db.session.query(Investment).join(Portfolio).filter(
            Investment.id == data.get('investment_id'),
            Portfolio.user_id.in_(visible_user_ids(current_user_id))
        ).first()

        if not investment:
            return {'success': False, 'error': 'Investment not found'}, 404

        refused = _refuse_holding_change(investment.portfolio, current_user_id)
        if refused:
            return refused

        try:
            new_transaction = InvestmentTransaction(
                investment_id=data.get('investment_id'),
                transaction_type=data.get('transaction_type'),
                shares=data.get('shares'),
                price=data.get('price'),
                date=data.get('date', datetime.utcnow()),
                fees=data.get('fees', 0),
                notes=data.get('notes', '')
            )

            # Update investment shares based on transaction type
            if data.get('transaction_type') == 'buy':
                investment.shares += data.get('shares')
            elif data.get('transaction_type') == 'sell':
                investment.shares -= data.get('shares')
            elif data.get('transaction_type') == 'split':
                # For stock splits, the shares value represents the split ratio
                split_ratio = data.get('shares')
                investment.shares *= split_ratio
                investment.purchase_price /= split_ratio

            db.session.add(new_transaction)
            db.session.commit()

            result = investment_transaction_schema.dump(new_transaction)

            return {
                'success': True,
                'transaction': result,
                'message': 'Transaction created successfully'
            }, 201

        except Exception as e:
            # Logged, not swallowed: this handler used to discard the exception
            # entirely, so a 500 reached the user as a bare "Internal server
            # error" with NOTHING in the container log. See #124.
            logger.exception('TransactionList.post failed')
            db.session.rollback()
            return {
                'success': False,
                'error': GENERIC_ERROR
            }, 400


@ns.route('/quote/<string:symbol>')
@ns.param('symbol', 'Stock symbol')
class StockQuote(Resource):
    @ns.doc('get_stock_quote', security='Bearer')
    @jwt_required()
    def get(self, symbol):
        """Get real-time stock quote with automatic fallback to FMP"""
        err = _investments_required()
        if err:
            return err
        exchange = request.args.get('exchange', 'US')

        # Use fallback function that tries yfinance first, then FMP
        stock_data = get_stock_data_with_fallback(symbol.upper(), exchange)

        if not stock_data:
            return {
                'success': False,
                'error': f"We couldn't find {symbol}. Check the symbol, or try again in a moment."
            }, 404

        return {
            'success': True,
            'quote': stock_data
        }, 200


@ns.route('/history/<string:symbol>')
@ns.param('symbol', 'Stock symbol')
class StockHistory(Resource):
    @ns.doc('get_stock_history', security='Bearer')
    @jwt_required()
    def get(self, symbol):
        """Get stock price history"""
        err = _investments_required()
        if err:
            return err
        exchange = request.args.get('exchange', 'US')
        period = request.args.get('period', '1mo')  # 1d, 1mo, 3mo, 1y, etc.

        history_data = yf_cache.get_ticker_history(symbol.upper(), exchange, period)

        if not history_data:
            return {
                'success': False,
                'error': f'History not found for: {symbol}'
            }, 404

        return {
            'success': True,
            'history': history_data
        }, 200


@ns.route('/performance')
class PortfolioPerformance(Resource):
    @ns.doc('portfolio_performance', security='Bearer')
    @jwt_required()
    def get(self):
        """What today's holdings were worth each day of a period: `period` is 1mo, 6mo or 1y."""
        err = _investments_required()
        if err:
            return err
        period = request.args.get('period', '6mo')
        if period not in ('1mo', '6mo', '1y'):
            return {'success': False, 'error': 'period is 1mo, 6mo or 1y.'}, 400
        current_user_id = get_jwt_identity()
        # `read_scope`, not `visible_user_ids`: a personal access token reads only its owner's holdings (D-50).
        investments = db.session.query(Investment).join(Portfolio).filter(
            Portfolio.user_id.in_(read_scope(current_user_id))).all()
        to_code = reader_code(current_user_id)
        out = performance(investments, to_code, period,
                          lambda symbol, p: yf_cache.get_ticker_history(symbol.upper(), 'US', p))
        return {'success': True, 'currency': to_code, **out}, 200


@ns.route('/exchanges')
class ExchangeList(Resource):
    @ns.doc('list_exchanges', security='Bearer')
    @jwt_required()
    def get(self):
        """Get list of supported stock exchanges"""
        err = _investments_required()
        if err:
            return err
        exchanges = yf_cache.get_available_exchanges()

        return {
            'success': True,
            'exchanges': exchanges
        }, 200
