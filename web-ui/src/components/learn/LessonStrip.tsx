/**
 * "Learn about <area>": up to three lessons for this page in the Learn look, how many are done, and a way into Learn
 * (redesign W1; approved on the canvas for Retirement and Tax 2026-11-26). Static lessons for the page: events and
 * nudges belong to the For you panel, not here.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen } from 'lucide-react';

export interface StripLesson { id: string; title: string; minutes: number; next?: boolean }

export interface LessonStripProps {
  title: string;
  lessons: StripLesson[];
  doneCount: number;
  total: number;
  onOpen?: (lessonId: string) => void;
}

export const LessonStrip: React.FC<LessonStripProps> = ({ title, lessons, doneCount, total, onOpen }) => {
  return (
    <section className="fp-lesson-strip" data-testid="lesson-strip" aria-label={title}>
      <div className="fp-lesson-strip__head">
        <h2 className="fp-lesson-strip__title"><BookOpen size={16} strokeWidth={2} aria-hidden="true" />{title}</h2>
        <span className="fp-lesson-strip__count">
          {doneCount} of {total} done{' · '}<Link to="/learnpal">All in Learn</Link>
        </span>
      </div>
      <div className="fp-lesson-strip__tiles">
        {lessons.slice(0, 3).map((l) => (
          <button key={l.id} type="button" className="fp-lesson-tile" data-kind="lesson" onClick={() => onOpen?.(l.id)}>
            <span className="fp-lesson-tile__label">
              {l.next ? `Next · ${l.minutes} min` : `${l.minutes} min`}
            </span>
            <span className="fp-lesson-tile__title">{l.title}</span>
          </button>
        ))}
      </div>
    </section>
  );
};

export default LessonStrip;
