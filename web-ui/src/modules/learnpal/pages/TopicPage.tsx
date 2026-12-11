import { ServerCopy } from '../../../components/common/Data';
import React, { useCallback, useEffect, useState } from 'react';
import { PageHero } from '../../../components/PageHero';
import { Surface } from '../../../components/common/Surface';
import { ListRow } from '../../../components/list/ListRow';
import { Link, useParams } from 'react-router-dom';
import { BookOpen, Loader2, Lock } from 'lucide-react';
import { BadgeIcon } from '../../../components/BadgeIcon';
import { useLessonReader, type LessonReaderApi } from '../LessonReader';
import { SkillsCard, useSkillsProgress } from '../SkillsCard';
import { learnpalService } from '../service';
import { apiErrorMessage } from '../../../utils/apiError';
import type { LearnStats, LessonRow, StatsNext, StatsRecent } from '../../../types/learnpal';
import { groupReads } from '../groupReads';

/**
 * learnPal's home — what you have learned, the hardest you have climbed, and
 * what is next.
 *
 * *** `/learnpal` USED TO BE THE RANGE, WHICH IS A PICTURE AND NOT A
 * PROGRESSION. *** The range answers "how big are my goals"; this answers "what
 * have I got, and what do I do next", which is the question the owner asked for
 * a surface for. The range now lives at `/learnpal/range` and is linked from
 * here.
 *
 * *** THERE IS NO POINTS TILE, AND IT IS ABSENT ON PURPOSE. *** Owner decision
 * 2026-09-11: learnPal has no points at all — no ledger, no column, no table.
 * Points are meant to come from ANSWERING and no quiz exists yet, so a points
 * tile would read **0 for ever with no way to move it**. Every figure on this
 * page is a count of rows that exist.
 *
 * *** AND NO PROSE IS INVENTED HERE. *** A mountain's fact and summit note are
 * seeded content a human approved; a lesson with `has_body: false` is offered
 * as a title with no reader rather than described; and "why it is locked" comes
 * from the server, which returns `null` rather than guessing.
 */




const mutedStyle: React.CSSProperties = { fontSize: 14, color: 'var(--text-secondary)' };


/**
 * *** THESE ROWS WERE NOT CLICKABLE AND THEY SHOULD ALWAYS HAVE BEEN. ***
 * Owner, 2026-09-16: *"on learnpal, i cant seem to click on my recently
 * finished lessons. we should be able to do that"*. They were plain `<li>`s
 * with a gear icon and two lines of text — the one list on the app that names
 * lessons you have EARNED, with no way to read any of them, while `Lessons`
 * had a working reader one file away.
 *
 * The row itself is the trigger rather than a "Read" button on the end, because
 * this list is short and every row in it is already yours: a button would be a
 * second thing to aim at for an action the whole row means. `Lessons` keeps its
 * button, because there a row can be LOCKED and the button is what distinguishes
 * the ones you can open.
 *
 * *** A ROW WITH NO WRITE-UP IS NOT A TRIGGER, AND THAT IS NOT AN OVERSIGHT. ***
 * Eleven approved drafts are unseeded and four lessons are deliberately
 * unwritten, so an earned lesson with nothing to read is expected. It still says
 * "no write-up yet" and it renders as a plain `<li>` — a button onto blank space
 * looks broken, which is the same call `Lessons` already made via `has_body`.
 * `reader.canOpen` is that rule, in one place now.
 */
const RecentRow: React.FC<{
  row: StatsRecent;
  reader: LessonReaderApi;
}> = ({ row, reader }) => {
  const openable = reader.canOpen(row);
  const busy = reader.opening === row.slug;

  const body = (
    <>
    <span style={{ lineHeight: 0, marginTop: 2 }}>
      <BadgeIcon slug={row.gear_slug ?? row.slug} size={34} />
    </span>
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
        <ServerCopy>{row.title}</ServerCopy>
      </div>
      <div style={mutedStyle}>
        {/* *** `goal_name` IS NULLABLE TWICE OVER AND "by None" MUST NEVER
            PRINT. *** A predicate-gated lesson has no goal behind it, and the
            FK is `ondelete='SET NULL'` so a lesson unlocked by a goal the user
            has since deleted keeps the unlock and loses the attribution. */}
        {row.goal_name
          ? <>Unlocked by <strong style={{ color: 'var(--text-primary)' }}>{row.goal_name}</strong></>
          : 'Unlocked'}
        {row.unlocked_at && <> · {new Date(row.unlocked_at).toLocaleDateString()}</>}
        {/* Said plainly rather than hidden: eleven approved drafts are not
            seeded and four are deliberately unwritten, so an earned lesson
            with nothing to read is expected. */}
        {!row.has_body && <> · <em>{'no write-up yet'}</em></>}
        {busy && <> {'· opening…'}</>}
      </div>
    </div>
    </>
  );

  const shell: React.CSSProperties = {
    display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 0',
    borderTop: '1px solid var(--border-light)',
  };

  if (!openable) return <li style={shell}>{body}</li>;

  return (
    <li style={{ ...shell, padding: 0, borderTop: 'none' }}>
      {/* A real `<button>`, not a div with an onClick: this is keyboard
          reachable, it announces itself, and `every-page.spec.ts`'s axe run
          would have caught the alternative. Full width and left-aligned so the
          hit area is the row a reader is already looking at. */}
      <button
        type="button"
        onClick={() => reader.open(row)}
        disabled={busy}
        aria-label={`Read: ${row.title}`}
        style={{
          display: 'flex', alignItems: 'flex-start', gap: 10,
          width: '100%', padding: '10px 0', textAlign: 'left',
          borderTop: '1px solid var(--border-light)',
          borderLeft: 'none', borderRight: 'none', borderBottom: 'none',
          background: 'transparent',
          cursor: busy ? 'default' : 'pointer',
          font: 'inherit', color: 'inherit',
        }}
      >
        {body}
      </button>
    </li>
  );
};

const NextRow: React.FC<{ row: StatsNext }> = ({ row }) => (
  <li style={{
    display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 0',
    borderTop: '1px solid var(--border-light)',
  }}>
    <span style={{ lineHeight: 0, marginTop: 2, opacity: 0.3 }}>
      <BadgeIcon slug={row.gear_slug ?? row.slug} size={34} />
    </span>
    <div style={{ minWidth: 0, flex: 1 }}>
      <div style={{
        fontSize: 14, fontWeight: 600, color: 'var(--text-primary)',
        display: 'flex', alignItems: 'center', gap: 6,
      }}>
        <Lock size={13} aria-hidden="true" style={{ color: 'var(--text-secondary)' }} />
        <ServerCopy>{row.title}</ServerCopy>
      </div>
      {/* *** THE SERVER RETURNS `null` WHEN IT CANNOT EXPLAIN A LOCK, AND THAT
          IS RENDERED AS NOT KNOWING. *** `checks.check_reason` is fail-closed
          for a `check_type` this build does not implement, exactly as
          `run_check` refuses to unlock one. A plausible sentence about a
          condition nothing tests is worse than saying nothing. */}
      <div style={mutedStyle}>
        {row.reason ? <ServerCopy>{row.reason}</ServerCopy> : 'Opens on its own; we cannot say what moves it yet'}
      </div>
    </div>
    {row.goal_progress !== null && (
      <div style={{ ...mutedStyle, whiteSpace: 'nowrap' }}>
        {`${Math.round(row.goal_progress * 100)}% now`}
      </div>
    )}
  </li>
);


/**
 * One Learn topic (redesign W3, Learn C, 2026-11-26). `core` is Money basics: the six skills, the longer reads grouped by
 * skill, what opens next and what was finished (what the old Learn home stacked under everything else). Core serves no
 * module tracks, so any other id says it was not found.
 */
export const TopicPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const [stats, setStats] = useState<LearnStats | null>(null);
  const [lessons, setLessons] = useState<LessonRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reader = useLessonReader();
  const learnSkills = useSkillsProgress();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStats(await learnpalService.getStats());
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn\'t load learnPal. Try again in a moment.'));
    } finally {
      setLoading(false);
    }
    // The longer reads are a second, optional read: a failure only hides that section.
    learnpalService.getLessons().then((r) => setLessons(r?.lessons ?? null)).catch(() => setLessons(null));
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (loading) {
    return (
      <div className="fp-page">
        <Loader2 size={20} className="animate-spin" aria-label={'Loading learnPal'} />
      </div>
    );
  }

  // `null` means the module is not installed, which is not an error state.
  if (!stats) {
    return (
      <div className="fp-page">
        <div className="page-container">
          <PageHero area="learn" ridge="learn" size="compact" title={'Learn'}
            answer={<p className="fp-hero-line">{'Learn is not turned on here.'}</p>} />
        </div>
      </div>
    );
  }

  const isCore = id === 'core';
  const { groups, other } = groupReads(lessons ?? [], learnSkills.skills);
  const recentSlugs = new Set(stats.recent.map((r) => r.slug));
  const readRow = (row: LessonRow, i: number) => {
    const openable = reader.canOpen(row);
    return (
      <ListRow key={row.slug} index={i} data-testid={`read-${row.slug}`}
        icon={<BookOpen size={19} strokeWidth={1.75} />}
        title={<ServerCopy>{row.title}</ServerCopy>}
        amount={<span className={recentSlugs.has(row.slug) ? 'fp-read-meta' : 'fp-read-meta is-new'}>
          {!row.has_body ? 'no write-up yet'
            : recentSlugs.has(row.slug) ? 'Read' : 'New'}
        </span>}
        onOpen={openable ? () => reader.open(row) : undefined}
        openLabel={openable ? `Read: ${row.title}` : undefined}
      />
    );
  };

  return (
    <div className="fp-page">
      <div className="page-container">
        <Link to="/learnpal" className="fp-text-btn fp-topic-back">{'Back to Learn'}</Link>
        <PageHero area="learn" data-testid="topic-hero" ridge="learn" size="compact"
          title={isCore ? 'Money basics' : 'Learn'}
          answer={isCore ? <p className="fp-hero-line" style={{ marginTop: 0 }}>Your month, fixed costs, a buffer, interest, debt</p>
            : undefined} />

        {(error || reader.error) && <div role="alert" className="fp-inline-error">{error || reader.error}</div>}

        {!isCore && (
          <p className="fp-empty-line" data-testid="topic-not-found">{'That topic was not found.'}</p>
        )}

        {isCore && learnSkills.skills && (
          <div className="fp-learn-skills">
            <SkillsCard skills={learnSkills.skills} thisWeekSkill={null} onChanged={learnSkills.reload} />
          </div>
        )}

        {isCore && (<div className="fp-learn-grid">
          <Surface title={'Longer reads'} titleId="longer-reads" data-testid="learnpal-reads"
            meta={lessons ? `${lessons.filter((l) => l.earned).length} opened by your numbers` : undefined}>
            {lessons === null ? null : groups.length === 0 && other.length === 0 ? (
              <p className="fp-empty-line">{'Nothing yet. A lesson opens when your own figures reach it.'}</p>
            ) : (
              <>
                {groups.map((g) => (
                  <section key={g.id} className="fp-read-group" aria-labelledby={`reads-${g.id}`}>
                    <h3 id={`reads-${g.id}`} className="fp-read-group__title">{g.title}</h3>
                    <ul className="fp-list">{g.rows.map(readRow)}</ul>
                  </section>
                ))}
                {other.length > 0 && (
                  <section className="fp-read-group" aria-labelledby="reads-other">
                    <h3 id="reads-other" className="fp-read-group__title">{'More reads'}</h3>
                    <ul className="fp-list">{other.map(readRow)}</ul>
                  </section>
                )}
              </>
            )}
            {/* What opens next, folded: each lock's reason is the SERVER's, never derived here. */}
            <details className="fp-read-next" data-testid="learnpal-next">
              <summary>{stats.next.length > 0
                ? (stats.next.length === 1 ? 'One more opens as you go' : `${stats.next.length} more open as you go`)
                : 'You have everything there is. More lessons are being written.'}</summary>
              {stats.next.length > 0 && (
                <ul style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>
                  {stats.next.map((row) => <NextRow key={row.slug} row={row} />)}
                </ul>
              )}
            </details>
            <Link to="/learnpal/lessons" className="fp-text-btn">{'See every lesson, by skill'}</Link>
          </Surface>

          <div className="fp-learn-side">
            <Surface title={'Recently finished'} titleId="recently-finished" data-testid="learnpal-recent">
              {stats.recent.length === 0 ? (
                <p className="fp-empty-line" style={{ padding: '8px 0', textAlign: 'left' }}>{'Nothing yet. A lesson opens when your own figures reach it.'}</p>
              ) : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {stats.recent.slice(0, 4).map((row) => <RecentRow key={row.slug} row={row} reader={reader} />)}
                </ul>
              )}
            </Surface>
          </div>
        </div>)}

        {reader.panel}
      </div>
    </div>
  );
};

export default TopicPage;
