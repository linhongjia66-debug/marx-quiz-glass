import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import marxBankRaw from './data/marxBank.json';
import type {
  AnswerRecord,
  AppSettings,
  BankProgress,
  OrderMode,
  Question,
  QuestionBank,
  QuestionType,
  RecallRating,
  RoundLogEntry,
  RoundSession,
  ScopeFilter,
  StudyMode,
} from './types';
import {
  createEmptyProgress,
  exportBackupFile,
  loadActiveBankId,
  loadAllProgress,
  loadCustomBanks,
  loadSettings,
  parseBackupJson,
  saveActiveBankId,
  saveAllProgress,
  saveCustomBanks,
  saveSettings,
} from './utils/storage';
import { getDisplayOptions } from './utils/options';
import {
  type SmartQueueEntry,
  buildEarlyReviewQueue,
  buildSmartQueue,
  computeMemoryOverview,
  enqueueRelearnCard,
  formatIntervalHours,
  formatTimeUntil,
  scheduleReview,
} from './utils/memoryEngine';
import { TopBar } from './components/TopBar';
import { QuestionCard } from './components/QuestionCard';
import { FlashcardStage } from './components/FlashcardStage';
import { RoundSummaryCard } from './components/RoundSummaryCard';
import { RoundLogsModal } from './components/RoundLogsModal';
import { BottomDock } from './components/BottomDock';
import { NavigatorSheet } from './components/NavigatorSheet';
import { BankAndSettingsModal } from './components/BankAndSettingsModal';
import { GlassSurface } from './components/GlassSurface';

const BUILTIN_MARX_BANK = marxBankRaw as QuestionBank;
const MAX_LOGS_PER_BANK = 200;

const TYPE_SHORT_LABEL: Record<QuestionType, string> = {
  single: '单选',
  multi: '多选',
  judge: '判断',
  disc: '辨析',
};

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createFreshRound(): RoundSession {
  return { startedAt: Date.now(), results: {} };
}

function createFreshRoundMap(): Record<'practice' | 'flashcard', RoundSession> {
  return {
    practice: createFreshRound(),
    flashcard: createFreshRound(),
  };
}

function findInitialIndex(bank: QuestionBank, prog: BankProgress | undefined): number {
  const lastId = prog?.lastQuestionId;
  if (!lastId) return 0;
  const idx = bank.questions.findIndex((q) => q.id === lastId);
  return idx >= 0 ? idx : 0;
}

function filterBaseQuestions(
  questions: Question[],
  chapterFilter: string,
  typeFilter: 'all' | QuestionType,
  searchQuery: string
): Question[] {
  const qLower = searchQuery.trim().toLowerCase();
  return questions.filter((q) => {
    if (chapterFilter !== '全部章节' && q.chapter !== chapterFilter) return false;
    if (typeFilter !== 'all' && q.type !== typeFilter) return false;
    if (qLower) {
      const inStem = q.stem.toLowerCase().includes(qLower);
      const inOpts = q.options.some((o) => o.text.toLowerCase().includes(qLower));
      if (!inStem && !inOpts) return false;
    }
    return true;
  });
}

export function App() {
  const [customBanks, setCustomBanks] = useState<QuestionBank[]>(() => loadCustomBanks());
  const [activeBankId, setActiveBankId] = useState<string>(() =>
    loadActiveBankId(BUILTIN_MARX_BANK.id)
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [progressByBank, setProgressByBank] = useState<Record<string, BankProgress>>(() =>
    loadAllProgress()
  );

  const [clockNow, setClockNow] = useState<number>(() => Date.now());
  const [studyMode, setStudyMode] = useState<StudyMode>('practice');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [scopeSnapshotIds, setScopeSnapshotIds] = useState<string[] | null>(null);
  const [smartQueue, setSmartQueue] = useState<SmartQueueEntry[]>([]);
  const [smartSlotAnswers, setSmartSlotAnswers] = useState<Record<string, AnswerRecord>>({});
  const [chapterFilter, setChapterFilter] = useState<string>('全部章节');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [orderMode, setOrderMode] = useState<OrderMode>('sequential');
  const [shuffleSeed, setShuffleSeed] = useState<number>(() => Date.now());
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Per-mode round review state (restored across page reloads for default queue)
  const [roundSessions, setRoundSessions] = useState<Record<'practice' | 'flashcard', RoundSession>>(
    () => {
      const bankId = loadActiveBankId(BUILTIN_MARX_BANK.id);
      const saved = loadAllProgress()[bankId]?.activeRounds;
      const defaultKey = `${bankId}|all|全部章节|all|sequential||`;
      if (saved && saved.queueKey === defaultKey && saved.sessions) {
        return saved.sessions;
      }
      return createFreshRoundMap();
    }
  );
  const [showSummary, setShowSummary] = useState<boolean>(false);
  const [roundRetryIds, setRoundRetryIds] = useState<string[] | null>(null);
  const [logsOpen, setLogsOpen] = useState<boolean>(false);

  const [currentIdx, setCurrentIdx] = useState<number>(() => {
    const initBanks = [BUILTIN_MARX_BANK, ...loadCustomBanks()];
    const bankId = loadActiveBankId(BUILTIN_MARX_BANK.id);
    const bank = initBanks.find((b) => b.id === bankId) || BUILTIN_MARX_BANK;
    const allProg = loadAllProgress();
    return findInitialIndex(bank, allProg[bank.id]);
  });

  const [noteOpen, setNoteOpen] = useState<boolean>(false);
  const [navOpen, setNavOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const autoNextTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const banks = useMemo(() => [BUILTIN_MARX_BANK, ...customBanks], [customBanks]);
  const activeBank = useMemo(
    () => banks.find((b) => b.id === activeBankId) || BUILTIN_MARX_BANK,
    [banks, activeBankId]
  );

  const progress = useMemo<BankProgress>(
    () => progressByBank[activeBank.id] || createEmptyProgress(),
    [progressByBank, activeBank.id]
  );

  const roundLogs = useMemo<RoundLogEntry[]>(
    () => progress.roundLogs || [],
    [progress.roundLogs]
  );

  const memoryOverview = useMemo(
    () => computeMemoryOverview(activeBank.questions, progress.memory, clockNow, progress.wrongIds),
    [activeBank.questions, progress.memory, progress.wrongIds, clockNow]
  );

  const activeSessionKey: 'practice' | 'flashcard' =
    studyMode === 'flashcard' ? 'flashcard' : 'practice';
  const roundSession = roundSessions[activeSessionKey];

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.body.dataset.theme = settings.theme;
    const isModalOpen = navOpen || settingsOpen || logsOpen;
    const themeColorMap: Record<string, { base: string; modal: string }> = {
      slate: { base: '#e4eaf1', modal: '#acb4c0' },
      pearl: { base: '#f0f2f5', modal: '#b4b9c2' },
      graphite: { base: '#0e1014', modal: '#060709' },
      obsidian: { base: '#07080a', modal: '#030405' },
    };
    const palette = themeColorMap[settings.theme] || themeColorMap.slate;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isModalOpen ? palette.modal : palette.base);
    }
  }, [settings.theme, navOpen, settingsOpen, logsOpen]);

  useEffect(() => {
    const id = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);
  useEffect(() => {
    saveAllProgress(progressByBank);
  }, [progressByBank]);
  useEffect(() => {
    saveCustomBanks(customBanks);
  }, [customBanks]);
  useEffect(() => {
    saveActiveBankId(activeBankId);
  }, [activeBankId]);

  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const updateCurrentProgress = useCallback(
    (updater: (prev: BankProgress) => BankProgress) => {
      setProgressByBank((all) => {
        const cur = all[activeBank.id] || createEmptyProgress();
        return { ...all, [activeBank.id]: updater(cur) };
      });
    },
    [activeBank.id]
  );

  const isDefaultSequentialQueue =
    !roundRetryIds &&
    scope === 'all' &&
    chapterFilter === '全部章节' &&
    typeFilter === 'all' &&
    !searchQuery &&
    orderMode === 'sequential';

  const questionMap = useMemo(
    () => new Map(activeBank.questions.map((q) => [q.id, q])),
    [activeBank.questions]
  );

  const filteredQuestions = useMemo<Question[]>(() => {
    if (roundRetryIds && roundRetryIds.length > 0) {
      const retryList = roundRetryIds
        .map((id) => questionMap.get(id))
        .filter((q): q is Question => Boolean(q));
      return orderMode === 'random' ? seededShuffle(retryList, shuffleSeed) : retryList;
    }

    if (scope === 'smart') {
      return smartQueue
        .map((entry) => questionMap.get(entry.qid))
        .filter((q): q is Question => Boolean(q));
    }

    const wrongSet = new Set(
      scope === 'wrong' && scopeSnapshotIds ? scopeSnapshotIds : progress.wrongIds
    );
    const starSet = new Set(
      scope === 'starred' && scopeSnapshotIds ? scopeSnapshotIds : progress.starredIds
    );

    const list = filterBaseQuestions(
      activeBank.questions,
      chapterFilter,
      typeFilter,
      searchQuery
    ).filter((q) => {
      if (scope === 'wrong' && !wrongSet.has(q.id)) return false;
      if (scope === 'starred' && !starSet.has(q.id)) return false;
      return true;
    });

    return orderMode === 'random' ? seededShuffle(list, shuffleSeed) : list;
  }, [
    roundRetryIds,
    questionMap,
    orderMode,
    shuffleSeed,
    scope,
    smartQueue,
    scopeSnapshotIds,
    progress.wrongIds,
    progress.starredIds,
    activeBank.questions,
    chapterFilter,
    typeFilter,
    searchQuery,
  ]);

  const safeIndex =
    filteredQuestions.length === 0 ? 0 : Math.min(currentIdx, filteredQuestions.length - 1);
  const currentQuestion: Question | undefined = filteredQuestions[safeIndex];
  const currentSmartEntry: SmartQueueEntry | undefined =
    scope === 'smart' && !roundRetryIds ? smartQueue[safeIndex] : undefined;
  const inSmartSession = Boolean(scope === 'smart' && !roundRetryIds);
  const isLastQuestion =
    filteredQuestions.length > 0 && safeIndex === filteredQuestions.length - 1;

  const currentPracticeRecord: AnswerRecord | undefined = useMemo(() => {
    if (!currentQuestion) return undefined;
    if (inSmartSession && currentSmartEntry) {
      return smartSlotAnswers[`${currentQuestion.id}#${currentSmartEntry.attempt}`];
    }
    return progress.answers[currentQuestion.id];
  }, [currentQuestion, currentSmartEntry, inSmartSession, progress.answers, smartSlotAnswers]);

  const persistSequentialBreakpoint = useCallback(
    (q: Question | undefined) => {
      if (!isDefaultSequentialQueue || !q) return;
      if (progress.lastQuestionId === q.id) return;
      updateCurrentProgress((prev) => ({ ...prev, lastQuestionId: q.id }));
    },
    [isDefaultSequentialQueue, progress.lastQuestionId, updateCurrentProgress]
  );

  const resetQueueSession = useCallback((nextIdx = 0) => {
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    setShowSummary(false);
    setNoteOpen(false);
    setSmartSlotAnswers({});
    setRoundSessions(createFreshRoundMap());
    setCurrentIdx(nextIdx);
  }, []);

  const rebuildSmartQueueFor = useCallback(
    (opts: {
      bank: QuestionBank;
      prog: BankProgress;
      chapter: string;
      type: 'all' | QuestionType;
      search: string;
      order: OrderMode;
      seed: number;
      dailyNewLimit: number;
      now: number;
    }) => {
      const candidates = filterBaseQuestions(
        opts.bank.questions,
        opts.chapter,
        opts.type,
        opts.search
      );
      let entries = buildSmartQueue(
        candidates,
        opts.prog.memory,
        opts.dailyNewLimit,
        opts.now,
        opts.prog.wrongIds
      );
      if (opts.order === 'random' && entries.length > 1) {
        entries = seededShuffle(entries, opts.seed);
      }
      setSmartQueue(entries);
      setSmartSlotAnswers({});
      return entries;
    },
    []
  );

  const roundDoneCount = useMemo(() => {
    const seen = new Set<string>();
    let count = 0;
    for (const q of filteredQuestions) {
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      if (roundSession.results[q.id]) count += 1;
    }
    return count;
  }, [filteredQuestions, roundSession.results]);

  const nextChapterName = useMemo(() => {
    if (roundRetryIds || chapterFilter === '全部章节') return null;
    const idx = activeBank.chapters.findIndex((c) => c.name === chapterFilter);
    if (idx >= 0 && idx < activeBank.chapters.length - 1) {
      return activeBank.chapters[idx + 1].name;
    }
    return null;
  }, [activeBank.chapters, chapterFilter, roundRetryIds]);

  const roundTitle = useMemo(() => {
    if (roundRetryIds) return '本轮错题重练';
    const parts: string[] = [];
    if (scope === 'smart') {
      parts.push(chapterFilter === '全部章节' ? '智能记忆' : `智能记忆 · ${chapterFilter}`);
    } else if (scope === 'wrong') {
      parts.push('错题本');
    } else if (scope === 'starred') {
      parts.push('收藏夹');
    } else {
      parts.push(chapterFilter === '全部章节' ? activeBank.shortName : chapterFilter);
    }
    if (typeFilter !== 'all') {
      parts.push(TYPE_SHORT_LABEL[typeFilter]);
    }
    if (orderMode === 'random') parts.push('乱序');
    return parts.join(' · ');
  }, [activeBank.shortName, chapterFilter, orderMode, roundRetryIds, scope, typeFilter]);

  const topBarLabel = useMemo(() => {
    if (roundRetryIds) return '本轮错题重练';
    const parts: string[] = [];
    if (scope === 'smart') {
      parts.push(chapterFilter === '全部章节' ? '智能记忆' : `记忆 · ${chapterFilter}`);
    } else if (scope === 'wrong') {
      parts.push('错题本');
    } else if (scope === 'starred') {
      parts.push('收藏夹');
    } else {
      parts.push(chapterFilter === '全部章节' ? activeBank.shortName : chapterFilter);
    }
    if (typeFilter !== 'all') parts.push(TYPE_SHORT_LABEL[typeFilter]);
    if (searchQuery.trim()) parts.push(`搜「${searchQuery.trim().slice(0, 6)}」`);
    return parts.join(' · ');
  }, [activeBank.shortName, chapterFilter, roundRetryIds, scope, searchQuery, typeFilter]);

  const queueKey = useMemo(
    () =>
      [
        activeBank.id,
        scope,
        chapterFilter,
        typeFilter,
        orderMode,
        searchQuery.trim(),
        roundRetryIds ? roundRetryIds.join(',') : '',
      ].join('|'),
    [activeBank.id, scope, chapterFilter, typeFilter, orderMode, searchQuery, roundRetryIds]
  );

  // Persist active round sessions so refreshing mid-round keeps progress intact
  useEffect(() => {
    const hasPractice = Object.keys(roundSessions.practice.results).length > 0;
    const hasFlashcard = Object.keys(roundSessions.flashcard.results).length > 0;
    updateCurrentProgress((prev) => {
      if (!hasPractice && !hasFlashcard) {
        if (!prev.activeRounds) return prev;
        return { ...prev, activeRounds: null };
      }
      return {
        ...prev,
        activeRounds: { queueKey, sessions: roundSessions },
      };
    });
  }, [queueKey, roundSessions, updateCurrentProgress]);

  const archiveRoundToLogs = useCallback(
    (sessionSnapshot: RoundSession, mode: 'practice' | 'flashcard'): RoundSession => {
      const seen = new Set<string>();
      const uniqueQs: Question[] = [];
      for (const q of filteredQuestions) {
        if (seen.has(q.id)) continue;
        seen.add(q.id);
        uniqueQs.push(q);
      }

      const now = sessionSnapshot.finishedAt || Date.now();
      let doneCount = 0;
      let goodCount = 0;
      const wrongItems: Array<{ questionId: string; selected?: string; outcome?: RoundSession['results'][string]['outcome'] }> = [];

      for (const q of uniqueQs) {
        const res = sessionSnapshot.results[q.id];
        if (!res) continue;
        doneCount += 1;
        const isGood = res.outcome === 'correct' || res.outcome === 'mastered';
        if (isGood) {
          goodCount += 1;
        } else {
          wrongItems.push({ questionId: q.id, selected: res.selected, outcome: res.outcome });
        }
      }

      if (doneCount === 0) return sessionSnapshot;

      const logId =
        sessionSnapshot.archivedLogId ||
        `log-${now}-${Math.random().toString(36).slice(2, 7)}`;
      const updatedSession: RoundSession = {
        ...sessionSnapshot,
        finishedAt: now,
        archivedLogId: logId,
      };
      const accuracy = Math.round((goodCount / doneCount) * 100);
      const elapsedMs = Math.max(1000, now - sessionSnapshot.startedAt);

      updateCurrentProgress((prev) => {
        const prevLogs = prev.roundLogs || [];
        const existingIdx = prevLogs.findIndex((l) => l.id === logId);
        let nextLogs: RoundLogEntry[];

        if (existingIdx >= 0) {
          const existing = prevLogs[existingIdx];
          const updatedEntry: RoundLogEntry = {
            ...existing,
            finishedAt: now,
            elapsedMs,
            totalInRound: uniqueQs.length,
            doneCount,
            goodCount,
            wrongCount: wrongItems.length,
            accuracy,
            wrongItems,
          };
          nextLogs = [...prevLogs];
          nextLogs[existingIdx] = updatedEntry;
        } else {
          const nextRoundNumber =
            prevLogs.reduce((max, item) => Math.max(max, item.roundNumber), 0) + 1;
          const newEntry: RoundLogEntry = {
            id: logId,
            roundNumber: nextRoundNumber,
            title: roundTitle,
            studyMode: mode,
            startedAt: sessionSnapshot.startedAt,
            finishedAt: now,
            elapsedMs,
            totalInRound: uniqueQs.length,
            doneCount,
            goodCount,
            wrongCount: wrongItems.length,
            accuracy,
            wrongItems,
          };
          nextLogs = [newEntry, ...prevLogs].slice(0, MAX_LOGS_PER_BANK);
        }

        return {
          ...prev,
          roundLogs: nextLogs,
        };
      });

      return updatedSession;
    },
    [filteredQuestions, roundTitle, updateCurrentProgress]
  );

  const openRoundSummary = useCallback(() => {
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    setNoteOpen(false);
    const now = Date.now();
    setClockNow(now);
    const archived = archiveRoundToLogs(
      { ...roundSessions[activeSessionKey], finishedAt: now },
      activeSessionKey
    );
    setRoundSessions((prev) => ({
      ...prev,
      [activeSessionKey]: archived,
    }));
    setShowSummary(true);
  }, [activeSessionKey, archiveRoundToLogs, roundSessions]);

  const goToIndex = useCallback(
    (idx: number) => {
      if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
      setNoteOpen(false);
      const clamped = Math.max(0, Math.min(Math.max(0, filteredQuestions.length - 1), idx));
      setCurrentIdx(clamped);
      persistSequentialBreakpoint(filteredQuestions[clamped]);
    },
    [filteredQuestions, persistSequentialBreakpoint]
  );

  const goPrev = useCallback(() => {
    goToIndex(safeIndex - 1);
  }, [goToIndex, safeIndex]);

  const goNext = useCallback(() => {
    goToIndex(safeIndex + 1);
  }, [goToIndex, safeIndex]);

  const handleSelectAnswer = useCallback(
    (selected: string, correct: boolean, ungraded = false) => {
      if (!currentQuestion) return;
      const qid = currentQuestion.id;
      const now = Date.now();
      setClockNow(now);

      const ansRec: AnswerRecord = {
        selected,
        correct,
        updatedAt: now,
        ...(ungraded ? { ungraded: true } : {}),
      };

      if (inSmartSession && currentSmartEntry) {
        const slotKey = `${qid}#${currentSmartEntry.attempt}`;
        setSmartSlotAnswers((prev) => ({ ...prev, [slotKey]: ansRec }));
      }

      const nextPracticeSession: RoundSession | null = !ungraded
        ? {
            ...roundSessions.practice,
            results: {
              ...roundSessions.practice.results,
              [qid]: {
                questionId: qid,
                outcome: correct ? 'correct' : 'wrong',
                selected,
                at: now,
              },
            },
          }
        : null;

      if (nextPracticeSession) {
        setRoundSessions((prev) => ({
          ...prev,
          practice: nextPracticeSession,
        }));
      }

      updateCurrentProgress((prev) => {
        const wrongSet = new Set(prev.wrongIds);
        const masteredSet = new Set(prev.masteredIds);
        const nextMemory = { ...(prev.memory || {}) };
        if (!ungraded) {
          nextMemory[qid] = scheduleReview(
            nextMemory[qid],
            correct ? 'good' : 'again',
            settings.memoryPace,
            now
          );
          if (!correct) {
            wrongSet.add(qid);
            masteredSet.delete(qid);
          } else {
            if (settings.removeWrongOnCorrect) wrongSet.delete(qid);
            masteredSet.add(qid);
          }
        }
        return {
          ...prev,
          answers: { ...prev.answers, [qid]: ansRec },
          wrongIds: Array.from(wrongSet),
          masteredIds: Array.from(masteredSet),
          memory: nextMemory,
        };
      });

      // Rolling re-queue on wrong answers inside Smart Memory scope
      if (!ungraded && !correct && inSmartSession) {
        const { nextQueue, queued, offset } = enqueueRelearnCard(smartQueue, safeIndex, qid, 'again');
        if (queued) {
          setSmartQueue(nextQueue);
          showToast(`答错了 · 本轮 ${offset} 题后自动回炉巩固`);
        }
      }

      if (!ungraded && correct && settings.autoNextOnCorrect) {
        if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
        const nextIdx = safeIndex + 1;
        const nextQ = filteredQuestions[nextIdx];
        const isFinal = safeIndex >= filteredQuestions.length - 1;
        autoNextTimerRef.current = window.setTimeout(() => {
          setNoteOpen(false);
          if (isFinal) {
            const archived = nextPracticeSession
              ? archiveRoundToLogs({ ...nextPracticeSession, finishedAt: Date.now() }, 'practice')
              : null;
            setRoundSessions((prev) => ({
              ...prev,
              practice: archived || { ...prev.practice, finishedAt: Date.now() },
            }));
            setShowSummary(true);
          } else {
            setCurrentIdx(nextIdx);
            persistSequentialBreakpoint(nextQ);
          }
        }, 520);
      }
    },
    [
      archiveRoundToLogs,
      currentQuestion,
      currentSmartEntry,
      filteredQuestions,
      inSmartSession,
      persistSequentialBreakpoint,
      roundSessions.practice,
      safeIndex,
      settings.autoNextOnCorrect,
      settings.memoryPace,
      settings.removeWrongOnCorrect,
      showToast,
      smartQueue,
      updateCurrentProgress,
    ]
  );

  const handleMarkPracticeHard = useCallback(() => {
    if (!currentQuestion) return;
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    const qid = currentQuestion.id;
    const now = Date.now();
    setClockNow(now);

    const nextMem = scheduleReview(progress.memory?.[qid], 'hard', settings.memoryPace, now);
    updateCurrentProgress((prev) => ({
      ...prev,
      masteredIds: prev.masteredIds.filter((id) => id !== qid),
      memory: { ...(prev.memory || {}), [qid]: nextMem },
    }));

    setRoundSessions((prev) => {
      const existing = prev.practice.results[qid];
      return {
        ...prev,
        practice: {
          ...prev.practice,
          results: {
            ...prev.practice.results,
            [qid]: {
              questionId: qid,
              outcome: 'hard',
              selected: existing?.selected,
              at: now,
            },
          },
        },
      };
    });

    if (inSmartSession) {
      const { nextQueue, queued, offset } = enqueueRelearnCard(smartQueue, safeIndex, qid, 'hard');
      if (queued) {
        setSmartQueue(nextQueue);
        showToast(`已标为模糊 · ${offset} 题后将再次巩固`);
        return;
      }
    }
    showToast(`已标为模糊 · 下次复习调整为 ${formatIntervalHours(nextMem.stability)}`);
  }, [
    currentQuestion,
    inSmartSession,
    progress.memory,
    safeIndex,
    settings.memoryPace,
    showToast,
    smartQueue,
    updateCurrentProgress,
  ]);

  const handleResetAnswer = useCallback(() => {
    if (!currentQuestion) return;
    const qid = currentQuestion.id;
    if (inSmartSession && currentSmartEntry) {
      const slotKey = `${qid}#${currentSmartEntry.attempt}`;
      setSmartSlotAnswers((prev) => {
        const next = { ...prev };
        delete next[slotKey];
        return next;
      });
    }
    setRoundSessions((prev) => {
      const nextResults = { ...prev.practice.results };
      delete nextResults[qid];
      return {
        ...prev,
        practice: { ...prev.practice, results: nextResults },
      };
    });
    updateCurrentProgress((prev) => {
      const nextAnswers = { ...prev.answers };
      delete nextAnswers[qid];
      return { ...prev, answers: nextAnswers };
    });
  }, [currentQuestion, currentSmartEntry, inSmartSession, updateCurrentProgress]);

  const handleToggleStarById = useCallback(
    (qid: string) => {
      updateCurrentProgress((prev) => {
        const exists = prev.starredIds.includes(qid);
        const starredIds = exists
          ? prev.starredIds.filter((id) => id !== qid)
          : [...prev.starredIds, qid];
        return { ...prev, starredIds };
      });
    },
    [updateCurrentProgress]
  );

  const handleToggleStar = useCallback(() => {
    if (!currentQuestion) return;
    handleToggleStarById(currentQuestion.id);
  }, [currentQuestion, handleToggleStarById]);

  const handleUpdateNote = useCallback(
    (val: string) => {
      if (!currentQuestion) return;
      const qid = currentQuestion.id;
      updateCurrentProgress((prev) => {
        const nextNotes = { ...prev.notes };
        if (val.trim()) nextNotes[qid] = val;
        else delete nextNotes[qid];
        return { ...prev, notes: nextNotes };
      });
    },
    [currentQuestion, updateCurrentProgress]
  );

  const handleFlashcardRate = useCallback(
    (rating: RecallRating) => {
      if (!currentQuestion) return;
      const qid = currentQuestion.id;
      const now = Date.now();
      setClockNow(now);

      const nextMem = scheduleReview(progress.memory?.[qid], rating, settings.memoryPace, now);

      let nextTotal = filteredQuestions.length;
      let relearnQueued = false;
      let relearnOffset = 0;

      if (inSmartSession && (rating === 'again' || rating === 'hard')) {
        const res = enqueueRelearnCard(smartQueue, safeIndex, qid, rating);
        if (res.queued) {
          setSmartQueue(res.nextQueue);
          nextTotal = res.nextQueue.length;
          relearnQueued = true;
          relearnOffset = res.offset;
        }
      }

      const isFinalCard = safeIndex >= nextTotal - 1;
      const outcome = rating === 'good' ? 'mastered' : rating === 'hard' ? 'hard' : 'review';

      const nextFlashcardSession: RoundSession = {
        ...roundSessions.flashcard,
        finishedAt: isFinalCard ? now : roundSessions.flashcard.finishedAt,
        results: {
          ...roundSessions.flashcard.results,
          [qid]: { questionId: qid, outcome, at: now },
        },
      };

      const finalFlashcardSession = isFinalCard
        ? archiveRoundToLogs(nextFlashcardSession, 'flashcard')
        : nextFlashcardSession;

      setRoundSessions((prev) => ({
        ...prev,
        flashcard: finalFlashcardSession,
      }));

      updateCurrentProgress((prev) => {
        const wrongSet = new Set(prev.wrongIds);
        const masteredSet = new Set(prev.masteredIds);
        if (rating === 'again') {
          wrongSet.add(qid);
          masteredSet.delete(qid);
        } else if (rating === 'hard') {
          masteredSet.delete(qid);
        } else {
          masteredSet.add(qid);
          if (settings.removeWrongOnCorrect) wrongSet.delete(qid);
        }
        return {
          ...prev,
          wrongIds: Array.from(wrongSet),
          masteredIds: Array.from(masteredSet),
          memory: { ...(prev.memory || {}), [qid]: nextMem },
        };
      });

      setNoteOpen(false);
      if (isFinalCard) {
        setShowSummary(true);
      } else {
        const nextIdx = Math.min(nextTotal - 1, safeIndex + 1);
        setCurrentIdx(nextIdx);
        persistSequentialBreakpoint(filteredQuestions[nextIdx]);
        if (rating === 'again') {
          showToast(
            relearnQueued
              ? `没记住 · ${relearnOffset} 题后自动回炉巩固`
              : '已加入错题本，稍后重点复习'
          );
        } else if (rating === 'hard') {
          showToast(
            relearnQueued
              ? `有点模糊 · ${relearnOffset} 题后将再次巩固`
              : `已标为模糊 · ${formatIntervalHours(nextMem.stability)}复习`
          );
        } else {
          showToast(`已牢记 ✓ · 下次复习 ${formatIntervalHours(nextMem.stability)}`);
        }
      }
    },
    [
      archiveRoundToLogs,
      currentQuestion,
      filteredQuestions,
      inSmartSession,
      persistSequentialBreakpoint,
      progress.memory,
      roundSessions.flashcard,
      safeIndex,
      settings.memoryPace,
      settings.removeWrongOnCorrect,
      showToast,
      smartQueue,
      updateCurrentProgress,
    ]
  );

  const handleRetryRoundWrong = useCallback(
    (wrongIds: string[], targetMode?: 'practice' | 'flashcard') => {
      if (wrongIds.length === 0) return;
      if (targetMode) setStudyMode(targetMode);
      updateCurrentProgress((prev) => {
        const nextAnswers = { ...prev.answers };
        for (const id of wrongIds) delete nextAnswers[id];
        return { ...prev, answers: nextAnswers };
      });
      setRoundRetryIds(wrongIds);
      setScopeSnapshotIds(null);
      resetQueueSession(0);
      showToast(`已开启本轮错题/模糊题重练（共 ${wrongIds.length} 题）`);
    },
    [resetQueueSession, showToast, updateCurrentProgress]
  );

  const handleDeleteLog = useCallback(
    (logId: string) => {
      updateCurrentProgress((prev) => ({
        ...prev,
        roundLogs: (prev.roundLogs || []).filter((l) => l.id !== logId),
      }));
      showToast('已删除该条刷题日志');
    },
    [showToast, updateCurrentProgress]
  );

  const handleClearLogs = useCallback(() => {
    updateCurrentProgress((prev) => ({ ...prev, roundLogs: [] }));
    showToast('已清空当前题库的刷题日志');
  }, [showToast, updateCurrentProgress]);

  const handleRestartRound = useCallback(() => {
    const now = Date.now();
    setClockNow(now);
    const idsInRound = Array.from(new Set(filteredQuestions.map((q) => q.id)));
    if (studyMode === 'practice') {
      updateCurrentProgress((prev) => {
        const nextAnswers = { ...prev.answers };
        for (const id of idsInRound) delete nextAnswers[id];
        return { ...prev, answers: nextAnswers };
      });
    }
    if (scope === 'smart' && !roundRetryIds) {
      rebuildSmartQueueFor({
        bank: activeBank,
        prog: progress,
        chapter: chapterFilter,
        type: typeFilter,
        search: searchQuery,
        order: orderMode,
        seed: shuffleSeed,
        dailyNewLimit: settings.dailyNewLimit,
        now,
      });
    } else if (scope === 'wrong') {
      setScopeSnapshotIds([...progress.wrongIds]);
    } else if (scope === 'starred') {
      setScopeSnapshotIds([...progress.starredIds]);
    }
    resetQueueSession(0);
    showToast('已开启新一轮练习');
  }, [
    activeBank,
    chapterFilter,
    filteredQuestions,
    orderMode,
    progress,
    rebuildSmartQueueFor,
    resetQueueSession,
    roundRetryIds,
    scope,
    searchQuery,
    settings.dailyNewLimit,
    showToast,
    shuffleSeed,
    studyMode,
    typeFilter,
    updateCurrentProgress,
  ]);

  const handleStartEarlyReview = useCallback(() => {
    const now = Date.now();
    setClockNow(now);
    const candidates = filterBaseQuestions(
      activeBank.questions,
      chapterFilter,
      typeFilter,
      searchQuery
    );
    const entries = buildEarlyReviewQueue(
      candidates,
      progress.memory,
      settings.dailyNewLimit,
      now
    );
    if (entries.length === 0) {
      showToast('当前筛选范围内暂无可提前复习的已学题目');
      return;
    }
    setSmartQueue(entries);
    resetQueueSession(0);
    showToast(`已载入最易忘的 ${entries.length} 题进行提前巩固`);
  }, [
    activeBank.questions,
    chapterFilter,
    progress.memory,
    resetQueueSession,
    searchQuery,
    settings.dailyNewLimit,
    showToast,
    typeFilter,
  ]);

  const handleNextChapter = useCallback(() => {
    if (!nextChapterName) return;
    const now = Date.now();
    setClockNow(now);
    setRoundRetryIds(null);
    setChapterFilter(nextChapterName);
    if (scope === 'smart') {
      rebuildSmartQueueFor({
        bank: activeBank,
        prog: progress,
        chapter: nextChapterName,
        type: typeFilter,
        search: searchQuery,
        order: orderMode,
        seed: shuffleSeed,
        dailyNewLimit: settings.dailyNewLimit,
        now,
      });
    }
    resetQueueSession(0);
    showToast(`已切换到 ${nextChapterName}`);
  }, [
    activeBank,
    nextChapterName,
    orderMode,
    progress,
    rebuildSmartQueueFor,
    resetQueueSession,
    scope,
    searchQuery,
    settings.dailyNewLimit,
    showToast,
    shuffleSeed,
    typeFilter,
  ]);

  const handleJumpFromSummary = useCallback(
    (questionId: string) => {
      const idx = filteredQuestions.findIndex((q) => q.id === questionId);
      if (idx >= 0) {
        setCurrentIdx(idx);
        persistSequentialBreakpoint(filteredQuestions[idx]);
      }
      setShowSummary(false);
    },
    [filteredQuestions, persistSequentialBreakpoint]
  );

  // Close open modals on Escape
  useEffect(() => {
    if (!navOpen && !settingsOpen && !logsOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (logsOpen) setLogsOpen(false);
        else if (navOpen) setNavOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [navOpen, settingsOpen, logsOpen]);

  // Global keyboard shortcuts
  useEffect(() => {
    if (navOpen || settingsOpen || logsOpen || showSummary) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        handleToggleStar();
        return;
      }
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setNoteOpen((o) => !o);
        return;
      }
      if (studyMode === 'flashcard') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLastQuestion && studyMode === 'practice' && roundDoneCount > 0) {
          openRoundSummary();
        } else {
          goNext();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (studyMode === 'practice' && currentQuestion && !currentPracticeRecord) {
        if (currentQuestion.type === 'multi') return;
        const idxMap: Record<string, number> = {
          '1': 0, '2': 1, '3': 2, '4': 3, '5': 4,
          a: 0, b: 1, c: 2, d: 3, e: 4,
          A: 0, B: 1, C: 2, D: 3, E: 4,
        };
        if (e.key in idxMap) {
          const displayOpts = getDisplayOptions(currentQuestion, settings.shuffleOptions);
          const item = displayOpts[idxMap[e.key]];
          if (item) {
            if (!currentQuestion.answer) {
              handleSelectAnswer(item.option.key, false, true);
            } else {
              handleSelectAnswer(item.option.key, item.option.key === currentQuestion.answer, false);
            }
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentPracticeRecord,
    currentQuestion,
    goNext,
    goPrev,
    handleSelectAnswer,
    handleToggleStar,
    isLastQuestion,
    logsOpen,
    navOpen,
    openRoundSummary,
    roundDoneCount,
    settings.shuffleOptions,
    settingsOpen,
    showSummary,
    studyMode,
  ]);

  const applyScope = (nextScope: ScopeFilter, resetSubFilters = false) => {
    const now = Date.now();
    setClockNow(now);
    setRoundRetryIds(null);
    setScope(nextScope);

    const nextChapter = resetSubFilters ? '全部章节' : chapterFilter;
    const nextType = resetSubFilters ? 'all' : typeFilter;
    if (resetSubFilters) {
      setChapterFilter('全部章节');
      setTypeFilter('all');
    }

    if (nextScope === 'smart') {
      setScopeSnapshotIds(null);
      const entries = rebuildSmartQueueFor({
        bank: activeBank,
        prog: progress,
        chapter: nextChapter,
        type: nextType,
        search: searchQuery,
        order: orderMode,
        seed: shuffleSeed,
        dailyNewLimit: settings.dailyNewLimit,
        now,
      });
      resetQueueSession(0);
      const dueCnt = entries.filter((e) => e.source === 'due').length;
      const newCnt = entries.filter((e) => e.source === 'new').length;
      if (entries.length > 0) {
        showToast(`智能记忆已就绪：待复习 ${dueCnt} 题 · 新学 ${newCnt} 题`);
      }
      return;
    }

    if (nextScope === 'wrong') {
      setScopeSnapshotIds([...progress.wrongIds]);
    } else if (nextScope === 'starred') {
      setScopeSnapshotIds([...progress.starredIds]);
    } else {
      setScopeSnapshotIds(null);
    }

    const willBeDefaultSeq =
      nextScope === 'all' &&
      nextChapter === '全部章节' &&
      nextType === 'all' &&
      !searchQuery &&
      orderMode === 'sequential';
    resetQueueSession(willBeDefaultSeq ? findInitialIndex(activeBank, progress) : 0);
  };

  const applyOrderMode = (nextOrder: OrderMode) => {
    const now = Date.now();
    setClockNow(now);
    const nextSeed = nextOrder === 'random' ? now : shuffleSeed;
    if (nextOrder === 'random') setShuffleSeed(nextSeed);
    setOrderMode(nextOrder);

    if (scope === 'smart' && !roundRetryIds) {
      rebuildSmartQueueFor({
        bank: activeBank,
        prog: progress,
        chapter: chapterFilter,
        type: typeFilter,
        search: searchQuery,
        order: nextOrder,
        seed: nextSeed,
        dailyNewLimit: settings.dailyNewLimit,
        now,
      });
      resetQueueSession(0);
      showToast(nextOrder === 'random' ? '已切换随机乱序出题' : '已恢复智能曲线优先排序');
      return;
    }

    if (nextOrder === 'random') {
      resetQueueSession(0);
      showToast('已切换随机乱序出题');
    } else {
      const willBeDefaultSeq =
        !roundRetryIds &&
        scope === 'all' &&
        chapterFilter === '全部章节' &&
        typeFilter === 'all' &&
        !searchQuery;
      resetQueueSession(willBeDefaultSeq ? findInitialIndex(activeBank, progress) : 0);
      showToast('已恢复按题库顺序出题');
    }
  };

  const handleToggleOrder = () => {
    applyOrderMode(orderMode === 'sequential' ? 'random' : 'sequential');
  };

  const handleToggleSmartScope = () => {
    if (scope === 'smart') {
      applyScope('all', false);
    } else {
      applyScope('smart', false);
    }
  };

  const handleToggleWrongScope = () => {
    if (scope === 'wrong') {
      applyScope('all', false);
    } else {
      applyScope('wrong', true);
    }
  };

  const handleUpdateSettings = (patch: Partial<AppSettings>): boolean => {
    const next = { ...settings, ...patch };
    if (!saveSettings(next)) {
      showToast('浏览器本地存储空间不足，该设置未能保存（建议清除或更换更小壁纸）');
      return false;
    }
    setSettings(next);
    if (patch.dailyNewLimit !== undefined && scope === 'smart' && !roundRetryIds) {
      const now = Date.now();
      setClockNow(now);
      rebuildSmartQueueFor({
        bank: activeBank,
        prog: progress,
        chapter: chapterFilter,
        type: typeFilter,
        search: searchQuery,
        order: orderMode,
        seed: shuffleSeed,
        dailyNewLimit: next.dailyNewLimit,
        now,
      });
      resetQueueSession(0);
    }
    return true;
  };

  const handleImportBackup = async (file: File) => {
    try {
      const payload = parseBackupJson(await file.text());
      const nextBanks = [BUILTIN_MARX_BANK, ...payload.customBanks];
      const nextBank = nextBanks.find((b) => b.id === payload.activeBankId) || BUILTIN_MARX_BANK;
      setSettings(payload.settings);
      setProgressByBank(payload.progressByBank);
      setCustomBanks(payload.customBanks);
      setActiveBankId(payload.activeBankId);
      setRoundRetryIds(null);
      setScope('all');
      setScopeSnapshotIds(null);
      setSmartQueue([]);
      setChapterFilter('全部章节');
      setTypeFilter('all');
      setSearchQuery('');
      setOrderMode('sequential');
      resetQueueSession(findInitialIndex(nextBank, payload.progressByBank[nextBank.id]));
      showToast('已恢复备份进度与笔记');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '恢复备份失败');
    }
  };

  const handleResetProgress = () => {
    const empty = createEmptyProgress();
    updateCurrentProgress(() => empty);
    setRoundRetryIds(null);
    if (scope === 'smart') {
      const now = Date.now();
      setClockNow(now);
      rebuildSmartQueueFor({
        bank: activeBank,
        prog: empty,
        chapter: chapterFilter,
        type: typeFilter,
        search: searchQuery,
        order: orderMode,
        seed: shuffleSeed,
        dailyNewLimit: settings.dailyNewLimit,
        now,
      });
    } else if (scope === 'wrong' || scope === 'starred') {
      setScopeSnapshotIds([]);
    }
    resetQueueSession(0);
    showToast('已清空当前题库的答题记录、错题本与记忆曲线');
  };

  const archivedRoundNumber = useMemo(() => {
    if (!roundSession.archivedLogId) return null;
    const found = roundLogs.find((l) => l.id === roundSession.archivedLogId);
    return found ? found.roundNumber : null;
  }, [roundLogs, roundSession.archivedLogId]);

  const isDarkTheme = settings.theme === 'graphite' || settings.theme === 'obsidian';
  const beamFill = isDarkTheme ? 'url(#appBeamDark)' : 'url(#appBeamLight)';

  return (
    <>
      {/* Atmospheric Wallpaper Layer */}
      <div
        className={`wallpaper-layer ${settings.customBg ? '' : `wp-${settings.theme}`}`}
        style={settings.customBg ? { backgroundImage: `url(${settings.customBg})` } : undefined}
      />

      {/* Subtle Monochrome Architectural Light Beams */}
      {!settings.customBg && (
        <svg
          className="arch-beams"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="appBeamLight" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
              <stop offset="55%" stopColor="#cfd6e2" stopOpacity="0.36" />
              <stop offset="100%" stopColor="#b4bfd0" stopOpacity="0.16" />
            </linearGradient>
            <linearGradient id="appBeamDark" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
              <stop offset="55%" stopColor="#e5e7eb" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points="150,-40 430,-40 90,940 -190,940" fill={beamFill} />
          <polygon points="620,-40 840,-40 500,940 280,940" fill={beamFill} opacity="0.68" />
          <polygon points="1040,-40 1360,-40 1020,940 700,940" fill={beamFill} opacity="0.52" />
        </svg>
      )}

      {/* Main Layout A Focus Shell */}
      <div className="app-shell">
        <TopBar
          bankShortName={activeBank.shortName}
          chapterLabel={topBarLabel}
          currentIndex={safeIndex}
          totalCount={filteredQuestions.length}
          studyMode={studyMode}
          roundLogsCount={roundLogs.length}
          refractionEnabled={settings.refractionEnabled}
          onChangeMode={(m) => {
            if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
            setStudyMode(m);
            setShowSummary(false);
            setNoteOpen(false);
          }}
          onOpenNavigator={() => setNavOpen(true)}
          onOpenLogs={() => setLogsOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="focus-main">
          {showSummary ? (
            <RoundSummaryCard
              roundTitle={roundTitle}
              studyMode={studyMode}
              questions={filteredQuestions}
              session={roundSession}
              archivedRoundNumber={archivedRoundNumber}
              starredIds={progress.starredIds}
              notes={progress.notes}
              nextChapterName={nextChapterName}
              shuffleOptions={settings.shuffleOptions}
              refractionEnabled={settings.refractionEnabled}
              onRetryRoundWrong={(ids) => handleRetryRoundWrong(ids)}
              onRestartRound={handleRestartRound}
              onNextChapter={handleNextChapter}
              onContinueBack={() => setShowSummary(false)}
              onOpenLogs={() => setLogsOpen(true)}
              onJumpToQuestion={handleJumpFromSummary}
              onToggleStar={handleToggleStarById}
            />
          ) : !currentQuestion ? (
            <GlassSurface
              variant="card"
              radius={30}
              bezel={24}
              refractionEnabled={settings.refractionEnabled}
              className="empty-state"
            >
              <div style={{ fontSize: 16, fontWeight: 600 }}>
                {scope === 'smart'
                  ? '当前记忆任务已全部清空！'
                  : scope === 'wrong'
                    ? '错题本空空如也'
                    : scope === 'starred'
                      ? '收藏夹里还没有题目'
                      : '当前筛选条件下没有匹配的题目'}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                {scope === 'smart'
                  ? memoryOverview.nextDueAt
                    ? `已学题目尚未到遗忘临界点，下一批复习将在 ${formatTimeUntil(memoryOverview.nextDueAt, clockNow)} 到期。`
                    : '当前筛选条件下没有待学或到期题目。'
                  : scope === 'wrong'
                    ? '答错或闪卡左滑「没记住」的题目会自动收录在这里。'
                    : '可以切换回「全部题目」或调整章节/关键词筛选。'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8, justifyContent: 'center' }}>
                {scope === 'smart' && memoryOverview.mastered + memoryOverview.learning > 0 && (
                  <button
                    type="button"
                    className="dock-btn primary"
                    onClick={handleStartEarlyReview}
                  >
                    提前复习最易忘的 {settings.dailyNewLimit} 题
                  </button>
                )}
                <button
                  type="button"
                  className={scope === 'smart' ? 'chip' : 'dock-btn primary'}
                  style={scope === 'smart' ? { height: 38, padding: '0 16px' } : undefined}
                  onClick={() => {
                    setRoundRetryIds(null);
                    setScope('all');
                    setScopeSnapshotIds(null);
                    setChapterFilter('全部章节');
                    setTypeFilter('all');
                    setSearchQuery('');
                    resetQueueSession(
                      orderMode === 'sequential' ? findInitialIndex(activeBank, progress) : 0
                    );
                  }}
                >
                  返回全部题目
                </button>
              </div>
            </GlassSurface>
          ) : studyMode === 'flashcard' ? (
            <FlashcardStage
              key={`${currentQuestion.id}-${currentSmartEntry?.attempt ?? 1}`}
              question={currentQuestion}
              index={safeIndex}
              total={filteredQuestions.length}
              memoryState={progress.memory?.[currentQuestion.id]}
              memoryPace={settings.memoryPace}
              clockNow={clockNow}
              isRelearn={Boolean(currentSmartEntry?.relearn)}
              inSmartScope={inSmartSession}
              shuffleOptions={settings.shuffleOptions}
              shortcutsEnabled={!navOpen && !settingsOpen && !logsOpen && !showSummary}
              refractionEnabled={settings.refractionEnabled}
              noteText={progress.notes[currentQuestion.id] || ''}
              noteOpen={noteOpen}
              onRate={handleFlashcardRate}
              onUpdateNote={handleUpdateNote}
              onToggleNote={() => setNoteOpen((o) => !o)}
            />
          ) : (
            <QuestionCard
              key={inSmartSession && currentSmartEntry ? `${currentQuestion.id}-${currentSmartEntry.attempt}` : 'practice-card'}
              question={currentQuestion}
              index={safeIndex}
              total={filteredQuestions.length}
              scope={scope}
              isRemovedFromWrong={
                scope === 'wrong' && !progress.wrongIds.includes(currentQuestion.id)
              }
              isRelearn={Boolean(currentSmartEntry?.relearn)}
              memoryState={progress.memory?.[currentQuestion.id]}
              clockNow={clockNow}
              memorizeMode={studyMode === 'memorize'}
              shuffleOptions={settings.shuffleOptions}
              refractionEnabled={settings.refractionEnabled}
              record={currentPracticeRecord}
              noteText={progress.notes[currentQuestion.id] || ''}
              noteOpen={noteOpen}
              onSelectAnswer={handleSelectAnswer}
              onResetAnswer={handleResetAnswer}
              onMarkHard={handleMarkPracticeHard}
              onUpdateNote={handleUpdateNote}
              onToggleNote={() => setNoteOpen((o) => !o)}
            />
          )}
        </main>

        {!showSummary && (
          <BottomDock
            studyMode={studyMode}
            scope={scope}
            orderMode={orderMode}
            wrongCount={progress.wrongIds.length}
            smartDueCount={memoryOverview.due}
            roundDoneCount={roundDoneCount}
            isLastQuestion={isLastQuestion}
            isStarred={Boolean(currentQuestion && progress.starredIds.includes(currentQuestion.id))}
            noteOpen={noteOpen}
            hasNote={Boolean(currentQuestion && progress.notes[currentQuestion.id])}
            canPrev={safeIndex > 0}
            canNext={safeIndex < filteredQuestions.length - 1}
            refractionEnabled={settings.refractionEnabled}
            onPrev={goPrev}
            onNext={goNext}
            onFinishRound={openRoundSummary}
            onToggleStar={handleToggleStar}
            onToggleNote={() => setNoteOpen((o) => !o)}
            onToggleSmartScope={handleToggleSmartScope}
            onToggleWrongScope={handleToggleWrongScope}
            onToggleOrder={handleToggleOrder}
          />
        )}
      </div>

      {/* Floating Liquid Glass Navigator Sheet */}
      <NavigatorSheet
        open={navOpen}
        bank={activeBank}
        progress={progress}
        memoryOverview={memoryOverview}
        dailyNewLimit={settings.dailyNewLimit}
        clockNow={clockNow}
        scope={scope}
        chapterFilter={chapterFilter}
        typeFilter={typeFilter}
        orderMode={orderMode}
        searchQuery={searchQuery}
        filteredQuestions={filteredQuestions}
        currentIndex={safeIndex}
        onClose={() => setNavOpen(false)}
        onChangeScope={(s) => applyScope(s, false)}
        onChangeChapter={(ch) => {
          const now = Date.now();
          setClockNow(now);
          setRoundRetryIds(null);
          setChapterFilter(ch);
          if (scope === 'smart') {
            const entries = rebuildSmartQueueFor({
              bank: activeBank,
              prog: progress,
              chapter: ch,
              type: typeFilter,
              search: searchQuery,
              order: orderMode,
              seed: shuffleSeed,
              dailyNewLimit: settings.dailyNewLimit,
              now,
            });
            resetQueueSession(0);
            showToast(
              `已进入 ${ch} · 智能记忆（本轮 ${entries.length} 题，限 ${settings.dailyNewLimit} 新题）`
            );
            return;
          }
          const willBeDefaultSeq =
            scope === 'all' &&
            ch === '全部章节' &&
            typeFilter === 'all' &&
            !searchQuery &&
            orderMode === 'sequential';
          resetQueueSession(willBeDefaultSeq ? findInitialIndex(activeBank, progress) : 0);
          showToast(`已切换到 ${ch}`);
        }}
        onChangeType={(t) => {
          const now = Date.now();
          setClockNow(now);
          setRoundRetryIds(null);
          setTypeFilter(t);
          if (scope === 'smart') {
            rebuildSmartQueueFor({
              bank: activeBank,
              prog: progress,
              chapter: chapterFilter,
              type: t,
              search: searchQuery,
              order: orderMode,
              seed: shuffleSeed,
              dailyNewLimit: settings.dailyNewLimit,
              now,
            });
            resetQueueSession(0);
            return;
          }
          const willBeDefaultSeq =
            scope === 'all' &&
            chapterFilter === '全部章节' &&
            t === 'all' &&
            !searchQuery &&
            orderMode === 'sequential';
          resetQueueSession(willBeDefaultSeq ? findInitialIndex(activeBank, progress) : 0);
        }}
        onChangeOrder={applyOrderMode}
        onChangeSearch={(q) => {
          const now = Date.now();
          setClockNow(now);
          setRoundRetryIds(null);
          setSearchQuery(q);
          if (scope === 'smart') {
            rebuildSmartQueueFor({
              bank: activeBank,
              prog: progress,
              chapter: chapterFilter,
              type: typeFilter,
              search: q,
              order: orderMode,
              seed: shuffleSeed,
              dailyNewLimit: settings.dailyNewLimit,
              now,
            });
            resetQueueSession(0);
            return;
          }
          const willBeDefaultSeq =
            scope === 'all' &&
            chapterFilter === '全部章节' &&
            typeFilter === 'all' &&
            !q &&
            orderMode === 'sequential';
          resetQueueSession(willBeDefaultSeq ? findInitialIndex(activeBank, progress) : 0);
        }}
        onJumpToIndex={(idx) => {
          setShowSummary(false);
          goToIndex(idx);
        }}
      />

      <RoundLogsModal
        open={logsOpen}
        bank={activeBank}
        logs={roundLogs}
        onClose={() => setLogsOpen(false)}
        onRetryWrongFromLog={(ids, mode) => handleRetryRoundWrong(ids, mode)}
        onDeleteLog={handleDeleteLog}
        onClearLogs={handleClearLogs}
      />

      {/* Bank Importer & Settings Modal */}
      <BankAndSettingsModal
        open={settingsOpen}
        banks={banks}
        activeBankId={activeBank.id}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSelectBank={(id) => {
          const nextBank = banks.find((b) => b.id === id) || BUILTIN_MARX_BANK;
          setActiveBankId(id);
          setRoundRetryIds(null);
          setScope('all');
          setScopeSnapshotIds(null);
          setSmartQueue([]);
          setChapterFilter('全部章节');
          setTypeFilter('all');
          setSearchQuery('');
          resetQueueSession(
            orderMode === 'sequential' ? findInitialIndex(nextBank, progressByBank[nextBank.id]) : 0
          );
        }}
        onAddCustomBank={(bank) => {
          const nextCustom = [...customBanks, bank];
          if (!saveCustomBanks(nextCustom)) {
            showToast('题库体积超出本地存储限制，请先删除不需要的自定义题库或壁纸');
            return false;
          }
          setCustomBanks(nextCustom);
          setActiveBankId(bank.id);
          setRoundRetryIds(null);
          setScope('all');
          setScopeSnapshotIds(null);
          setSmartQueue([]);
          setChapterFilter('全部章节');
          setTypeFilter('all');
          setSearchQuery('');
          resetQueueSession(0);
          return true;
        }}
        onDeleteCustomBank={(id) => {
          setCustomBanks((prev) => prev.filter((b) => b.id !== id));
          if (activeBankId === id) {
            setActiveBankId(BUILTIN_MARX_BANK.id);
            setRoundRetryIds(null);
            setScope('all');
            setScopeSnapshotIds(null);
            setSmartQueue([]);
            setChapterFilter('全部章节');
            setTypeFilter('all');
            setSearchQuery('');
            resetQueueSession(
              orderMode === 'sequential'
                ? findInitialIndex(BUILTIN_MARX_BANK, progressByBank[BUILTIN_MARX_BANK.id])
                : 0
            );
          }
          showToast('已删除自定义题库');
        }}
        onUpdateSettings={handleUpdateSettings}
        onExportBackup={() => {
          exportBackupFile({
            version: 1,
            exportedAt: Date.now(),
            activeBankId: activeBank.id,
            settings,
            progressByBank,
            customBanks,
          });
          showToast('已导出 JSON 备份文件');
        }}
        onImportBackup={handleImportBackup}
        onResetCurrentProgress={handleResetProgress}
        onToast={showToast}
      />

      {toast && (
        <div className="toast-pill" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}

export default App;
