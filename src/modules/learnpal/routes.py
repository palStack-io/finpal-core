"""learnPal API endpoints — module-local routes.

Registered into Flask-RESTX via `LearnPalModule.get_namespaces()`.

learnpal_ns — /api/v1/learnpal/...

*** C1b DELIBERATELY HAD NO HTTP SURFACE; THIS IS C1c's. *** The engine is
reached from the goal write path and the nightly task, and it stays that way:
nothing here unlocks anything. These are read endpoints over state the engine
produced, plus one explicit "I read it" write.

*** AND "THE GOAL WRITE PATH" WAS FICTION UNTIL D-187. *** The sentence above
was written before anything called `evaluate_for_goal`, so for the whole of
C1b and C1c the nightly cron was the only entry point in existence — and the
llm demo has no scheduler, so every read endpoint here truthfully reported
`read: 0 of 8` to a user with a finished goal. **A route is not evidence that
the thing behind it has ever run.**

*** EVERY ROUTE HERE VANISHES WHEN THE MODULE IS OFF, *** because the namespace
is only registered through the manifest. A client must therefore treat a 404 on
these paths as "learnPal is not installed" and render nothing, NOT as an error --
which is the same discipline as `peak` being absent from a goal payload.
"""

import logging
from datetime import datetime, timedelta

from flask import request
from flask_restx import Namespace, Resource, fields
from flask_jwt_extended import jwt_required, get_jwt_identity

from src.extensions import db
from src.modules.learnpal.models import LearnCompletion, LearnMilestone, LearnQuizAnswer
from src.modules.learnpal.lesson_quizzes import QUIZZES, quiz_for
from src.modules.learnpal.range import range_for_user
from src.modules.learnpal.stats import stats_for_user

from src.models.user import User
from src.modules.learnpal import marks as _marks
from src.modules.learnpal.learn_skills import WHY_FALLBACKS, WHY_SCREENS, skill_by_id, teaches_screen
from src.modules.learnpal.models import LearnRecall, LearnSkillMark
from src.modules.learnpal.recall import (
    CHOICES, RecallNotFound, answer_recall, due_recall, quiet_day)
from src.modules.learnpal.short_figures import figures_for, relevant_short_lessons
from src.modules.learnpal.short_lessons import (
    NOT_NOW_LINE, SHORT_LESSONS, UNDERSTOOD_LINE, WHEN_PROMPT)

learnpal_ns = Namespace('learnpal', description='learnPal lessons, gear and the range')

logger = logging.getLogger(__name__)

SET_ASIDE_DAYS = 30
NOT_SURE_LABEL = 'Not sure yet'


@learnpal_ns.route('/range')
class LearnRange(Resource):
    @jwt_required()
    def get(self):
        """Every peak grouped by scale, the ground, the strips and the kit.

        One request because four surfaces need the same joins: the range screen,
        the goals-page banner, the per-goal strip and the gear kit.
        """
        user_id = get_jwt_identity()
        return {'success': True, 'range': range_for_user(user_id)}, 200


@learnpal_ns.route('/stats')
class LearnStats(Resource):
    @jwt_required()
    def get(self):
        """The learnPal HOME: progress, the hardest climb, and what is next.

        *** NOT MORE KEYS ON `/range`. *** `range.py` serves four surfaces off
        one payload, including the strip that draws on every goal card; adding
        home-only fields would make all four carry them. See `stats.py`'s header
        for the rest of the reasoning, and for why there is no points figure
        anywhere in it.
        """
        user_id = get_jwt_identity()
        return {'success': True, 'stats': stats_for_user(user_id)}, 200


@learnpal_ns.route('/lessons')
class LearnLessons(Resource):
    @jwt_required()
    def get(self):
        """Every lesson, with whether this user has it. The "see all" surface.

        *** THE BODY IS NOT SENT HERE. *** A list of twenty lessons with their
        prose is a large payload almost none of which gets read, and the reader
        fetches one at a time. `has_body` says whether there is anything to open,
        so the client does not offer a reader for a lesson that has no text yet.
        Since C1d all nineteen seeded lessons carry their prose, so on a booted
        stack this is `true` throughout -- but it stays in the payload because a
        milestone may legitimately ship ahead of its write-up, and because a row
        whose body an operator cleared must not offer a reader onto blank
        space.
        """
        user_id = get_jwt_identity()
        earned = {row[0] for row in
                  LearnCompletion.query
                  .with_entities(LearnCompletion.milestone_slug)
                  .filter_by(user_id=user_id).all()}
        rows = LearnMilestone.query.order_by(LearnMilestone.sort_order).all()
        return {
            'success': True,
            'lessons': [{
                'slug': m.slug,
                'title': m.title,
                'gear_slug': m.gear_slug,
                'surface': m.surface,
                'applies_to_direction': m.applies_to_direction,
                'unlock_at_progress': (float(m.unlock_at_progress)
                                       if m.unlock_at_progress is not None else None),
                # `earned` decides the kit and nothing else: every lesson with text opens (2026-12-31).
                'earned': m.slug in earned,
                'open': bool(m.body_md),
                'has_body': bool(m.body_md),
            } for m in rows],
            'read': len([m for m in rows if m.slug in earned]),
            'total': len(rows),
        }, 200


@learnpal_ns.route('/lessons/<string:slug>')
class LearnLesson(Resource):
    @jwt_required()
    def get(self, slug):
        """One lesson, with its body.

        *** EVERY LESSON OPENS (2026-12-31). *** Until then a lesson not yet earned answered with a title and no text.
        `earned` still comes only from the person's own figures and decides the kit; reading gives none. `locked` stays
        for older phone apps and is always False.
        """
        user_id = get_jwt_identity()
        m = LearnMilestone.query.filter_by(slug=slug).first()
        if m is None:
            return {'success': False, 'error': 'Lesson not found'}, 404

        earned = LearnCompletion.query.filter_by(
            user_id=user_id, milestone_slug=slug).first() is not None
        return {
            'success': True,
            'lesson': {
                'slug': m.slug,
                'title': m.title,
                'gear_slug': m.gear_slug,
                'surface': m.surface,
                'earned': earned,
                'body_md': m.body_md,
                'locked': False,
                # Phase 5d: the quick check and the lesson's one action stay with an earned lesson.
                'quiz': quiz_for(m.slug) if earned else None,
            },
        }, 200


quiz_answers_model = learnpal_ns.model('LearnQuizAnswers', {
    'answers': fields.List(fields.Raw, required=True,
                           description='[{question_id, choice}] where choice is "0".."2" or "not_sure"'),
})


@learnpal_ns.route('/lessons/<string:slug>/quiz')
class LearnLessonQuiz(Resource):
    @learnpal_ns.expect(quiz_answers_model, validate=False)
    @jwt_required()
    def post(self, slug):
        """Record a lesson's quick-check answers. Awards nothing.

        Refuses a lesson the user has not earned (the quiz is part of the lesson). Unknown questions and
        choices are ignored rather than stored; "not_sure" is recorded as not right, never as wrong.
        """
        from flask import request
        user_id = get_jwt_identity()
        quiz = QUIZZES.get(slug)
        if quiz is None or LearnMilestone.query.filter_by(slug=slug).first() is None:
            return {'success': False, 'error': 'Lesson not found'}, 404
        if LearnCompletion.query.filter_by(user_id=user_id, milestone_slug=slug).first() is None:
            return {'success': False, 'error': 'This lesson is not unlocked yet'}, 409
        by_id = {q['id']: q for q in quiz['questions']}
        stored = 0
        for a in (request.get_json(silent=True) or {}).get('answers') or []:
            q = by_id.get(str(a.get('question_id', '')))
            choice = str(a.get('choice', ''))
            if q is None or choice not in ('0', '1', '2', 'not_sure'):
                continue
            right = choice != 'not_sure' and bool(q['options'][int(choice)]['right'])
            db.session.add(LearnQuizAnswer(user_id=user_id, milestone_slug=slug,
                                           question_id=q['id'], choice=choice, right=right))
            stored += 1
        db.session.commit()
        return {'success': True, 'recorded': stored}, 200


@learnpal_ns.route('/lessons/<string:slug>/read')
class LearnLessonRead(Resource):
    @jwt_required()
    def post(self, slug):
        """Record that the user read a lesson they had already unlocked.

        *** THIS CANNOT UNLOCK ANYTHING, AND THAT IS THE WHOLE POINT. *** The
        engine decides what opens, from altitude and from predicates. If this
        could create a completion, a client could award itself every piece of
        gear by POSTing a list of slugs. So it refuses a slug the user has not
        earned, and on one they have it is idempotent.

        It exists to move `verified_by` from the engine's `read` to an explicit
        acknowledgement later, and because the daily-lesson queue needs somewhere
        to record "seen" -- points still come from ANSWERING, never from this.
        """
        user_id = get_jwt_identity()
        if LearnMilestone.query.filter_by(slug=slug).first() is None:
            return {'success': False, 'error': 'Lesson not found'}, 404

        row = LearnCompletion.query.filter_by(
            user_id=user_id, milestone_slug=slug).first()
        if row is None:
            return {'success': False,
                    'error': 'This lesson is not unlocked yet'}, 409

        db.session.commit()
        return {'success': True, 'slug': slug, 'verified_by': row.verified_by}, 200


# ---------------------------------------------------------------------------
# Learn as you use it. Every `enabled` below is `learning_on(user)`: NULL reads
# as on, only an explicit False is off. Off sends empty teaching, never a 4xx.
# ---------------------------------------------------------------------------

def _user(user_id):
    return db.session.get(User, user_id)


def _local_today(user):
    """The person's own date (their saved timezone), else the UTC date. The hard-month opening
    reads the same function, so quiet_day and the opening agree near midnight."""
    from src.services.onboarding.hard_month import local_today
    return local_today(user)


def _set_aside_recently(user_id, skill_id):
    row = LearnSkillMark.query.filter_by(user_id=user_id, skill=skill_id).first()
    if row is None or row.set_aside_at is None:
        return False
    return row.set_aside_at > datetime.utcnow() - timedelta(days=SET_ASIDE_DAYS)


def _render(short_id, template_key, figures):
    """A template filled with the person's figures, or None when a figure is missing."""
    try:
        return SHORT_LESSONS[short_id][template_key].format(**figures)
    except KeyError as missing:
        logger.warning('short lesson %s: %s template needs figure %s', short_id, template_key, missing)
        return None


def _card(user_id, short_id, figures):
    """The card dict, or None when its template cannot be filled (treated as not relevant)."""
    short = SHORT_LESSONS[short_id]
    text = _render(short_id, 'card', figures)
    if text is None:
        return None
    return {'id': short_id, 'skill': short['skill'], 'card': text, 'action': short['action']}


def _open_one(user_id, short_id):
    """(short_id, figures) when the lesson is open: its skill not used, not set aside lately, and
    the lesson relevant (figures build and the card renders). Else None."""
    skill_id = SHORT_LESSONS[short_id]['skill']
    if _marks.used_on_money(user_id, skill_id) or _set_aside_recently(user_id, skill_id):
        return None
    figures = figures_for(user_id, short_id)
    if figures is None or _card(user_id, short_id, figures) is None:
        return None
    return short_id, figures


def _open_cards(user_id, first_only=False):
    """Relevant short lessons whose skill is not used and not set aside in the last 30 days.

    The cheap checks (used, set aside) come first, and figures are built once per lesson
    (they are the relevance check). `first_only` stops at the first card (/this-week).
    """
    out = []
    for short_id in SHORT_LESSONS:
        opened = _open_one(user_id, short_id)
        if opened is not None:
            out.append(opened)
            if first_only:
                break
    return out


def _why_cards(user_id, screen):
    """The open lessons for one screen's "Why?" slot: its own (`learn_skills.py`'s table), else ONE fallback.

    Both come from `_open_cards`, so a used skill and one set aside in the last 30 days never appear either way.
    """
    opened = _open_cards(user_id)
    own = [pair for pair in opened if teaches_screen(SHORT_LESSONS[pair[0]]['skill'], screen)]
    if own:
        return own
    by_skill = {}
    for pair in opened:
        by_skill.setdefault(SHORT_LESSONS[pair[0]]['skill'], pair)
    for skill_id in WHY_FALLBACKS.get(screen, ()):
        if skill_id in by_skill:
            return [by_skill[skill_id]]
    return []


def _week_pick(user, user_id, today):
    """This week's lesson, held Monday to Sunday (spec 5.5: "it stays the same all week unless taken
    or set aside, then the next one comes"). Returns ((short_id, figures) or None, monday).

    The held lesson is kept while it is still open; once it is taken (used), set aside or no longer
    relevant, the next open one is picked and held instead. The pick is saved on the user row.
    """
    monday = today - timedelta(days=today.weekday())
    held = None
    if user is not None and user.learn_week_of == monday and user.learn_week_lesson in SHORT_LESSONS:
        held = _open_one(user_id, user.learn_week_lesson)
    if held is None:
        cards = _open_cards(user_id, first_only=True)
        held = cards[0] if cards else None
        if held is not None and user is not None and \
                (user.learn_week_of, user.learn_week_lesson) != (monday, held[0]):
            user.learn_week_of, user.learn_week_lesson = monday, held[0]
            db.session.commit()
    return held, monday


finish_model = learnpal_ns.model('LearnShortFinish', {
    'outcome': fields.String(required=True, description='"finished", "action" or "not_now"'),
})

recall_answer_model = learnpal_ns.model('LearnRecallAnswer', {
    'choice': fields.String(required=True, description='"0".."2", "not_sure" or "not_now"'),
})


@learnpal_ns.route('/skills-progress')
class LearnSkillsProgress(Resource):
    @jwt_required()
    def get(self):
        """The six skills and their marks. Listed even when learning is off.

        Each skill also names its short lesson (`short`) when that lesson applies to this person's numbers
        right now (GET short/<id> would answer 200), else None: the skills trail links only to a lesson that opens.
        `lessons` lists the skill's long-lesson slugs, so Learn's Money basics can group its longer reads by skill.
        """
        user_id = get_jwt_identity()
        skills = _marks.skills_progress(user_id)
        relevant = set(relevant_short_lessons(user_id))
        by_skill = {short['skill']: sid for sid, short in SHORT_LESSONS.items() if sid in relevant}
        for row in skills:
            row['short'] = by_skill.get(row['id'])
            row['lessons'] = list(skill_by_id(row['id'])['lessons'])
        return {'enabled': _marks.learning_on(_user(user_id)), 'skills': skills}, 200


@learnpal_ns.route('/why')
class LearnWhy(Resource):
    @jwt_required()
    @_marks.memoised
    def get(self):
        """Cards for one screen: relevant, not yet used, not set aside lately; a fallback when none of its own is."""
        user_id = get_jwt_identity()
        screen = request.args.get('screen', '')
        if screen not in WHY_SCREENS:
            return {'success': False, 'error': 'Unknown screen'}, 400
        if not _marks.learning_on(_user(user_id)):
            return {'enabled': False, 'cards': []}, 200
        cards = [_card(user_id, sid, fig) for sid, fig in _why_cards(user_id, screen)]
        return {'enabled': True, 'cards': cards}, 200


@learnpal_ns.route('/short/<string:short_id>')
class LearnShort(Resource):
    @jwt_required()
    def get(self, short_id):
        """One short lesson with the person's own figures; 404 when it is not relevant."""
        user_id = get_jwt_identity()
        short = SHORT_LESSONS.get(short_id)
        figures = figures_for(user_id, short_id) if short else None
        number = _render(short_id, 'number', figures) if figures is not None else None
        if figures is None or number is None or _render(short_id, 'card', figures) is None:
            return {'success': False, 'error': 'Lesson not found'}, 404
        return {'id': short_id, 'skill': short['skill'],
                'skill_title': skill_by_id(short['skill'])['title'],
                'long_lesson': short.get('long_lesson'),
                'number': number,
                'explain': short['explain'], 'try': figures['try'], 'action': short['action'],
                'when': bool(short['when']),
                'lines': {'not_now': NOT_NOW_LINE, 'understood': UNDERSTOOD_LINE,
                          'when_prompt': WHEN_PROMPT}}, 200


@learnpal_ns.route('/short/<string:short_id>/finish')
class LearnShortFinish(Resource):
    @learnpal_ns.expect(finish_model, validate=False)
    @jwt_required()
    def post(self, short_id):
        user_id = get_jwt_identity()
        if short_id not in SHORT_LESSONS:
            return {'success': False, 'error': 'Lesson not found'}, 404
        user = _user(user_id)
        outcome = (request.get_json(silent=True) or {}).get('outcome')
        if not _marks.learning_on(user):
            # Off: write nothing, hand back the row as it stands.
            skill = skill_by_id(SHORT_LESSONS[short_id]['skill'])
            row = _marks._mark_row(user_id, skill['id'])
            return _marks._progress_row(skill, row, _marks.used_on_money(user_id, skill['id'])), 200
        figures = figures_for(user_id, short_id)
        if figures is None or _render(short_id, 'card', figures) is None:
            return {'success': False, 'error': 'Lesson not found'}, 404
        try:
            return _marks.record_finish(user_id, short_id, outcome, _local_today(user)), 200
        except ValueError:
            return {'success': False, 'error': 'Unknown outcome'}, 400


@learnpal_ns.route('/this-week')
class LearnThisWeek(Resource):
    @jwt_required()
    @_marks.memoised
    def get(self):
        """This week's held short lesson and its Monday-Sunday dates, or None (off, a quiet day, nothing to teach)."""
        user_id = get_jwt_identity()
        user = _user(user_id)
        if not _marks.learning_on(user):
            return {'enabled': False, 'lesson': None}, 200
        if quiet_day(user_id, _local_today(user)):
            return {'enabled': True, 'lesson': None}, 200
        held, monday = _week_pick(user, user_id, _local_today(user))
        lesson = _card(user_id, *held) if held else None
        if lesson is None:
            return {'enabled': True, 'lesson': None}, 200
        # The dates the card names ("This week, Nov 16 - 22"), so a held lesson never looks stale.
        return {'enabled': True, 'lesson': lesson,
                'week': {'start': monday.isoformat(), 'end': (monday + timedelta(days=6)).isoformat()}}, 200


@learnpal_ns.route('/recall')
class LearnRecallToday(Resource):
    @jwt_required()
    @_marks.memoised
    def get(self):
        """The one quiz question due today, or None."""
        user_id = get_jwt_identity()
        user = _user(user_id)
        if not _marks.learning_on(user):
            return {'enabled': False, 'recall': None}, 200
        recall = due_recall(user_id, _local_today(user))
        question = None
        if recall is not None:
            question = next((q for q in (QUIZZES.get(recall.milestone_slug) or {}).get('questions') or []
                             if q['id'] == recall.question_id), None)
        if recall is None or question is None:
            return {'enabled': True, 'recall': None}, 200
        return {'enabled': True, 'recall': {
            'id': recall.id, 'skill': recall.skill, 'prompt': question['prompt'],
            'options': [o['text'] for o in question['options']],
            'not_sure_label': NOT_SURE_LABEL}}, 200


@learnpal_ns.route('/recall/<int:recall_id>')
class LearnRecallAnswer(Resource):
    @learnpal_ns.expect(recall_answer_model, validate=False)
    @jwt_required()
    def post(self, recall_id):
        """Answer a recall. 404 for a recall that is missing, finished or someone else's (checked
        first, so a foreign id reveals nothing); 400 for an unknown choice; 409 `{success: false, error}` when it is not due yet
        or a recall was already answered today, the same schedule `GET /recall` follows."""
        user_id = get_jwt_identity()
        choice = (request.get_json(silent=True) or {}).get('choice')
        today = _local_today(_user(user_id))
        recall = db.session.get(LearnRecall, recall_id)
        if recall is None or recall.user_id != user_id or recall.done_at is not None:
            return {'success': False, 'error': 'Recall not found'}, 404
        if str(choice) not in CHOICES:
            return {'success': False, 'error': 'Unknown choice'}, 400
        if recall.due_on > today:
            return {'success': False, 'error': 'This question is not due yet'}, 409
        if LearnRecall.query.filter(LearnRecall.user_id == user_id,
                                    LearnRecall.answered_on == today).first() is not None:
            return {'success': False, 'error': 'One question a day: this one waits for tomorrow'}, 409
        try:
            return answer_recall(recall_id, user_id, str(choice), today), 200
        except RecallNotFound:
            return {'success': False, 'error': 'Recall not found'}, 404
        except ValueError:
            return {'success': False, 'error': 'Unknown choice'}, 400
