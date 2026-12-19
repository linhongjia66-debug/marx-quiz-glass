import React from 'react';
import type { MemoryState } from '../types';
import { getMemoryBadgeInfo } from '../utils/memoryEngine';

interface MemoryBadgeProps {
  state?: MemoryState;
  now: number;
  relearn?: boolean;
}

export const MemoryBadge: React.FC<MemoryBadgeProps> = ({ state, now, relearn = false }) => {
  const info = getMemoryBadgeInfo(state, now);

  return (
    <span className="memory-pill-group">
      {relearn && <span className="badge-relearn">回炉巩固</span>}
      <span
        className={`memory-badge tone-${info.tone}`}
        title={
          info.retentionPct !== null
            ? `记忆留存度约 ${info.retentionPct}% · 已成功回忆 ${state?.reps ?? 0} 次`
            : '尚未进入记忆曲线'
        }
      >
        <span>{info.label}</span>
        <span className="memory-pips" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`memory-pip ${n <= info.pips ? 'filled' : ''}`} />
          ))}
        </span>
      </span>
    </span>
  );
};
