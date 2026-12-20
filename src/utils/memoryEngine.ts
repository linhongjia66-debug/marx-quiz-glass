import type { MemoryPace, MemoryState, Question, RecallRating } from '../types';

const HOUR_MS = 3600_000;

export interface SmartQueueEntry {
  qid: string;
  attempt: number;
  relearn: boolean;
  source: 'due' | 'new' | 'early';
}

export interface MemoryOverviewStats {
  total: number;
  unseen: number;
  due: number;
  learning: number; // learned, not due yet, level < 4
  mastered: number; // learned, not due yet, level >= 4
  nextDueAt: number | null;
}

/**
 * Computes current memory retrievability R in (0, 1] using exponential forgetting curve:
 * R(t, S) = 0.9 ^ (elapsedHours / stabilityHours), so R = 0.90 right at dueAt.
 */
export function calcRetrievability(state: MemoryState | undefined, now: number): number {
  if (!state || state.stability <= 0) return 0;
  const elapsedHours = Math.max(0, (now - state.lastReviewedAt) / HOUR_MS);
  return Math.pow(0.9, elapsedHours / state.stability);
}

/**
 * Formats an interval in hours into a crisp Chinese duration label.
 */
export function formatIntervalHours(hours: number): string {
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `${mins}分钟后`;
  }
  if (hours < 24) {
    return `${Math.round(hours)}小时后`;
  }
  const days = Math.round(hours / 24);
  return `${days}天后`;
}

/**
 * Formats remaining time until a future timestamp.
 */
export function formatTimeUntil(targetMs: number, now: number): string {
  const diffHours = Math.max(0, (targetMs - now) / HOUR_MS);
  if (diffHours < 1 / 60) return '即将到期';
  return formatIntervalHours(diffHours);
}

/**
 * Human-readable mastery stage label and level pips (0..5).
 */
export function getMemoryBadgeInfo(state: MemoryState | undefined, now: number): {
  label: string;
  pips: number;
  tone: 'new' | 'due' | 'learning' | 'mastered';
  retentionPct: number | null;
} {
  if (!state) {
    return { label: '新题', pips: 0, tone: 'new', retentionPct: null };
  }
  const retentionPct = Math.round(calcRetrievability(state, now) * 100);
  const isDue = state.dueAt <= now;
  const pips = Math.max(0, Math.min(5, state.level));

  if (state.level === 0) {
    return { label: '需强化', pips: 0, tone: 'due', retentionPct };
  }
  if (isDue) {
    return { label: `待复习 Lv.${state.level}`, pips, tone: 'due', retentionPct };
  }
  if (state.level >= 4) {
    return { label: `已牢记 Lv.${state.level}`, pips: 5, tone: 'mastered', retentionPct };
  }
  const names = ['', '初识', '巩固', '熟悉', '掌握', '牢记'];
  const stageName = names[Math.min(5, state.level)] || '巩固';
  return { label: `${stageName} Lv.${state.level}`, pips, tone: 'learning', retentionPct };
}

/**
 * Schedules next MemoryState after a recall attempt, supporting both
 * standard (常规备考) and cram (考前冲刺) paces.
 */
export function scheduleReview(
  prev: MemoryState | undefined,
  rating: RecallRating,
  pace: MemoryPace,
  now: number
): MemoryState {
  const isCram = pace === 'cram';
  const prevEase = prev?.ease ?? 2.5;
  const prevLevel = prev?.level ?? 0;
  const prevStability = prev?.stability ?? 0;
  const prevReps = prev?.reps ?? 0;
  const prevLapses = prev?.lapses ?? 0;
  const prevStreak = prev?.streak ?? 0;

  if (rating === 'again') {
    const stability = isCram ? 5 / 60 : 10 / 60; // 5min or 10min
    return {
      level: 0,
      stability,
      ease: Math.max(1.3, Number((prevEase - 0.25).toFixed(2))),
      reps: prevReps,
      lapses: prevLapses + 1,
      streak: 0,
      dueAt: now + Math.round(stability * HOUR_MS),
      lastReviewedAt: now,
    };
  }

  if (rating === 'hard') {
    const baseHard = isCram ? 1.5 : 4;
    const stability =
      prevStability > 0
        ? Math.max(baseHard, Math.min(isCram ? 36 : 96, prevStability * (isCram ? 0.55 : 0.65)))
        : baseHard;
    return {
      level: Math.max(1, prevLevel),
      stability: Number(stability.toFixed(2)),
      ease: Math.max(1.3, Number((prevEase - 0.15).toFixed(2))),
      reps: prevReps + 1,
      lapses: prevLapses,
      streak: prevStreak + 1,
      dueAt: now + Math.round(stability * HOUR_MS),
      lastReviewedAt: now,
    };
  }

  // rating === 'good'
  const nextLevel = Math.min(6, prevLevel + 1);
  const maxHours = isCram ? 7 * 24 : 30 * 24;
  let stability: number;

  if (prevLevel <= 0) {
    stability = isCram ? 3 : 12; // 3h (cram) or 12h (standard)
  } else if (prevLevel === 1) {
    stability = isCram ? 12 : 24; // 12h or 1d
  } else if (prevLevel === 2) {
    stability = isCram ? 24 : 72; // 1d or 3d
  } else {
    const multiplier = isCram ? Math.max(1.4, prevEase * 0.72) : prevEase;
    // Small FSRS-style bonus if recalled successfully while overdue
    let overdueBonus = 1;
    if (prev && prevStability > 0) {
      const elapsedHours = (now - prev.lastReviewedAt) / HOUR_MS;
      if (elapsedHours > prevStability) {
        overdueBonus = 1 + Math.min(0.35, (elapsedHours / prevStability - 1) * 0.15);
      }
    }
    stability = Math.min(maxHours, prevStability * multiplier * overdueBonus);
  }

  const nextEase = Math.min(3.0, Number((prevEase + (prevStreak >= 1 ? 0.08 : 0.04)).toFixed(2)));
  return {
    level: nextLevel,
    stability: Number(stability.toFixed(2)),
    ease: nextEase,
    reps: prevReps + 1,
    lapses: prevLapses,
    streak: prevStreak + 1,
    dueAt: now + Math.round(stability * HOUR_MS),
    lastReviewedAt: now,
  };
}

/**
 * Preview label shown on rating buttons (like 不背单词 / Anki).
 */
export function previewNextReviewLabel(
  prev: MemoryState | undefined,
  rating: RecallRating,
  pace: MemoryPace,
  now: number,
  inSmartScope: boolean
): string {
  if (rating === 'again') {
    return inSmartScope ? '3题后回炉' : '重置曲线';
  }
  const next = scheduleReview(prev, rating, pace, now);
  if (rating === 'hard' && inSmartScope) {
    return `回炉 · ${formatIntervalHours(next.stability).replace(/后$/, '')}`;
  }
  return formatIntervalHours(next.stability);
}

/**
 * Computes overall memory distribution for a bank (or filtered list).
 * Any missed card (level === 0) or legacy wrong card without memory state counts immediately as due.
 */
export function computeMemoryOverview(
  questions: Question[],
  memoryMap: Record<string, MemoryState> | undefined,
  now: number,
  wrongIds?: string[]
): MemoryOverviewStats {
  const map = memoryMap || {};
  const wrongSet = wrongIds ? new Set(wrongIds) : null;
  let unseen = 0;
  let due = 0;
  let learning = 0;
  let mastered = 0;
  let nextDueAt: number | null = null;

  for (const q of questions) {
    const st = map[q.id];
    if (!st) {
      if (wrongSet?.has(q.id)) {
        due += 1;
      } else {
        unseen += 1;
      }
      continue;
    }
    if (st.level === 0 || st.dueAt <= now) {
      due += 1;
    } else {
      if (st.level >= 4) mastered += 1;
      else learning += 1;
      if (nextDueAt === null || st.dueAt < nextDueAt) {
        nextDueAt = st.dueAt;
      }
    }
  }

  return {
    total: questions.length,
    unseen,
    due,
    learning,
    mastered,
    nextDueAt,
  };
}

/**
 * Builds a 不背单词-style smart review queue:
 * - All due cards (including newly missed level === 0 and legacy wrong cards) sorted by lowest retrievability
 * - Up to `dailyNewLimit` unseen cards
 * - Gently interleaves due (3) and new (1) cards for balanced cognitive load
 */
export function buildSmartQueue(
  questions: Question[],
  memoryMap: Record<string, MemoryState> | undefined,
  dailyNewLimit: number,
  now: number,
  wrongIds?: string[]
): SmartQueueEntry[] {
  const map = memoryMap || {};
  const wrongSet = wrongIds ? new Set(wrongIds) : null;
  const dueList: Array<{ q: Question; retention: number; lapses: number; isReset: boolean }> = [];
  const newList: Question[] = [];

  for (const q of questions) {
    const st = map[q.id];
    if (!st) {
      if (wrongSet?.has(q.id)) {
        dueList.push({ q, retention: 0, lapses: 1, isReset: true });
      } else {
        newList.push(q);
      }
    } else if (st.level === 0 || st.dueAt <= now) {
      dueList.push({
        q,
        retention: st.level === 0 ? 0 : calcRetrievability(st, now),
        lapses: st.lapses,
        isReset: st.level === 0,
      });
    }
  }

  dueList.sort((a, b) => {
    if (a.isReset !== b.isReset) return a.isReset ? -1 : 1;
    if (Math.abs(a.retention - b.retention) > 0.01) return a.retention - b.retention;
    return b.lapses - a.lapses;
  });

  const selectedNew = newList.slice(0, Math.max(0, dailyNewLimit));
  const result: SmartQueueEntry[] = [];
  let di = 0;
  let ni = 0;

  while (di < dueList.length || ni < selectedNew.length) {
    for (let k = 0; k < 3 && di < dueList.length; k++) {
      result.push({ qid: dueList[di].q.id, attempt: 1, relearn: false, source: 'due' });
      di += 1;
    }
    if (ni < selectedNew.length) {
      result.push({ qid: selectedNew[ni].id, attempt: 1, relearn: false, source: 'new' });
      ni += 1;
    }
  }

  return result;
}

/**
 * Builds an early-review cram queue of the most-faded learned cards when no due/new cards remain.
 */
export function buildEarlyReviewQueue(
  questions: Question[],
  memoryMap: Record<string, MemoryState> | undefined,
  limit: number,
  now: number
): SmartQueueEntry[] {
  const map = memoryMap || {};
  const learned: Array<{ q: Question; retention: number; lapses: number }> = [];

  for (const q of questions) {
    const st = map[q.id];
    if (st) {
      learned.push({
        q,
        retention: calcRetrievability(st, now),
        lapses: st.lapses,
      });
    }
  }

  learned.sort((a, b) => {
    if (Math.abs(a.retention - b.retention) > 0.005) return a.retention - b.retention;
    return b.lapses - a.lapses;
  });

  return learned.slice(0, limit).map((item) => ({
    qid: item.q.id,
    attempt: 1,
    relearn: false,
    source: 'early',
  }));
}

/**
 * Re-inserts a missed/hard card into the current smart queue a few cards ahead
 * (不背单词 rolling in-session consolidation), capped to avoid infinite loops.
 */
export function enqueueRelearnCard(
  queue: SmartQueueEntry[],
  currentIdx: number,
  qid: string,
  rating: 'again' | 'hard',
  maxRelearnsPerCard = 3
): { nextQueue: SmartQueueEntry[]; queued: boolean; offset: number } {
  const cur = queue[currentIdx];
  if (!cur) return { nextQueue: queue, queued: false, offset: 0 };

  const alreadyPendingAhead = queue.slice(currentIdx + 1).some((entry) => entry.qid === qid);
  if (alreadyPendingAhead) {
    return { nextQueue: queue, queued: false, offset: 0 };
  }

  const totalAttemptsSoFar = queue.filter((e) => e.qid === qid).length;
  if (totalAttemptsSoFar > maxRelearnsPerCard) {
    return { nextQueue: queue, queued: false, offset: 0 };
  }

  const desiredOffset = rating === 'again' ? 3 : 6;
  const insertPos = Math.min(queue.length, currentIdx + desiredOffset);
  const nextQueue = [...queue];
  nextQueue.splice(insertPos, 0, {
    qid,
    attempt: cur.attempt + 1,
    relearn: true,
    source: cur.source,
  });

  return {
    nextQueue,
    queued: true,
    offset: Math.max(1, insertPos - currentIdx),
  };
}
