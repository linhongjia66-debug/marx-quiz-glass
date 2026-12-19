import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronUp, PenLine, RotateCw, Undo2 } from 'lucide-react';
import type { Question } from '../types';
import { formatAnswerWithOptions, getDisplayOptions } from '../utils/options';
import { GlassSurface } from './GlassSurface';

interface FlashcardStageProps {
  question: Question;
  index: number;
  total: number;
  isMastered: boolean;
  shuffleOptions: boolean;
  shortcutsEnabled: boolean;
  refractionEnabled: boolean;
  noteText: string;
  noteOpen: boolean;
  onSwipeRight: () => void; // Mastered
  onSwipeLeft: () => void; // Needs review -> add to wrong book
  onUpdateNote: (val: string) => void;
  onToggleNote: () => void;
}

const SWIPE_THRESHOLD = 92;

export const FlashcardStage: React.FC<FlashcardStageProps> = ({
  question,
  index,
  total,
  isMastered,
  shuffleOptions,
  shortcutsEnabled,
  refractionEnabled,
  noteText,
  noteOpen,
  onSwipeRight,
  onSwipeLeft,
  onUpdateNote,
  onToggleNote,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [flyOut, setFlyOut] = useState<'left' | 'right' | null>(null);

  const startRef = useRef<{ x: number; y: number; time: number; pointerId: number } | null>(null);
  const movedRef = useRef(false);
  const flyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flyTimerRef.current) window.clearTimeout(flyTimerRef.current);
    };
  }, []);

  const commitSwipe = useCallback(
    (dir: 'left' | 'right') => {
      if (flyOut) return;
      setFlyOut(dir);
      setDrag({ x: 0, y: 0, active: false });
      flyTimerRef.current = window.setTimeout(() => {
        if (dir === 'right') onSwipeRight();
        else onSwipeLeft();
      }, 220);
    },
    [flyOut, onSwipeLeft, onSwipeRight]
  );

  // Keyboard shortcuts specifically for flashcard mode (disabled while overlays are open)
  useEffect(() => {
    if (!shortcutsEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        commitSwipe('right');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        commitSwipe('left');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitSwipe, shortcutsEnabled]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (flyOut) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.closest('button'))) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = { x: e.clientX, y: e.clientY, time: Date.now(), pointerId: e.pointerId };
    movedRef.current = false;
    setDrag({ x: 0, y: 0, active: true });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 8) {
      movedRef.current = true;
    }
    setDrag({ x: dx, y: dy * 0.16, active: true });
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    startRef.current = null;

    const dx = e.clientX - start.x;
    const dt = Math.max(1, Date.now() - start.time);
    const velocity = Math.abs(dx) / dt;

    if (!movedRef.current) {
      setDrag({ x: 0, y: 0, active: false });
      setFlipped((f) => !f);
      return;
    }

    if (dx > SWIPE_THRESHOLD || (dx > 45 && velocity > 0.48)) {
      commitSwipe('right');
    } else if (dx < -SWIPE_THRESHOLD || (dx < -45 && velocity > 0.48)) {
      commitSwipe('left');
    } else {
      setDrag({ x: 0, y: 0, active: false });
    }
  };

  const displayOptions = useMemo(
    () => getDisplayOptions(question, shuffleOptions),
    [question, shuffleOptions]
  );

  const correctAnswerDisplay = useMemo(() => {
    if (!question.answer) return '原文档未给答案（请向老师核对）';
    return formatAnswerWithOptions(question, question.answer, shuffleOptions);
  }, [question, shuffleOptions]);

  const progress = Math.min(1, Math.abs(drag.x) / SWIPE_THRESHOLD);
  const rightStampOpacity = flyOut === 'right' ? 1 : drag.x > 14 ? Math.min(1, (drag.x - 14) / 76) : 0;
  const leftStampOpacity = flyOut === 'left' ? 1 : drag.x < -14 ? Math.min(1, (-drag.x - 14) / 76) : 0;

  let wrapperTransform = `translate3d(${drag.x}px, ${drag.y}px, 0) rotate(${drag.x * 0.045}deg)`;
  let wrapperOpacity = 1;
  if (flyOut === 'right') {
    wrapperTransform = 'translate3d(460px, -24px, 0) rotate(18deg)';
    wrapperOpacity = 0;
  } else if (flyOut === 'left') {
    wrapperTransform = 'translate3d(-460px, -24px, 0) rotate(-18deg)';
    wrapperOpacity = 0;
  }

  const wrapperTransition = drag.active
    ? 'none'
    : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease';

  const ghost1Scale = 1 + progress * 0.025;
  const ghost1Y = -10 - progress * 6;

  return (
    <div className="flashcard-container">
      <div className="deck-stage">
        {/* Stacked Glass Back Cards */}
        {total > 2 && <div className="deck-ghost-card deck-ghost-2" />}
        {total > 1 && (
          <div
            className="deck-ghost-card deck-ghost-1"
            style={{
              transform: `translateX(-50%) translateY(${ghost1Y}px) scale(${ghost1Scale})`,
            }}
          />
        )}

        {/* Active Swipeable & Flippable Card */}
        <div
          className={`swipe-wrapper ${drag.active ? 'dragging' : ''}`}
          style={{
            transform: wrapperTransform,
            opacity: wrapperOpacity,
            transition: wrapperTransition,
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
        >
          {rightStampOpacity > 0.02 && (
            <div className="swipe-stamp right" style={{ opacity: rightStampOpacity }}>
              <Check size={14} strokeWidth={3} />
              <span>已掌握</span>
            </div>
          )}
          {leftStampOpacity > 0.02 && (
            <div className="swipe-stamp left" style={{ opacity: leftStampOpacity }}>
              <Undo2 size={14} strokeWidth={2.5} />
              <span>再复习</span>
            </div>
          )}

          <div className={`flip-inner ${flipped ? 'flipped' : ''}`}>
            {/* FRONT FACE */}
            <GlassSurface
              variant="card"
              radius={32}
              bezel={28}
              refractionEnabled={refractionEnabled && !drag.active && !flipped}
              className="flash-face flash-face-front"
            >
              <div>
                <div className="card-meta-row" style={{ marginBottom: 14 }}>
                  <div className="meta-badges">
                    <span className="badge-solid">{question.chapter}</span>
                    <span className="badge-soft">{question.typeLabel}</span>
                    {isMastered && (
                      <span
                        className="badge-soft"
                        style={{ background: 'var(--ok-bg)', color: 'var(--ok)' }}
                      >
                        已掌握
                      </span>
                    )}
                  </div>
                  <span className="meta-seq tabular">
                    闪卡 {index + 1} / {total}
                  </span>
                </div>

                {question.missingAnswer && (
                  <div className="warn-banner" style={{ marginBottom: 12 }}>
                    <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>原文档缺答案 · 背面为 AI 参考，请以老师为准</span>
                  </div>
                )}

                <h1 className="question-stem" style={{ marginBottom: 16 }}>
                  {question.stem}
                </h1>

                {question.type !== 'judge' && question.type !== 'disc' && (
                  <div className="flash-options-preview">
                    {displayOptions.map(({ option: opt, displayBadge }) => (
                      <div key={opt.key} className="flash-opt-line">
                        <span className="flash-opt-line-key tabular">{displayBadge}.</span>
                        <span>{opt.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flash-hint-footer">
                <span>← 左滑再复习</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 500 }}>
                  <RotateCw size={12} />
                  点击卡片翻转
                </span>
                <span>右滑已掌握 →</span>
              </div>
            </GlassSurface>

            {/* BACK FACE */}
            <GlassSurface
              variant="card"
              radius={32}
              bezel={28}
              refractionEnabled={false}
              className="flash-face flash-face-back"
            >
              <div>
                <div className="card-meta-row" style={{ marginBottom: 14 }}>
                  <div className="meta-badges">
                    <span className="badge-solid">参考答案</span>
                    <span className="badge-soft">
                      {question.chapter} · {question.typeLabel}
                    </span>
                  </div>
                  <span className="meta-seq tabular">#{String(question.origSeq).padStart(3, '0')}</span>
                </div>

                <div className="flash-answer-hero">
                  <div className="flash-answer-label">
                    {question.missingAnswer ? 'AI 参考答案（原表缺失）' : '正确答案'}
                  </div>
                  <div className="flash-answer-text">{correctAnswerDisplay}</div>
                </div>

                {question.aiRef && (
                  <div className="ref-box" style={{ marginBottom: 12 }}>
                    <div className="ref-box-title">
                      <span>{question.missingAnswer ? '参考说明' : 'AI 参考辨析'}</span>
                      <span className="ref-box-sub">· 以老师口径为准</span>
                    </div>
                    <div>{question.aiRef}</div>
                  </div>
                )}

                {question.note && !question.missingAnswer && (
                  <div className="ref-box" style={{ padding: '9px 13px', fontSize: 12, marginBottom: 12 }}>
                    <span style={{ fontWeight: 600, color: 'var(--ink)' }}>原表备注：</span>
                    <span>{question.note}</span>
                  </div>
                )}

                {noteOpen ? (
                  <div className="note-box">
                    <div className="note-box-label">
                      <span>个人笔记 / 记忆口诀</span>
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
                      placeholder="写下你的记忆口诀..."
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

              <div className="flash-hint-footer">
                <span>← 左滑加入错题</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 500 }}>
                  <RotateCw size={12} />
                  点卡片翻回题干
                </span>
                <span>右滑标为已掌握 →</span>
              </div>
            </GlassSurface>
          </div>
        </div>
      </div>

      {/* Tactile Swipe Buttons (click or drag freely) */}
      <div className="swipe-controls-row">
        <button
          type="button"
          className="swipe-action-btn review"
          onClick={() => commitSwipe('left')}
        >
          <Undo2 size={14} />
          <span>没记住</span>
        </button>

        <button
          type="button"
          className="swipe-action-btn flip"
          onClick={() => setFlipped((f) => !f)}
        >
          <RotateCw size={14} />
          <span>{flipped ? '看题干' : '翻看答案'}</span>
        </button>

        <button
          type="button"
          className="swipe-action-btn master"
          onClick={() => commitSwipe('right')}
        >
          <Check size={15} strokeWidth={2.5} />
          <span>已掌握</span>
        </button>
      </div>
    </div>
  );
};

