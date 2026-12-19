import React from 'react';
import {
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ListOrdered,
  PenLine,
  Shuffle,
  Star,
} from 'lucide-react';
import type { OrderMode, ScopeFilter, StudyMode } from '../types';
import { GlassSurface } from './GlassSurface';

interface BottomDockProps {
  studyMode: StudyMode;
  scope: ScopeFilter;
  orderMode: OrderMode;
  wrongCount: number;
  smartDueCount: number;
  roundDoneCount: number;
  isLastQuestion: boolean;
  isStarred: boolean;
  noteOpen: boolean;
  hasNote: boolean;
  canPrev: boolean;
  canNext: boolean;
  refractionEnabled: boolean;
  onPrev: () => void;
  onNext: () => void;
  onFinishRound: () => void;
  onToggleStar: () => void;
  onToggleNote: () => void;
  onToggleSmartScope: () => void;
  onToggleWrongScope: () => void;
  onToggleOrder: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  studyMode,
  scope,
  orderMode,
  wrongCount,
  smartDueCount,
  roundDoneCount,
  isLastQuestion,
  isStarred,
  noteOpen,
  hasNote,
  canPrev,
  canNext,
  refractionEnabled,
  onPrev,
  onNext,
  onFinishRound,
  onToggleStar,
  onToggleNote,
  onToggleSmartScope,
  onToggleWrongScope,
  onToggleOrder,
}) => {
  const showFinishPrimary = isLastQuestion && studyMode !== 'memorize' && roundDoneCount > 0;

  return (
    <footer className="dock-wrap">
      <GlassSurface
        radius={28}
        bezel={20}
        refractionEnabled={refractionEnabled}
        className="bottom-dock"
      >
        <button
          type="button"
          className="dock-btn circle"
          onClick={onPrev}
          disabled={!canPrev}
          style={{ opacity: canPrev ? 1 : 0.35 }}
          aria-label="上一题"
          title="上一题 (←)"
        >
          <ChevronLeft size={17} />
        </button>

        <button
          type="button"
          className={`dock-btn ${isStarred ? 'active' : ''}`}
          onClick={onToggleStar}
          title="收藏本题 (S)"
        >
          <Star size={14} fill={isStarred ? 'currentColor' : 'none'} />
          <span className="dock-label-desktop">{isStarred ? '已收藏' : '收藏'}</span>
        </button>

        <button
          type="button"
          className={`dock-btn ${noteOpen ? 'active' : ''}`}
          onClick={onToggleNote}
          title={noteOpen ? '收起随堂笔记 (N)' : '打开随堂笔记 (N)'}
        >
          <span className="dock-icon-wrap">
            <PenLine size={14} />
            {hasNote && !noteOpen && <span className="dock-note-dot" aria-hidden="true" />}
          </span>
          <span className="dock-label-desktop">笔记</span>
        </button>

        <button
          type="button"
          className={`dock-btn ${orderMode === 'random' ? 'active' : ''}`}
          onClick={onToggleOrder}
          title="切换顺序 / 随机乱序"
        >
          {orderMode === 'random' ? <Shuffle size={14} /> : <ListOrdered size={14} />}
          <span className="dock-label-desktop">{orderMode === 'random' ? '乱序' : '顺序'}</span>
        </button>

        <button
          type="button"
          className={`dock-btn ${scope === 'smart' ? 'active' : ''}`}
          onClick={onToggleSmartScope}
          title="智能记忆队列（仿不背单词遗忘曲线 + 本轮回炉巩固）"
        >
          <Brain size={14} />
          <span className="dock-label-desktop">记忆</span>
          {smartDueCount > 0 && <span className="dock-badge smart tabular">{smartDueCount}</span>}
        </button>

        <button
          type="button"
          className={`dock-btn ${scope === 'wrong' ? 'active' : ''}`}
          onClick={onToggleWrongScope}
          title="切换错题本"
        >
          <span className="dock-label-compact">错题</span>
          <span className="dock-badge tabular">{wrongCount}</span>
        </button>

        {roundDoneCount > 0 && !showFinishPrimary && studyMode !== 'memorize' && (
          <button
            type="button"
            className="dock-btn"
            onClick={onFinishRound}
            title="结束本轮并查看做题回顾"
          >
            <ClipboardCheck size={14} />
            <span className="dock-label-desktop">回顾</span>
          </button>
        )}

        {showFinishPrimary ? (
          <button
            type="button"
            className="dock-btn primary"
            onClick={onFinishRound}
            title="查看本轮做题回顾"
          >
            <Check size={15} strokeWidth={2.5} />
            <span>完成本轮</span>
          </button>
        ) : (
          <button
            type="button"
            className="dock-btn primary"
            onClick={onNext}
            disabled={!canNext}
            style={{ opacity: canNext ? 1 : 0.35 }}
            title="下一题 (→)"
          >
            <span>下一题</span>
            <ChevronRight size={15} />
          </button>
        )}
      </GlassSurface>

      <div className="shortcut-hint">
        {studyMode === 'flashcard'
          ? '闪卡快捷键：Space 翻转 · 1 / ← 没记住 · 2 模糊 · 3 / → 牢记（也支持左右滑动）'
          : studyMode === 'memorize'
            ? '背题模式：← → 切题 · S 收藏 · N 展开/收起笔记'
            : '快捷键：1-4 / A-D 选答案 · ← → 切题 · S 收藏 · N 记笔记'}
      </div>
    </footer>
  );
};

