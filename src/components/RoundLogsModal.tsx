import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Layers,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { Question, QuestionBank, RoundLogEntry } from '../types';

interface RoundLogsModalProps {
  open: boolean;
  bank: QuestionBank;
  logs: RoundLogEntry[];
  onClose: () => void;
  onRetryWrongFromLog: (wrongIds: string[], studyMode: 'practice' | 'flashcard') => void;
  onDeleteLog: (logId: string) => void;
  onClearLogs: () => void;
}

function formatDateTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs}秒`;
  return `${mins}分${secs > 0 ? `${secs}秒` : ''}`;
}

function formatAnswerBrief(q: Question, rawKey?: string): string {
  if (!rawKey) return '未选';
  if (q.type === 'judge' || q.type === 'disc') {
    return rawKey === '√' ? '√ 正确' : rawKey === '×' ? '× 错误' : rawKey;
  }
  const keys = rawKey.split('');
  const matched = q.options.filter((o) => keys.includes(o.key)).map((o) => `${o.key}. ${o.text}`);
  return matched.length > 0 ? matched.join(' / ') : rawKey;
}

export const RoundLogsModal: React.FC<RoundLogsModalProps> = ({
  open,
  bank,
  logs,
  onClose,
  onRetryWrongFromLog,
  onDeleteLog,
  onClearLogs,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'practice' | 'flashcard'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const questionMap = useMemo(
    () => new Map(bank.questions.map((q) => [q.id, q])),
    [bank.questions]
  );

  const visibleLogs = useMemo(() => {
    if (filterMode === 'all') return logs;
    return logs.filter((l) => l.studyMode === filterMode);
  }, [logs, filterMode]);

  const overview = useMemo(() => {
    const totalRounds = logs.length;
    const totalAnswered = logs.reduce((sum, l) => sum + l.doneCount, 0);
    const totalGood = logs.reduce((sum, l) => sum + l.goodCount, 0);
    const avgAcc = totalAnswered > 0 ? Math.round((totalGood / totalAnswered) * 100) : 0;
    // Chronological last 12 rounds for trend bars
    const trend = [...logs].slice(0, 12).reverse();
    return { totalRounds, totalAnswered, avgAcc, trend };
  }, [logs]);

  if (!open) return null;

  return (
    <div
      className="overlay-mask"
      onClick={() => {
        setConfirmClear(false);
        onClose();
      }}
    >
      <div
        className="glass-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="刷题历史日志"
      >
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <History size={16} />
              <span>刷题日志</span>
            </h2>
            <div className="sheet-sub tabular">
              {bank.name} · 自动保存在本地，随 JSON 备份导出
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setConfirmClear(false);
              onClose();
            }}
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        <div className="sheet-body">
          {logs.length === 0 ? (
            <div className="summary-empty-list" style={{ flexDirection: 'column', padding: '32px 18px', gap: 8 }}>
              <History size={22} style={{ color: 'var(--ink-muted)' }} />
              <div style={{ fontWeight: 600, color: 'var(--ink)' }}>还没有历史轮次日志</div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>
                完成任意一轮刷题或闪卡（或中途点击底部「回顾」）后，系统会自动归档在这里。
              </div>
            </div>
          ) : (
            <>
              {/* Cumulative Stats */}
              <div className="summary-stat-grid">
                <div className="summary-stat-pill">
                  <div className="summary-stat-val tabular">{overview.totalRounds}</div>
                  <div className="summary-stat-label">累计轮次</div>
                </div>
                <div className="summary-stat-pill">
                  <div className="summary-stat-val tabular">{overview.totalAnswered}</div>
                  <div className="summary-stat-label">累计刷题</div>
                </div>
                <div className="summary-stat-pill ok">
                  <div className="summary-stat-val tabular">{overview.avgAcc}%</div>
                  <div className="summary-stat-label">综合正确率</div>
                </div>
              </div>

              {/* Mini Round-by-Round Accuracy Trend */}
              {overview.trend.length >= 2 && (
                <div className="log-trend-box">
                  <div className="sheet-section-label" style={{ marginBottom: 8 }}>
                    <span>近期轮次正确率趋势</span>
                    <span className="tabular">近 {overview.trend.length} 轮</span>
                  </div>
                  <div className="log-trend-bars">
                    {overview.trend.map((entry) => (
                      <div
                        key={entry.id}
                        className="log-trend-col"
                        title={`第 ${entry.roundNumber} 轮 · ${entry.title} · ${entry.accuracy}%`}
                      >
                        <div className="log-trend-val tabular">{entry.accuracy}%</div>
                        <div className="log-trend-track">
                          <div
                            className="log-trend-fill"
                            style={{
                              height: `${Math.max(8, entry.accuracy)}%`,
                              background:
                                entry.accuracy >= 80
                                  ? 'var(--ok)'
                                  : entry.accuracy >= 60
                                    ? 'var(--ink)'
                                    : 'var(--err)',
                            }}
                          />
                        </div>
                        <div className="log-trend-label tabular">#{entry.roundNumber}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Filter & Clear Row */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div className="chip-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`chip ${filterMode === 'all' ? 'active' : ''}`}
                    onClick={() => setFilterMode('all')}
                  >
                    全部 ({logs.length})
                  </button>
                  <button
                    type="button"
                    className={`chip ${filterMode === 'practice' ? 'active' : ''}`}
                    onClick={() => setFilterMode('practice')}
                  >
                    刷题 ({logs.filter((l) => l.studyMode === 'practice').length})
                  </button>
                  <button
                    type="button"
                    className={`chip ${filterMode === 'flashcard' ? 'active' : ''}`}
                    onClick={() => setFilterMode('flashcard')}
                  >
                    闪卡 ({logs.filter((l) => l.studyMode === 'flashcard').length})
                  </button>
                </div>

                {confirmClear ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="chip"
                      style={{ color: 'var(--err)', borderColor: 'var(--err-border)', background: 'var(--err-bg)' }}
                      onClick={() => {
                        onClearLogs();
                        setConfirmClear(false);
                      }}
                    >
                      确认清空
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => setConfirmClear(false)}
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--ink-muted)',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    清空日志
                  </button>
                )}
              </div>

              {/* Log Entries */}
              <div className="log-list">
                {visibleLogs.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  const isFc = entry.studyMode === 'flashcard';
                  const validWrongIds = entry.wrongItems
                    .map((w) => w.questionId)
                    .filter((id) => questionMap.has(id));

                  return (
                    <div key={entry.id} className="log-card">
                      <div
                        className="log-card-head"
                        onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpandedId(isExpanded ? null : entry.id);
                          }
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="log-card-title-row">
                            <span className="badge-solid tabular" style={{ padding: '2px 8px', fontSize: 11 }}>
                              第 {entry.roundNumber} 轮
                            </span>
                            <span className="badge-soft" style={{ padding: '2px 8px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              {isFc ? <Layers size={11} /> : <BookOpen size={11} />}
                              {isFc ? '闪卡' : '刷题'}
                            </span>
                            <span className="log-card-name">{entry.title}</span>
                          </div>
                          <div className="log-card-meta tabular">
                            <span>{formatDateTime(entry.finishedAt)}</span>
                            <span>·</span>
                            <span>
                              {entry.doneCount}/{entry.totalInRound} 题（对 {entry.goodCount} / 错 {entry.wrongCount}）
                            </span>
                            <span>·</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <Clock size={11} />
                              {formatDuration(entry.elapsedMs)}
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span
                            className={`log-acc-pill tabular ${
                              entry.accuracy >= 80 ? 'ok' : entry.accuracy < 60 ? 'err' : ''
                            }`}
                          >
                            {entry.accuracy}%
                          </span>
                          {isExpanded ? (
                            <ChevronUp size={15} style={{ color: 'var(--ink-muted)' }} />
                          ) : (
                            <ChevronDown size={15} style={{ color: 'var(--ink-muted)' }} />
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="log-card-body">
                          {entry.wrongItems.length === 0 ? (
                            <div style={{ fontSize: 12.5, color: 'var(--ok)', padding: '6px 0' }}>
                              这一轮全对通关，没有错题记录。
                            </div>
                          ) : (
                            <div className="log-wrong-list">
                              {entry.wrongItems.map((wi, idx) => {
                                const q = questionMap.get(wi.questionId);
                                if (!q) return null;
                                return (
                                  <div key={`${entry.id}-${wi.questionId}`} className="log-wrong-item">
                                    <div className="log-wrong-stem">
                                      <span className="tabular" style={{ color: 'var(--ink-muted)', marginRight: 5 }}>
                                        {idx + 1}.
                                      </span>
                                      {wi.outcome === 'hard' && (
                                        <span
                                          className="badge-soft"
                                          style={{
                                            marginRight: 6,
                                            padding: '1px 7px',
                                            fontSize: 10.5,
                                            background: 'var(--warn-bg)',
                                            color: 'var(--warn)',
                                          }}
                                        >
                                          模糊
                                        </span>
                                      )}
                                      {q.stem}
                                    </div>
                                    <div className="summary-item-answers" style={{ marginTop: 6 }}>
                                      {!isFc && wi.selected && wi.outcome !== 'hard' && (
                                        <div className="summary-ans-line err">
                                          <span className="summary-ans-tag">当时选</span>
                                          <span>{formatAnswerBrief(q, wi.selected)}</span>
                                        </div>
                                      )}
                                      <div className="summary-ans-line ok">
                                        <span className="summary-ans-tag">正确答案</span>
                                        <span>{formatAnswerBrief(q, q.answer)}</span>
                                      </div>
                                    </div>
                                    {q.aiRef && (
                                      <div className="summary-item-ref" style={{ marginTop: 6 }}>
                                        <strong>解析：</strong>
                                        {q.aiRef}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div className="log-card-footer">
                            {validWrongIds.length > 0 ? (
                              <button
                                type="button"
                                className="chip active"
                                onClick={() => {
                                  onRetryWrongFromLog(validWrongIds, entry.studyMode);
                                  onClose();
                                }}
                              >
                                <RotateCcw size={12} />
                                <span>重刷该轮错题 ({validWrongIds.length})</span>
                              </button>
                            ) : (
                              <span />
                            )}

                            <button
                              type="button"
                              className="summary-mini-btn"
                              style={{ color: 'var(--err)' }}
                              onClick={() => onDeleteLog(entry.id)}
                            >
                              <Trash2 size={12} />
                              <span>删除此条</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
