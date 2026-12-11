/**
 * "Your skills" as a trail (design move 2A, spec 2026-11-20): six waypoints on a gentle path, one card per skill
 * under it. Each card says its three marks in words with a filled or outline mark: "Understood", "Used on your
 * money", "Still remembered". The marks are independent (any one can be on alone), so they are three separate
 * statements, never steps on a scale. The skill held in This week is highlighted ("This week"). Each card opens its
 * short lesson in the centred lesson panel: "Start, 1 min" when not understood yet, "Read why, 1 min" after.
 *
 * Same component on the Dashboard (its own full-width row) and the Learn page. Below a 768px container the
 * waypoints run down the left edge with the cards beside them (`.fp-skills-trail` in finpal-theme.css).
 *
 * No entrance motion: the Dashboard's own entrance already moves the page. Hidden when learning is off or the fetch
 * fails. A card links only to a lesson that opens: skills-progress names each skill's short lesson (`short`) when it
 * applies to the person's numbers now, else null and the card has no link.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { SectionCard } from '../../components/SectionCard';
import { learnpalService } from './service';
import { ShortLessonPanel } from './ShortLessonPanel';
import { SHORT_FOR_SKILL } from './shortForSkill';
import type { SkillMarks, SkillProgress } from '../../types/learnpal';

export interface SkillsProgressState {
  /** True while the fetch is out: the Dashboard reserves the row so the page does not jump. */
  loading: boolean;
  /** `null` when off, empty or failed: no card. */
  skills: SkillProgress[] | null;
  /** Fetch again (after a short lesson is finished from the trail). */
  reload: () => void;
}

export function useSkillsProgress(): SkillsProgressState {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const [state, setState] = useState<{ loading: boolean; skills: SkillProgress[] | null }>({ loading: true, skills: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    learnpalService.getSkillsProgress()
      .then((r) => { if (live) setState({ loading: false, skills: r.enabled && r.skills.length > 0 ? r.skills : null }); })
      .catch(() => { if (live) setState({ loading: false, skills: null }); });
    return () => { live = false; };
  }, [userId, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  return { ...state, reload };
}

/** The waypoints' rise and fall, in the path's own units (0 = top of a 70-unit band). A gentle path, not a climb. */
const WAVE = [48, 22, 30, 46, 32, 16];

/** A smooth path through the six waypoints at the centres of six equal columns (viewBox 600 x 70). */
const trailPath = (): string => {
  const pts = WAVE.map((y, i) => [50 + i * 100, y] as const);
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
    d += ` C ${x0 + 50} ${y0} ${x1 - 50} ${y1} ${x1} ${y1}`;
  }
  return d;
};

const MarkList: React.FC<{ marks: SkillMarks }> = ({ marks }) => {
  const rows = [
    { key: 'understood', on: marks.understood, word: 'Understood', off: 'Not yet understood' },
    { key: 'used', on: marks.used, word: 'Used on your money', off: 'Not yet used on your money' },
    { key: 'remembered', on: marks.remembered, word: 'Still remembered', off: 'Not yet remembered' },
  ];
  return (
    <ul className="fp-skill-marks">
      {rows.map((r) => (
        <li key={r.key} data-mark={r.key} data-filled={r.on ? 'true' : 'false'} className={r.on ? 'is-on' : undefined}>
          <span aria-hidden="true" className="fp-skill-mark" />
          {/* The word is always shown; a screen reader hears the state too ("Not yet understood"). */}
          <span aria-hidden="true">{r.word}</span>
          <span className="sr-only">{r.on ? r.word : r.off}</span>
        </li>
      ))}
    </ul>
  );
};

export interface SkillsCardProps {
  skills: SkillProgress[];
  /** The skill id held in This week (`this-week.lesson.skill`), highlighted. */
  thisWeekSkill?: string | null;
  /** After a lesson opened here is finished: the caller refetches the marks. */
  onChanged?: () => void;
  /** "Open Learn" in the card head (the Dashboard; the Learn page is already there). */
  learnLink?: boolean;
}

export const SkillsCard: React.FC<SkillsCardProps> = ({ skills, thisWeekSkill, onChanged, learnLink }) => {
  const [open, setOpen] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const close = () => { setOpen(null); if (finished) { setFinished(false); onChanged?.(); } };
  return (
    <div data-testid="skills-card">
      <SectionCard title="Your skills"
        action={learnLink ? (
          <Link to="/learnpal" className="fp-text-link" data-testid="skills-open-learn" style={{
            color: 'var(--g-ink)', fontSize: 14, fontWeight: 600, display: 'inline-flex', alignItems: 'center', minHeight: 44,
          }}>Open Learn</Link>
        ) : undefined}>
        <p className="fp-hint" style={{ margin: '0 0 12px', fontSize: 14 }}>Six skills, each with three marks that only fill, in any order.</p>
        <div className="fp-skills-trail">
          <svg className="fp-skills-trail__path" viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d={trailPath()} fill="none" stroke="var(--kt-line)" strokeWidth={4} strokeLinecap="round"
              strokeDasharray="2 8" vectorEffect="non-scaling-stroke" />
          </svg>
          <ol className="fp-skills-trail__list">
            {skills.map((s, i) => {
              const any = s.marks.understood || s.marks.used || s.marks.remembered;
              const held = Boolean(thisWeekSkill) && s.id === thisWeekSkill;
              // The server names the lesson only when it applies now (null: no link, so nothing opens to "doesn't
              // apply"); a server older than 2026-11-20 sends no field, and the written-out map stands in.
              const short = s.short !== undefined ? s.short : SHORT_FOR_SKILL[s.id];
              const cta = s.marks.understood ? 'Read why, 1 min' : 'Start, 1 min';
              return (
                <li key={s.id} data-testid="skill-waypoint" data-skill={s.id} data-this-week={held ? 'true' : undefined}
                  className="fp-skills-trail__stop" style={{ '--wave': `${WAVE[i % WAVE.length]}px` } as React.CSSProperties}>
                  <span aria-hidden="true" className={`fp-skills-trail__dot${any ? ' is-on' : ''}`} data-on={any ? 'true' : 'false'} />
                  <div className={`fp-skill-card${held ? ' is-this-week' : ''}`}>
                    {held && <span className="fp-skill-card__week" data-testid="skill-this-week">This week</span>}
                    <h3 className="fp-skill-card__title">{s.title}</h3>
                    <MarkList marks={s.marks} />
                    {short && (
                      <button type="button" className="fp-skill-card__open fp-text-link" data-testid="skill-open"
                        data-short={short} onClick={() => setOpen(short)}
                        aria-label={`${cta}: ${s.title}`}>
                        {cta}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </SectionCard>
      <ShortLessonPanel shortId={open} onClose={close} onFinished={() => setFinished(true)} />
    </div>
  );
};

export default SkillsCard;
