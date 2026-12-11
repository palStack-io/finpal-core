/**
 * The one way finPal points at a lesson (redesign W1, Harun 2026-11-26: "I want all learn lessons to have a similar
 * theme so it's easier to tell them apart"). Book icon, the Learn teal in every area, its minutes. Never a filled
 * button: reading is optional. Event cards' "Why this matters", Why lines and module pages all use this.
 */
import React from 'react';
import { BookOpen } from 'lucide-react';

export interface LessonLinkProps {
  lessonId: string;
  minutes: number;
  children: React.ReactNode;
  onOpen?: (lessonId: string) => void;
}

export const LessonLink: React.FC<LessonLinkProps> = ({ lessonId, minutes, children, onOpen }) => {
  return (
    <button type="button" className="fp-lesson-link" data-kind="lesson" onClick={() => onOpen?.(lessonId)}>
      <BookOpen size={15} strokeWidth={2} aria-hidden="true" />
      <span>{children} ({minutes} min)</span>
    </button>
  );
};

export default LessonLink;
