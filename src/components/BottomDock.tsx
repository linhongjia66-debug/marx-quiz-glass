import React from 'react';
import { ChevronLeft, ChevronRight, PenLine, Shuffle, Star } from 'lucide-react';
import type { OrderMode, ScopeFilter, StudyMode } from '../types';
import { GlassSurface } from './GlassSurface';

interface BottomDockProps {
  studyMode: StudyMode;
  scope: ScopeFilter;
  orderMode: OrderMode;
  wrongCount: number;
  isStarred: boolean;
  noteOpen: boolean;
  hasNote: boolean;
  canPrev: boolean;
  canNext: boolean;
  refractionEnabled: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleStar: () => void;
  onToggleNote: () => void;
  onToggleWrongScope: () => void;
  onToggleOrder: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  studyMode,
  scope,
  orderMode,
  wrongCount,
  isStarred,
  noteOpen,
  hasNote,
  canPrev,
  canNext,
  refractionEnabled,
  onPrev,
  onNext,
  onToggleStar,
  onToggleNote,
  onToggleWrongScope,
  onToggleOrder,
}) => {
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
          className={`dock-btn ${noteOpen || hasNote ? 'active' : ''}`}
          onClick={onToggleNote}
          title="随堂笔记 (N)"
        >
          <PenLine size={14} />
          <span className="dock-label-desktop">笔记</span>
        </button>

        <button
          type="button"
          className={`dock-btn ${orderMode === 'random' ? 'active' : ''}`}
          onClick={onToggleOrder}
          title="切换顺序 / 随机乱序"
        >
          <Shuffle size={14} />
          <span className="dock-label-desktop">{orderMode === 'random' ? '乱序' : '顺序'}</span>
        </button>

        <button
          type="button"
          className={`dock-btn ${scope === 'wrong' ? 'active' : ''}`}
          onClick={onToggleWrongScope}
          title="切换错题本"
        >
          <span>错题</span>
          <span className="dock-badge tabular">{wrongCount}</span>
        </button>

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
      </GlassSurface>

      <div className="shortcut-hint">
        {studyMode === 'flashcard'
          ? '闪卡手势：点击或按 Space 翻转 · 左滑 / ← 加入错题再复习 · 右滑 / → 标为已掌握'
          : '快捷键：1-4 / A-D 选答案 · ← → 切题 · S 收藏 · N 记笔记'}
      </div>
    </footer>
  );
};
