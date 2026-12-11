/**
 * Learn home C (redesign W3; Harun picked C on the canvas 2026-11-26 after "it still feels overwhelming").
 *
 * One Today row (this week's lesson, and the recall question when it is due), then topic tiles, each opening its own
 * page. Every lesson is one link away (Search all lessons). Core edition: the one topic is Money basics; finished
 * lessons and what opens next live on that topic's page.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { PageHero } from '../../../components/PageHero';
import { PageToolbar } from '../../../components/PageToolbar';
import { learnpalService } from '../service';
import { useSkillsProgress } from '../SkillsCard';
import { ThisWeekCard, useThisWeek } from '../ThisWeekCard';
import { RecallCard, useRecall } from '../RecallCard';
import { learnTopics, type LearnTopic } from '../learnTopics';
import type { LearnStats } from '../../../types/learnpal';

const Tile: React.FC<{ topic: LearnTopic }> = ({ topic }) => {
  const pct = topic.done !== null && topic.total ? Math.round((topic.done / topic.total) * 100) : 0;
  const body = (
    <div className={`fp-topic${topic.locked ? ' is-locked' : ''}`} data-testid={`topic-${topic.id}`}>
      <b className="fp-topic__title">{topic.locked && <Lock size={14} aria-hidden="true" />}{topic.title}</b>
      <span className="fp-topic__line">{topic.line}</span>
      {/* A count, never "N of M" (design decision 5, pinned by e2e/coins.spec.ts): the six skills are finPal's choice,
          not a target the person set. Hosted finPal still prints "N of M understood" (2026-12-11). */}
      {topic.done !== null && topic.done > 0 && (
        <span className="fp-topic__count">{`${topic.done} understood so far`}</span>
      )}
      {!topic.locked && (
        <span className="fp-topic__bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
      )}
    </div>
  );
  return topic.href ? <Link to={topic.href} className="fp-topic-link">{body}</Link> : body;
};

export const Home: React.FC = () => {
  const [stats, setStats] = useState<LearnStats | null | undefined>(undefined);
  const learnSkills = useSkillsProgress();
  const thisWeek = useThisWeek();
  const recall = useRecall();

  useEffect(() => {
    learnpalService.getStats().then(setStats).catch(() => setStats(null));
  }, []);

  // `null` means the module is not installed, which is not an error state.
  if (stats === null) {
    return (
      <div className="fp-page"><div className="page-container">
        <PageHero area="learn" ridge="learn" size="compact" title="Learn"
          answer={<p className="fp-hero-line">Learn is not turned on here.</p>} />
      </div></div>
    );
  }

  const topics = learnTopics({ skills: learnSkills.skills });

  return (
    <div className="fp-page">
      <div className="page-container">
        <PageHero area="learn" data-testid="learn-hero" ridge="learn" size="compact" title="Learn"
          answer={<p className="fp-hero-line" style={{ marginTop: 0 }}>One minute at a time, from your own numbers.</p>} />

        <PageToolbar guide="learnpal" />

        <section className="fp-learn-today" aria-labelledby="learn-today-title" data-testid="learn-today">
          <h2 id="learn-today-title" className="fp-learn-section-title">Today</h2>
          <div className="fp-learn-today__row">
            <div className="fp-learn-today__main"><ThisWeekCard week={thisWeek} /></div>
            <div className="fp-learn-today__side">
              {recall.state === 'show' && <RecallCard recall={recall} />}
            </div>
          </div>
        </section>

        <section className="fp-learn-topics" aria-labelledby="learn-topics-title" data-testid="learn-topics">
          <div className="fp-learn-topics__head">
            <h2 id="learn-topics-title" className="fp-learn-section-title">Topics</h2>
            <Link to="/learnpal/lessons" className="fp-text-btn">Search all lessons</Link>
          </div>
          <div className="fp-learn-topics__grid">
            {topics.map((topic) => <Tile key={topic.id} topic={topic} />)}
          </div>
        </section>
      </div>
    </div>
  );
};

export default Home;
