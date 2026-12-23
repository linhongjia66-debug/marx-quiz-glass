import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, ChevronUp, HelpCircle, PenLine, RotateCcw, X } from 'lucide-react';
import type { AnswerRecord, MemoryState, Question, ScopeFilter } from '../types';
import { getDisplayOptions } from '../utils/options';
import { GlassSurface } from './GlassSurface';
import { MemoryBadge } from './MemoryBadge';

interface QuestionCardProps {
  question: Question;
  index: number;
  total: number;
  scope: ScopeFilter;
  isRemovedFromWrong?: boolean;
  isRelearn?: boolean;
  memoryState?: MemoryState;
  clockNow: number;
  memorizeMode: boolean;
  shuffleOptions: boolean;
  refractionEnabled: boolean;
  record?: AnswerRecord;
  noteText: string;
  noteOpen: boolean;
  onSelectAnswer: (selected: string, correct: boolean, ungraded?: boolean) => void;
  onResetAnswer: () => void;
  onMarkHard?: () => void;
  onUpdateNote: (val: string) => void;
  onToggleNote: () => void;
}

export const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  index,
  total,
  scope,
  isRemovedFromWrong = false,
  isRelearn = false,
  memoryState,
  clockNow,
  memorizeMode,
  shuffleOptions,
  refractionEnabled,
  record,
  noteText,
  noteOpen,
  onSelectAnswer,
  onResetAnswer,
  onMarkHard,
  onUpdateNote,
  onToggleNote,
}) => {
  const [multiDraft, setMultiDraft] = useState<{ qid: string; keys: string[] }>({
    qid: question.id,
    keys: [],
  });
  const multiPending = multiDraft.qid === question.id ? multiDraft.keys : [];

  const displayOptions = useMemo(
    () => getDisplayOptions(question, shuffleOptions),
    [question, shuffleOptions]
  );

  const isMulti = question.type === 'multi';
  const revealed = memorizeMode || Boolean(record);
  const hasStandardAnswer = Boolean(question.answer);
  const isUngraded = Boolean(record?.ungraded) || (!hasStandardAnswer && revealed);
  const correctKeys = useMemo(() => new Set(question.answer.split('')), [question.answer]);
  const selectedKeys = useMemo(
    () => new Set((record?.selected || '').split('')),
    [record?.selected]
  );

  const handleOptionClick = (optKey: string) => {
    if (revealed) return;
    if (isMulti) {
      setMultiDraft((prev) => {
        const cur = prev.qid === question.id ? prev.keys : [];
        const next = cur.includes(optKey)
          ? cur.filter((k) => k !== optKey)
          : [...cur, optKey].sort();
        return { qid: question.id, keys: next };
      });
      return;
    }
    if (!hasStandardAnswer) {
      onSelectAnswer(optKey, false, true);
      return;
    }
    onSelectAnswer(optKey, optKey === question.answer, false);
  };

  const handleMultiSubmit = () => {
    if (revealed || multiPending.length === 0) return;
    const joined = [...multiPending].sort().join('');
    if (!hasStandardAnswer) {
      onSelectAnswer(joined, false, true);
    } else {
      onSelectAnswer(joined, joined === question.answer, false);
    }
    setMultiDraft({ qid: question.id, keys: [] });
  };

  const progressPct = total > 0 ? Math.round(((index + 1) / total) * 100) : 0;
  const hasExtraContent =
    (revealed && (question.aiRef || (question.note && !question.missingAnswer) || isUngraded)) ||
    noteOpen ||
    Boolean(noteText);

  return (
    <GlassSurface
      as="section"
      variant="card"
      radius={32}
      bezel={30}
      refractionEnabled={refractionEnabled}
      className="question-card"
    >
      <div className="card-meta-row">
        <div className="meta-badges">
          <span className="badge-solid">{question.chapter}</span>
          <span className="badge-soft">{question.typeLabel}</span>
          <MemoryBadge state={memoryState} now={clockNow} relearn={isRelearn} />
          {scope === 'wrong' &&
            (isRemovedFromWrong ? (
              <span className="badge-scope-ok">已移出错题本</span>
            ) : (
              <span className="badge-scope">错题专练</span>
            ))}
          {scope === 'starred' && <span className="badge-soft">收藏夹</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {record && record.correct && !record.ungraded && !memorizeMode && onMarkHard && (
            <button
              type="button"
              onClick={onMarkHard}
              title="蒙对或有点模糊？标记缩短复习间隔"
              className="meta-inline-btn"
            >
              <HelpCircle size={12} />
              <span>模糊</span>
            </button>
          )}
          {record && !memorizeMode && (
            <button
              type="button"
              onClick={onResetAnswer}
              title="重做本题"
              className="meta-inline-btn"
            >
              <RotateCcw size={12} />
              <span>重做</span>
            </button>
          )}
          <span className="meta-seq tabular">
            #{String(question.origSeq).padStart(3, '0')} · {index + 1}/{total}
          </span>
        </div>
      </div>

      <div className="thin-progress-track" aria-hidden="true">
        <div className="thin-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {question.missingAnswer && (
        <div className="warn-banner">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            {hasStandardAnswer
              ? '原文档未给答案 · 本题展示 AI 参考答案，考前请以老师核对为准。'
              : '本题未提供标准答案 · 选择后将仅记录作答，请自行核对。'}
          </span>
        </div>
      )}

      <h1 className="question-stem">{question.stem}</h1>

      <div className="option-list" key={question.id}>
        {displayOptions.map(({ option: opt, displayBadge }) => {
          const isCorrectKey = hasStandardAnswer && correctKeys.has(opt.key);
          const isPicked = selectedKeys.has(opt.key);
          const isPending = !revealed && isMulti && multiPending.includes(opt.key);

          let cls = 'opt-tile';
          if (revealed) {
            cls += ' opt-locked';
            if (isUngraded) {
              if (isPicked) cls += ' opt-selected-pending';
              else cls += ' opt-dimmed';
            } else if (isCorrectKey) {
              cls += ' opt-correct';
            } else if (isPicked) {
              cls += ' opt-wrong';
            } else {
              cls += ' opt-dimmed';
            }
          } else if (isPending) {
            cls += ' opt-selected-pending';
          }

          return (
            <button
              key={opt.key}
              type="button"
              className={cls}
              disabled={revealed}
              onClick={() => handleOptionClick(opt.key)}
            >
              <span className="opt-key tabular">{displayBadge}</span>
              <span className="opt-text">{opt.text}</span>
              {revealed && !isUngraded && isCorrectKey && (
                <span className="opt-status-icon ok" aria-label="正确答案">
                  <Check size={13} strokeWidth={3} />
                </span>
              )}
              {revealed && !isUngraded && !isCorrectKey && isPicked && (
                <span className="opt-status-icon err" aria-label="选错">
                  <X size={13} strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {isMulti && !revealed && (
        <button
          type="button"
          className="multi-submit-btn"
          disabled={multiPending.length === 0}
          onClick={handleMultiSubmit}
        >
          确认提交（已选{' '}
          {displayOptions
            .filter(({ option }) => multiPending.includes(option.key))
            .map(({ displayBadge }) => displayBadge)
            .join('')}
          ）
        </button>
      )}

      {hasExtraContent ? (
        <div className="extra-stack">
          {revealed && isUngraded && (
            <div className="ref-box" style={{ padding: '10px 14px', fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>待核对：</span>
              <span>本题未设置标准答案，不计入对错统计，可结合教材或笔记核对。</span>
            </div>
          )}

          {revealed && question.aiRef && (
            <div className="ref-box">
              <div className="ref-box-title">
                <span>
                  {question.missingAnswer
                    ? '解析（原文档未给答案）'
                    : question.type === 'disc'
                      ? '辨析解析'
                      : '题目解析'}
                </span>
                {question.missingAnswer && (
                  <span className="ref-box-sub">· 请以教材与老师口径为准</span>
                )}
              </div>
              <div>{question.aiRef}</div>
            </div>
          )}

          {revealed && question.note && !question.missingAnswer && (
            <div className="ref-box" style={{ padding: '10px 14px', fontSize: 12 }}>
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>原表备注：</span>
              <span>{question.note}</span>
            </div>
          )}

          {noteOpen ? (
            <div className="note-box">
              <div className="note-box-label">
                <span>个人笔记 / 记忆口诀</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontWeight: 400 }}>自动保存</span>
                  <button
                    type="button"
                    className="note-collapse-btn"
                    onClick={onToggleNote}
                    title="收起笔记 (N / Esc)"
                  >
                    <ChevronUp size={13} />
                    <span>收起</span>
                  </button>
                </div>
              </div>
              <textarea
                className="note-textarea"
                rows={2}
                value={noteText}
                onChange={(e) => onUpdateNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onToggleNote();
                  }
                }}
                placeholder="写下你的记忆口诀、易错点或老师划的重点..."
              />
            </div>
          ) : noteText ? (
            <button
              type="button"
              className="note-preview-bar"
              onClick={onToggleNote}
              title="点击展开编辑个人笔记 (N)"
            >
              <PenLine size={12} style={{ flexShrink: 0, opacity: 0.7 }} />
              <span className="note-preview-text">{noteText}</span>
              <span className="note-preview-action">编辑</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </GlassSurface>
  );
};

