import React, { useMemo } from 'react';
import { Brain, ListOrdered, Search, Shuffle, X } from 'lucide-react';
import type { BankProgress, OrderMode, Question, QuestionBank, QuestionType, ScopeFilter } from '../types';
import { type MemoryOverviewStats, formatTimeUntil } from '../utils/memoryEngine';

interface NavigatorSheetProps {
  open: boolean;
  bank: QuestionBank;
  progress: BankProgress;
  memoryOverview: MemoryOverviewStats;
  dailyNewLimit: number;
  clockNow: number;
  scope: ScopeFilter;
  chapterFilter: string;
  typeFilter: 'all' | QuestionType;
  orderMode: OrderMode;
  searchQuery: string;
  filteredQuestions: Question[];
  currentIndex: number;
  onClose: () => void;
  onChangeScope: (s: ScopeFilter) => void;
  onChangeChapter: (ch: string) => void;
  onChangeType: (t: 'all' | QuestionType) => void;
  onChangeOrder: (o: OrderMode) => void;
  onChangeSearch: (q: string) => void;
  onJumpToIndex: (idx: number) => void;
}

const TYPE_LABELS: Record<'all' | QuestionType, string> = {
  all: '全部题型',
  single: '单选',
  multi: '多选',
  judge: '判断',
  disc: '辨析',
};

export const NavigatorSheet: React.FC<NavigatorSheetProps> = ({
  open,
  bank,
  progress,
  memoryOverview,
  dailyNewLimit,
  clockNow,
  scope,
  chapterFilter,
  typeFilter,
  orderMode,
  searchQuery,
  filteredQuestions,
  currentIndex,
  onClose,
  onChangeScope,
  onChangeChapter,
  onChangeType,
  onChangeOrder,
  onChangeSearch,
  onJumpToIndex,
}) => {
  const availableTypes = useMemo(() => {
    const present = new Set<QuestionType>();
    for (const q of bank.questions) present.add(q.type);
    const list: Array<'all' | QuestionType> = ['all'];
    (['single', 'multi', 'judge', 'disc'] as QuestionType[]).forEach((t) => {
      if (present.has(t)) list.push(t);
    });
    return list;
  }, [bank.questions]);

  const chapterStats = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const q of bank.questions) {
      const cur = map.get(q.chapter) || { total: 0, done: 0 };
      cur.total += 1;
      if (progress.answers[q.id] || progress.masteredIds.includes(q.id)) {
        cur.done += 1;
      }
      map.set(q.chapter, cur);
    }
    return map;
  }, [bank.questions, progress.answers, progress.masteredIds]);

  const totalDone = useMemo(() => {
    const mastered = new Set(progress.masteredIds);
    return bank.questions.filter((q) => Boolean(progress.answers[q.id]) || mastered.has(q.id)).length;
  }, [bank.questions, progress.answers, progress.masteredIds]);

  const starredSet = useMemo(() => new Set(progress.starredIds), [progress.starredIds]);
  const wrongSet = useMemo(() => new Set(progress.wrongIds), [progress.wrongIds]);

  // Questions matching current chapter + scope (ignoring smart cap) so type counts reflect selected chapter
  const typeCountBase = useMemo(() => {
    return bank.questions.filter((q) => {
      if (chapterFilter !== '全部章节' && q.chapter !== chapterFilter) return false;
      if (scope === 'wrong' && !wrongSet.has(q.id)) return false;
      if (scope === 'starred' && !starredSet.has(q.id)) return false;
      return true;
    });
  }, [bank.questions, chapterFilter, scope, starredSet, wrongSet]);

  const chapterTypeMatchedTotal = useMemo(() => {
    if (typeFilter === 'all') return typeCountBase.length;
    return typeCountBase.filter((q) => q.type === typeFilter).length;
  }, [typeCountBase, typeFilter]);

  if (!open) return null;

  const total = Math.max(1, memoryOverview.total);
  const masteredPct = (memoryOverview.mastered / total) * 100;
  const learningPct = (memoryOverview.learning / total) * 100;
  const duePct = (memoryOverview.due / total) * 100;

  return (
    <div className="overlay-mask" onClick={onClose}>
      <div className="glass-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="章节筛选与题号矩阵">
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">{bank.name}</h2>
            <div className="sheet-sub tabular">
              已练 {totalDone} / {bank.questions.length} 题 · 待复习 {memoryOverview.due} · 错题 {progress.wrongIds.length} · 收藏 {progress.starredIds.length}
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="sheet-body">
          {/* Search */}
          <div className="search-input-wrap">
            <Search size={14} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
            <input
              type="text"
              className="search-input"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="搜关键词（题干 / 选项）快速查题..."
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onChangeSearch('')}
                style={{ border: 'none', background: 'transparent', color: 'var(--ink-muted)', cursor: 'pointer', fontSize: 12 }}
              >
                清除
              </button>
            )}
          </div>

          {/* Memory Curve Overview */}
          <div className="memory-overview-card">
            <div className="memory-overview-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <Brain size={13} />
                <span>遗忘曲线记忆进度</span>
              </span>
              <span className="tabular" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                {memoryOverview.due > 0
                  ? `${memoryOverview.due} 题待复习`
                  : memoryOverview.nextDueAt
                    ? `下次到期 ${formatTimeUntil(memoryOverview.nextDueAt, clockNow)}`
                    : `未学 ${memoryOverview.unseen} 题`}
              </span>
            </div>
            <div className="memory-bar-track" aria-hidden="true">
              {masteredPct > 0 && <div className="memory-bar-seg mastered" style={{ width: `${masteredPct}%` }} />}
              {learningPct > 0 && <div className="memory-bar-seg learning" style={{ width: `${learningPct}%` }} />}
              {duePct > 0 && <div className="memory-bar-seg due" style={{ width: `${duePct}%` }} />}
            </div>
            <div className="memory-legend-row tabular">
              <span><i className="mem-dot mastered" />已牢记 {memoryOverview.mastered}</span>
              <span><i className="mem-dot learning" />巩固中 {memoryOverview.learning}</span>
              <span><i className="mem-dot due" />待复习 {memoryOverview.due}</span>
              <span><i className="mem-dot unseen" />未学习 {memoryOverview.unseen}</span>
            </div>
          </div>

          {/* Scope & Order */}
          <div>
            <div className="sheet-section-label">
              <span>练习范围与顺序</span>
              <button
                type="button"
                className={`chip ${orderMode === 'random' ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: 11.5 }}
                onClick={() => onChangeOrder(orderMode === 'random' ? 'sequential' : 'random')}
              >
                {orderMode === 'random' ? <Shuffle size={12} /> : <ListOrdered size={12} />}
                <span>{orderMode === 'random' ? '已开启乱序' : '顺序出题'}</span>
              </button>
            </div>
            <div className="chip-row">
              <button
                type="button"
                className={`chip ${scope === 'smart' ? 'active' : ''}`}
                onClick={() => onChangeScope('smart')}
              >
                <Brain size={12} />
                <span>
                  智能记忆 ({memoryOverview.due > 0 ? `待复习 ${memoryOverview.due}` : `新题 ${memoryOverview.unseen}`})
                </span>
              </button>
              <button
                type="button"
                className={`chip ${scope === 'all' ? 'active' : ''}`}
                onClick={() => onChangeScope('all')}
              >
                <span>全部题目 ({bank.questions.length})</span>
              </button>
              <button
                type="button"
                className={`chip ${scope === 'wrong' ? 'active' : ''}`}
                onClick={() => onChangeScope('wrong')}
              >
                <span>错题本 ({progress.wrongIds.length})</span>
              </button>
              <button
                type="button"
                className={`chip ${scope === 'starred' ? 'active' : ''}`}
                onClick={() => onChangeScope('starred')}
              >
                <span>收藏夹 ({progress.starredIds.length})</span>
              </button>
            </div>
          </div>

          {/* Question Type Filter */}
          <div>
            <div className="sheet-section-label">
              <span>
                题型筛选{chapterFilter !== '全部章节' ? ` · ${chapterFilter}` : ''}
              </span>
            </div>
            <div className="chip-row">
              {availableTypes.map((t) => {
                const cnt =
                  t === 'all'
                    ? typeCountBase.length
                    : typeCountBase.filter((q) => q.type === t).length;
                return (
                  <button
                    key={t}
                    type="button"
                    className={`chip ${typeFilter === t ? 'active' : ''}`}
                    style={cnt === 0 && typeFilter !== t ? { opacity: 0.45 } : undefined}
                    onClick={() => onChangeType(t)}
                  >
                    <span>{TYPE_LABELS[t]} ({cnt})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chapters */}
          <div>
            <div className="sheet-section-label">
              <span>章节目录（点击直接进入）</span>
              {chapterFilter !== '全部章节' && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeChapter('全部章节');
                    onClose();
                  }}
                  style={{ border: 'none', background: 'transparent', color: 'var(--ink)', fontSize: 11.5, cursor: 'pointer', fontWeight: 600 }}
                >
                  查看全书
                </button>
              )}
            </div>
            <div className="chapter-grid">
              <button
                type="button"
                className={`chapter-cell chapter-cell-full ${chapterFilter === '全部章节' ? 'active' : ''}`}
                onClick={() => {
                  onChangeChapter('全部章节');
                  onClose();
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="chapter-cell-name">全部章节</div>
                  <div className="chapter-cell-sub">按全库串联刷题</div>
                </div>
                <span className="chapter-cell-count tabular">
                  {totalDone}/{bank.questions.length}
                </span>
              </button>

              {bank.chapters.map((ch) => {
                const st = chapterStats.get(ch.name) || { total: 0, done: 0 };
                return (
                  <button
                    key={ch.name}
                    type="button"
                    className={`chapter-cell ${chapterFilter === ch.name ? 'active' : ''}`}
                    onClick={() => {
                      onChangeChapter(ch.name);
                      onClose();
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="chapter-cell-name">{ch.name}</div>
                      {ch.subtitle && <div className="chapter-cell-sub">{ch.subtitle}</div>}
                    </div>
                    <span className="chapter-cell-count tabular">
                      {st.done}/{st.total}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Question Number Matrix */}
          <div>
            <div className="sheet-section-label">
              <span>
                {scope === 'smart'
                  ? `本轮智能记忆队列（限 ${dailyNewLimit} 新题/轮）`
                  : '当前筛选题号矩阵'}
              </span>
              <span className="tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {scope === 'smart' && chapterTypeMatchedTotal > filteredQuestions.length && (
                  <button
                    type="button"
                    className="matrix-switch-btn"
                    onClick={() => onChangeScope('all')}
                  >
                    看全部 {chapterTypeMatchedTotal} 题
                  </button>
                )}
                <span>共 {filteredQuestions.length} 题</span>
              </span>
            </div>
            {filteredQuestions.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', padding: '12px 0' }}>
                当前筛选条件下暂无题目。
              </div>
            ) : (
              <div className="matrix-grid">
                {filteredQuestions.map((q, idx) => {
                  const rec = progress.answers[q.id];
                  const isCur = idx === currentIndex;
                  const isWrong = wrongSet.has(q.id) || (rec && !rec.correct && !rec.ungraded);
                  const isCorrect =
                    !isWrong && ((rec && rec.correct) || progress.masteredIds.includes(q.id));
                  let cls = 'matrix-cell tabular';
                  if (isCur) cls += ' current';
                  else if (isWrong) cls += ' wrong';
                  else if (isCorrect) cls += ' correct';

                  return (
                    <button
                      key={`${q.id}-${idx}`}
                      type="button"
                      className={cls}
                      onClick={() => {
                        onJumpToIndex(idx);
                        onClose();
                      }}
                      title={`${q.chapter} ${q.typeLabel} #${q.origSeq}`}
                    >
                      {idx + 1}
                      {starredSet.has(q.id) && <span className="matrix-star-dot" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
