import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, RotateCcw, X } from 'lucide-react';
import type { AnswerRecord, Question, QuestionOption, ScopeFilter } from '../types';
import { GlassSurface } from './GlassSurface';

interface QuestionCardProps {
  question: Question;
  index: number;
  total: number;
  scope: ScopeFilter;
  memorizeMode: boolean;
  shuffleOptions: boolean;
  refractionEnabled: boolean;
  record?: AnswerRecord;
  noteText: string;
  noteOpen: boolean;
  onSelectAnswer: (selected: string, correct: boolean) => void;
  onResetAnswer: () => void;
  onUpdateNote: (val: string) => void;
}

function deterministicShuffle(options: QuestionOption[], seedStr: string): QuestionOption[] {
  const arr = [...options];
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let i = arr.length - 1; i > 0; i--) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  index,
  total,
  scope,
  memorizeMode,
  shuffleOptions,
  refractionEnabled,
  record,
  noteText,
  noteOpen,
  onSelectAnswer,
  onResetAnswer,
  onUpdateNote,
}) => {
  const [multiPending, setMultiPending] = useState<string[]>([]);

  const displayOptions = useMemo(() => {
    if (!shuffleOptions || question.type === 'judge' || question.type === 'disc') {
      return question.options;
    }
    return deterministicShuffle(question.options, question.id);
  }, [question.id, question.options, question.type, shuffleOptions]);

  const isMulti = question.type === 'multi';
  const revealed = memorizeMode || Boolean(record);
  const correctKeys = useMemo(() => new Set(question.answer.split('')), [question.answer]);
  const selectedKeys = useMemo(
    () => new Set((record?.selected || '').split('')),
    [record?.selected]
  );

  const handleOptionClick = (optKey: string) => {
    if (revealed) return;
    if (isMulti) {
      setMultiPending((prev) =>
        prev.includes(optKey) ? prev.filter((k) => k !== optKey) : [...prev, optKey].sort()
      );
      return;
    }
    const isCorrect = question.answer ? optKey === question.answer : true;
    onSelectAnswer(optKey, isCorrect);
  };

  const handleMultiSubmit = () => {
    if (revealed || multiPending.length === 0) return;
    const joined = [...multiPending].sort().join('');
    const isCorrect = question.answer ? joined === question.answer : true;
    onSelectAnswer(joined, isCorrect);
    setMultiPending([]);
  };

  const progressPct = total > 0 ? Math.round(((index + 1) / total) * 100) : 0;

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
          {scope === 'wrong' && <span className="badge-scope">错题专练</span>}
          {scope === 'starred' && <span className="badge-soft">收藏夹</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {record && !memorizeMode && (
            <button
              type="button"
              onClick={onResetAnswer}
              title="重做本题"
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--ink-muted)',
                fontSize: 12,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
              }}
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
          <span>原文档未给答案 · 本题展示 AI 参考答案，考前请以老师核对为准。</span>
        </div>
      )}

      <h1 className="question-stem">{question.stem}</h1>

      <div className="option-list">
        {displayOptions.map((opt, idx) => {
          const isCorrectKey = correctKeys.has(opt.key);
          const isPicked = selectedKeys.has(opt.key);
          const isPending = !revealed && isMulti && multiPending.includes(opt.key);

          let cls = 'opt-tile';
          if (revealed) {
            cls += ' opt-locked';
            if (isCorrectKey) cls += ' opt-correct';
            else if (isPicked) cls += ' opt-wrong';
            else cls += ' opt-dimmed';
          } else if (isPending) {
            cls += ' opt-selected-pending';
          }

          const displayBadge =
            question.type === 'judge' || question.type === 'disc'
              ? opt.key
              : shuffleOptions
                ? String.fromCharCode(65 + idx)
                : opt.key;

          return (
            <button
              key={opt.key}
              type="button"
              className={cls}
              onClick={() => handleOptionClick(opt.key)}
            >
              <span className="opt-key tabular">{displayBadge}</span>
              <span className="opt-text">{opt.text}</span>
              {revealed && isCorrectKey && (
                <span className="opt-status-icon ok" aria-label="正确答案">
                  <Check size={13} strokeWidth={3} />
                </span>
              )}
              {revealed && !isCorrectKey && isPicked && (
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
          确认提交（已选 {multiPending.join('')}）
        </button>
      )}

      {(revealed && (question.aiRef || question.note)) || noteOpen || noteText ? (
        <div className="extra-stack">
          {revealed && question.aiRef && (
            <div className="ref-box">
              <div className="ref-box-title">
                <span>{question.missingAnswer ? '参考解析' : 'AI 参考辨析'}</span>
                <span className="ref-box-sub">· 请以教材与老师口径为准</span>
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

          {(noteOpen || noteText) && (
            <div className="note-box">
              <div className="note-box-label">
                <span>个人笔记 / 记忆口诀</span>
                <span style={{ fontWeight: 400 }}>自动保存</span>
              </div>
              <textarea
                className="note-textarea"
                rows={2}
                value={noteText}
                onChange={(e) => onUpdateNote(e.target.value)}
                placeholder="写下你的记忆口诀、易错点或老师划的重点..."
              />
            </div>
          )}
        </div>
      ) : null}
    </GlassSurface>
  );
};
