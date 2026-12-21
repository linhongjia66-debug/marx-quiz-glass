import React from 'react';
import { BookOpen, ChevronDown, Eye, History, Layers, LayoutGrid, SlidersHorizontal } from 'lucide-react';
import type { StudyMode } from '../types';
import { GlassSurface } from './GlassSurface';

interface TopBarProps {
  bankShortName: string;
  chapterLabel: string;
  currentIndex: number;
  totalCount: number;
  studyMode: StudyMode;
  roundLogsCount: number;
  refractionEnabled: boolean;
  onChangeMode: (mode: StudyMode) => void;
  onOpenNavigator: () => void;
  onOpenLogs: () => void;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  bankShortName,
  chapterLabel,
  currentIndex,
  totalCount,
  studyMode,
  roundLogsCount,
  refractionEnabled,
  onChangeMode,
  onOpenNavigator,
  onOpenLogs,
  onOpenSettings,
}) => {
  return (
    <header className="top-bar">
      <GlassSurface
        radius={24}
        bezel={16}
        refractionEnabled={refractionEnabled}
        style={{ borderRadius: 999 }}
      >
        <button
          type="button"
          className="chapter-trigger"
          onClick={onOpenNavigator}
          aria-label="打开章节与题号导航"
        >
          <span className="status-dot" />
          <span className="chapter-trigger-title">
            {chapterLabel === '全部章节' ? bankShortName : chapterLabel}
          </span>
          <span className="chapter-trigger-count tabular">
            {totalCount > 0 ? `${currentIndex + 1} / ${totalCount}` : '0 / 0'}
          </span>
          <ChevronDown size={14} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
        </button>
      </GlassSurface>

      <div className="top-right-group">
        <GlassSurface
          as="nav"
          aria-label="学习模式切换"
          radius={24}
          bezel={16}
          refractionEnabled={refractionEnabled}
          className="mode-capsule"
        >
          <button
            type="button"
            className={`mode-btn ${studyMode === 'practice' ? 'active' : ''}`}
            onClick={() => onChangeMode('practice')}
          >
            <BookOpen size={13} />
            <span>刷题</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${studyMode === 'flashcard' ? 'active' : ''}`}
            onClick={() => onChangeMode('flashcard')}
          >
            <Layers size={13} />
            <span>闪卡</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${studyMode === 'memorize' ? 'active' : ''}`}
            onClick={() => onChangeMode('memorize')}
          >
            <Eye size={13} />
            <span>背题</span>
          </button>
        </GlassSurface>

        <GlassSurface
          radius={24}
          bezel={14}
          refractionEnabled={refractionEnabled}
          className="icon-capsule"
        >
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenLogs}
            title={`刷题日志（共 ${roundLogsCount} 轮）`}
            aria-label="查看刷题日志"
            style={{ position: 'relative' }}
          >
            <History size={15} />
            {roundLogsCount > 0 && <span className="icon-btn-dot" />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenNavigator}
            title="章节与题号矩阵"
            aria-label="章节与题号矩阵"
          >
            <LayoutGrid size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenSettings}
            title="题库管理与设置"
            aria-label="题库管理与设置"
          >
            <SlidersHorizontal size={15} />
          </button>
        </GlassSurface>
      </div>
    </header>
  );
};
