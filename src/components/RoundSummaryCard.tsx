import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  History,
  RotateCcw,
  Sparkles,
  Star,
  Target,
  X,
} from 'lucide-react';
import type { Question, RoundSession, StudyMode } from '../types';
import { formatAnswerWithOptions } from '../utils/options';
import { GlassSurface } from './GlassSurface';

interface RoundSummaryCardProps {
  roundTitle: string;
  studyMode: StudyMode;
  questions: Question[];
  session: RoundSession;
  archivedRoundNumber?: number | null;
  starredIds: string[];
  notes: Record<string, string>;
  nextChapterName: string | null;
  shuffleOptions: boolean;
  refractionEnabled: boolean;
  onRetryRoundWrong: (wrongIds: string[]) => void;
  onRestartRound: () => void;
  onNextChapter: () => void;
  onContinueBack: () => void;
  onOpenLogs: () => void;
  onJumpToQuestion: (questionId: string) => void;
  onToggleStar: (questionId: string) => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs}秒`;
  return `${mins}分${secs > 0 ? `${secs}秒` : ''}`;
}

export const RoundSummaryCard: React.FC<RoundSummaryCardProps> = ({
  roundTitle,
  studyMode,
  questions,
  session,
  archivedRoundNumber,
  starredIds,
  notes,
  nextChapterName,
  shuffleOptions,
  refractionEnabled,
  onRetryRoundWrong,
  onRestartRound,
  onNextChapter,
  onContinueBack,
  onOpenLogs,
  onJumpToQuestion,
  onToggleStar,
}) => {
  const isFlashcard = studyMode === 'flashcard';
  const starredSet = useMemo(() => new Set(starredIds), [starredIds]);

  const stats = useMemo(() => {
    const seen = new Set<string>();
    const uniqueQuestions: Question[] = [];
    for (const q of questions) {
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      uniqueQuestions.push(q);
    }

    const doneItems: Array<{
      question: Question;
      isGood: boolean;
      isHard: boolean;
      selected?: string;
      at: number;
    }> = [];
    for (const q of uniqueQuestions) {
      const res = session.results[q.id];
      if (!res) continue;
      const isGood = res.outcome === 'correct' || res.outcome === 'mastered';
      const isHard = res.outcome === 'hard';
      doneItems.push({ question: q, isGood, isHard, selected: res.selected, at: res.at });
    }
    const totalInRound = uniqueQuestions.length;
    const doneCount = doneItems.length;
    const goodCount = doneItems.filter((x) => x.isGood).length;
    const badItems = doneItems.filter((x) => !x.isGood);
    const accuracy = doneCount > 0 ? Math.round((goodCount / doneCount) * 100) : 0;

    // Breakdown by question type (and by chapter if > 1 chapter involved)
    const byType = new Map<string, { label: string; good: number; total: number }>();
    const byChapter = new Map<string, { label: string; good: number; total: number }>();
    for (const item of doneItems) {
      const tk = item.question.typeLabel;
      const curT = byType.get(tk) || { label: tk, good: 0, total: 0 };
      curT.total += 1;
      if (item.isGood) curT.good += 1;
      byType.set(tk, curT);

      const ck = item.question.chapter;
      const curC = byChapter.get(ck) || { label: ck, good: 0, total: 0 };
      curC.total += 1;
      if (item.isGood) curC.good += 1;
      byChapter.set(ck, curC);
    }

    const breakdown =
      byChapter.size > 1
        ? Array.from(byChapter.values())
        : byType.size > 1
          ? Array.from(byType.values())
          : [];

    const latestAt = doneItems.reduce((max, item) => Math.max(max, item.at), session.startedAt);
    const elapsedMs = Math.max(0, (session.finishedAt ?? latestAt) - session.startedAt);

    return {
      totalInRound,
      doneCount,
      goodCount,
      badItems,
      doneItems,
      accuracy,
      breakdown,
      elapsedMs,
    };
  }, [questions, session]);

  const [listTab, setListTab] = useState<'wrong' | 'all'>(() =>
    stats.badItems.length > 0 ? 'wrong' : 'all'
  );

  const visibleItems = listTab === 'wrong' ? stats.badItems : stats.doneItems;
  const ringR = 34;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - stats.accuracy / 100);

  const verdict =
    stats.doneCount === 0
      ? '本轮尚未作答'
      : stats.accuracy === 100
        ? '全对通关，稳稳拿下！'
        : stats.accuracy >= 85
          ? '掌握得很扎实，顺手清掉少量错题'
          : stats.accuracy >= 65
            ? '基础不错，建议重点重刷本轮错题'
            : '这轮错题偏多，先集中消灭薄弱点';

  return (
    <GlassSurface
      as="section"
      variant="card"
      radius={32}
      bezel={28}
      refractionEnabled={refractionEnabled}
      className="summary-card"
    >
      {/* Header Hero */}
      <div className="summary-hero">
        <div className="summary-ring-wrap">
          <svg width="84" height="84" viewBox="0 0 84 84" className="summary-ring-svg">
            <circle
              cx="42"
              cy="42"
              r={ringR}
              fill="none"
              stroke="var(--accent-soft)"
              strokeWidth="6.5"
            />
            <circle
              cx="42"
              cy="42"
              r={ringR}
              fill="none"
              stroke={stats.accuracy >= 80 ? 'var(--ok)' : 'var(--ink)'}
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeDasharray={ringCirc.toFixed(1)}
              strokeDashoffset={ringOffset.toFixed(1)}
              style={{ transition: 'stroke-dashoffset 520ms cubic-bezier(0.22, 1, 0.36, 1)' }}
            />
          </svg>
          <div className="summary-ring-text tabular">
            <span className="summary-ring-pct">{stats.accuracy}%</span>
            <span className="summary-ring-sub">{isFlashcard ? '掌握率' : '正确率'}</span>
          </div>
        </div>

        <div className="summary-hero-info">
          <div className="meta-badges" style={{ marginBottom: 6 }}>
            <span className="badge-solid">{isFlashcard ? '本轮闪卡回顾' : '本轮刷题回顾'}</span>
            <span className="badge-soft">{roundTitle}</span>
          </div>
          <h1 className="summary-verdict">{verdict}</h1>
          <div className="summary-meta-line tabular">
            <span>已完成 {stats.doneCount} / {stats.totalInRound} 题</span>
            <span>·</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Clock size={12} />
              用时 {formatDuration(stats.elapsedMs)}
            </span>
            {archivedRoundNumber && (
              <>
                <span>·</span>
                <button
                  type="button"
                  onClick={onOpenLogs}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    color: 'var(--ink)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <History size={12} />
                  <span>已存第 {archivedRoundNumber} 轮日志</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="summary-stat-grid">
        <div className="summary-stat-pill ok">
          <div className="summary-stat-val tabular">{stats.goodCount}</div>
          <div className="summary-stat-label">{isFlashcard ? '已掌握' : '答对'}</div>
        </div>
        <div className="summary-stat-pill err">
          <div className="summary-stat-val tabular">{stats.badItems.length}</div>
          <div className="summary-stat-label">{isFlashcard ? '待复习' : '答错'}</div>
        </div>
        <div className="summary-stat-pill">
          <div className="summary-stat-val tabular">
            {Math.max(0, stats.totalInRound - stats.doneCount)}
          </div>
          <div className="summary-stat-label">本轮未做</div>
        </div>
      </div>

      {/* Chapter / Type Breakdown */}
      {stats.breakdown.length > 0 && (
        <div className="summary-breakdown">
          <div className="summary-section-head">
            <Target size={13} />
            <span>本轮分布与薄弱项</span>
          </div>
          <div className="summary-bar-list">
            {stats.breakdown.map((row) => {
              const pct = row.total > 0 ? Math.round((row.good / row.total) * 100) : 0;
              return (
                <div key={row.label} className="summary-bar-row">
                  <span className="summary-bar-name">{row.label}</span>
                  <div className="summary-bar-track">
                    <div
                      className="summary-bar-fill"
                      style={{
                        width: `${pct}%`,
                        background: pct >= 80 ? 'var(--ok)' : pct >= 60 ? 'var(--ink)' : 'var(--err)',
                      }}
                    />
                  </div>
                  <span className="summary-bar-num tabular">
                    {row.good}/{row.total} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Question-by-Question Review List */}
      <div className="summary-list-section">
        <div className="summary-list-tabs">
          <div className="chip-row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`chip ${listTab === 'wrong' ? 'active' : ''}`}
              onClick={() => setListTab('wrong')}
            >
              {isFlashcard ? '本轮待复习' : '本轮错题'} ({stats.badItems.length})
            </button>
            <button
              type="button"
              className={`chip ${listTab === 'all' ? 'active' : ''}`}
              onClick={() => setListTab('all')}
            >
              本轮已做 ({stats.doneItems.length})
            </button>
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <div className="summary-empty-list">
            <Sparkles size={16} />
            <span>
              {listTab === 'wrong' ? '本轮没有错题，太稳了！' : '本轮还没有作答记录。'}
            </span>
          </div>
        ) : (
          <div className="summary-review-list">
            {visibleItems.map((item, i) => {
              const q = item.question;
              const isStarred = starredSet.has(q.id);
              const note = notes[q.id];
              return (
                <div key={q.id} className={`summary-item ${item.isGood ? 'ok' : item.isHard ? 'warn' : 'err'}`}>
                  <div className="summary-item-top">
                    <div className="summary-item-badges">
                      <span className={`summary-dot-icon ${item.isGood ? 'ok' : item.isHard ? 'warn' : 'err'}`}>
                        {item.isGood ? <Check size={11} strokeWidth={3} /> : <X size={11} strokeWidth={3} />}
                      </span>
                      <span className="tabular" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        #{String(q.origSeq).padStart(3, '0')} · {q.chapter} · {q.typeLabel}
                      </span>
                      {item.isHard && <span className="badge-relearn">模糊</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className="summary-mini-btn"
                        onClick={() => onToggleStar(q.id)}
                        title={isStarred ? '取消收藏' : '收藏本题'}
                      >
                        <Star size={12} fill={isStarred ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        className="summary-mini-btn"
                        onClick={() => onJumpToQuestion(q.id)}
                      >
                        回看
                      </button>
                    </div>
                  </div>

                  <div className="summary-item-stem">
                    <span className="tabular" style={{ color: 'var(--ink-muted)', marginRight: 5 }}>
                      {i + 1}.
                    </span>
                    {q.stem}
                  </div>

                  <div className="summary-item-answers">
                    {!isFlashcard && item.selected && !item.isGood && (
                      <div className="summary-ans-line err">
                        <span className="summary-ans-tag">你的选择</span>
                        <span>{formatAnswerWithOptions(q, item.selected, shuffleOptions)}</span>
                      </div>
                    )}
                    <div className="summary-ans-line ok">
                      <span className="summary-ans-tag">
                        {q.missingAnswer ? '参考答案' : '正确答案'}
                      </span>
                      <span>{formatAnswerWithOptions(q, q.answer, shuffleOptions)}</span>
                    </div>
                  </div>

                  {q.aiRef && (
                    <div className="summary-item-ref">
                      <strong>{q.type === 'disc' ? '辨析解析：' : '解析：'}</strong>
                      {q.aiRef}
                    </div>
                  )}

                  {note && (
                    <div className="summary-item-ref">
                      <strong>笔记：</strong>
                      {note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Primary Next Actions */}
      <div className="summary-actions">
        {stats.badItems.length > 0 && (
          <button
            type="button"
            className="dock-btn primary"
            style={{ height: 42, padding: '0 20px' }}
            onClick={() => onRetryRoundWrong(stats.badItems.map((x) => x.question.id))}
          >
            <RotateCcw size={14} />
            <span>只刷本轮错题 ({stats.badItems.length})</span>
          </button>
        )}

        {nextChapterName && (
          <button
            type="button"
            className={stats.badItems.length === 0 ? 'dock-btn primary' : 'chip'}
            style={{ height: 42, padding: '0 18px', fontSize: 13 }}
            onClick={onNextChapter}
          >
            <span>进入{nextChapterName}</span>
            <ArrowRight size={14} />
          </button>
        )}

        <button
          type="button"
          className="chip"
          style={{ height: 42, padding: '0 16px', fontSize: 13 }}
          onClick={onRestartRound}
        >
          <RotateCcw size={13} />
          <span>再来一轮</span>
        </button>

        <button
          type="button"
          className="chip"
          style={{ height: 42, padding: '0 16px', fontSize: 13 }}
          onClick={onContinueBack}
        >
          <span>返回题目</span>
        </button>
      </div>
    </GlassSurface>
  );
};
