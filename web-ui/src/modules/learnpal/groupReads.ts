import type { LessonRow, SkillProgress } from '../../types/learnpal';

/** Learn home's longer reads, grouped by the skill each teaches (Wave 1, 2026-11-20). The mapping is the SERVER's
 *  (`skills-progress` rows carry `lessons`), so the client copies no table. Every lesson is listed (every one opens,
 *  2026-12-31); one no skill names goes to `other`. */
export interface ReadGroup { id: string; title: string; rows: LessonRow[] }

export function groupReads(lessons: LessonRow[], skills: SkillProgress[] | null): { groups: ReadGroup[]; other: LessonRow[] } {
  const used = new Set<string>();
  const groups: ReadGroup[] = [];
  for (const skill of skills ?? []) {
    const rows = (skill.lessons ?? []).map((slug) => lessons.find((l) => l.slug === slug)).filter((l): l is LessonRow => Boolean(l));
    rows.forEach((r) => used.add(r.slug));
    if (rows.length > 0) groups.push({ id: skill.id, title: skill.title, rows });
  }
  return { groups, other: lessons.filter((l) => !used.has(l.slug)) };
}
