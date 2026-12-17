import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import marxBankRaw from './data/marxBank.json';
import type {
  AppSettings,
  BankProgress,
  OrderMode,
  Question,
  QuestionBank,
  QuestionType,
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
import { TopBar } from './components/TopBar';
import { QuestionCard } from './components/QuestionCard';
import { FlashcardStage } from './components/FlashcardStage';
import { RoundSummaryCard } from './components/RoundSummaryCard';
import { BottomDock } from './components/BottomDock';
import { NavigatorSheet } from './components/NavigatorSheet';
import { BankAndSettingsModal } from './components/BankAndSettingsModal';
import { GlassSurface } from './components/GlassSurface';

const BUILTIN_MARX_BANK = marxBankRaw as QuestionBank;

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

export function App() {
  const [customBanks, setCustomBanks] = useState<QuestionBank[]>(() => loadCustomBanks());
  const [activeBankId, setActiveBankId] = useState<string>(() =>
    loadActiveBankId(BUILTIN_MARX_BANK.id)
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [progressByBank, setProgressByBank] = useState<Record<string, BankProgress>>(() =>
    loadAllProgress()
  );

  const [studyMode, setStudyMode] = useState<StudyMode>('practice');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [chapterFilter, setChapterFilter] = useState<string>('全部章节');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [orderMode, setOrderMode] = useState<OrderMode>('sequential');
  const [shuffleSeed, setShuffleSeed] = useState<number>(() => Date.now());
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Round Review state
  const [roundSession, setRoundSession] = useState<RoundSession>(() => createFreshRound());
  const [showSummary, setShowSummary] = useState<boolean>(false);
  const [roundRetryIds, setRoundRetryIds] = useState<string[] | null>(null);

  const [currentIdx, setCurrentIdx] = useState<number>(0);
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

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    document.body.dataset.theme = settings.theme;
  }, [settings.theme]);

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveAllProgress(progressByBank), [progressByBank]);
  useEffect(() => saveCustomBanks(customBanks), [customBanks]);
  useEffect(() => saveActiveBankId(activeBankId), [activeBankId]);

  const updateCurrentProgress = useCallback(
    (updater: (prev: BankProgress) => BankProgress) => {
      setProgressByBank((all) => {
        const cur = all[activeBank.id] || createEmptyProgress();
        return { ...all, [activeBank.id]: updater(cur) };
      });
    },
    [activeBank.id]
  );

  const filteredQuestions = useMemo<Question[]>(() => {
    if (roundRetryIds && roundRetryIds.length > 0) {
      const idMap = new Map(activeBank.questions.map((q) => [q.id, q]));
      const retryList = roundRetryIds
        .map((id) => idMap.get(id))
        .filter((q): q is Question => Boolean(q));
      return orderMode === 'random' ? seededShuffle(retryList, shuffleSeed) : retryList;
    }

    const wrongSet = new Set(progress.wrongIds);
    const starSet = new Set(progress.starredIds);
    const qLower = searchQuery.trim().toLowerCase();

    const list = activeBank.questions.filter((q) => {
      if (scope === 'wrong' && !wrongSet.has(q.id)) return false;
      if (scope === 'starred' && !starSet.has(q.id)) return false;
      if (chapterFilter !== '全部章节' && q.chapter !== chapterFilter) return false;
      if (typeFilter !== 'all' && q.type !== typeFilter) return false;
      if (qLower) {
        const inStem = q.stem.toLowerCase().includes(qLower);
        const inOpts = q.options.some((o) => o.text.toLowerCase().includes(qLower));
        if (!inStem && !inOpts) return false;
      }
      return true;
    });

    return orderMode === 'random' ? seededShuffle(list, shuffleSeed) : list;
  }, [
    roundRetryIds,
    activeBank.questions,
    progress.wrongIds,
    progress.starredIds,
    scope,
    chapterFilter,
    typeFilter,
    searchQuery,
    orderMode,
    shuffleSeed,
  ]);

  // Reset round session and index when queue definition changes
  useEffect(() => {
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    setShowSummary(false);
    setRoundSession(createFreshRound());

    if (
      !roundRetryIds &&
      scope === 'all' &&
      chapterFilter === '全部章节' &&
      typeFilter === 'all' &&
      !searchQuery &&
      orderMode === 'sequential'
    ) {
      const lastId = progress.lastQuestionId;
      if (lastId) {
        const idx = filteredQuestions.findIndex((q) => q.id === lastId);
        if (idx >= 0) {
          setCurrentIdx(idx);
          return;
        }
      }
    }
    setCurrentIdx(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBank.id, scope, chapterFilter, typeFilter, orderMode, shuffleSeed, searchQuery, roundRetryIds]);

  const safeIndex =
    filteredQuestions.length === 0 ? 0 : Math.min(currentIdx, filteredQuestions.length - 1);
  const currentQuestion: Question | undefined = filteredQuestions[safeIndex];
  const isLastQuestion =
    filteredQuestions.length > 0 && safeIndex === filteredQuestions.length - 1;

  // Count how many questions in the current queue have been answered in THIS round
  const roundDoneCount = useMemo(() => {
    let count = 0;
    for (const q of filteredQuestions) {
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
    if (scope === 'wrong') parts.push('错题本');
    else if (scope === 'starred') parts.push('收藏夹');
    else parts.push(chapterFilter === '全部章节' ? activeBank.shortName : chapterFilter);
    if (typeFilter !== 'all') {
      const map: Record<QuestionType, string> = {
        single: '单选',
        multi: '多选',
        judge: '判断',
        disc: '辨析',
      };
      parts.push(map[typeFilter]);
    }
    if (orderMode === 'random') parts.push('乱序');
    return parts.join(' · ');
  }, [activeBank.shortName, chapterFilter, orderMode, roundRetryIds, scope, typeFilter]);

  useEffect(() => {
    if (!currentQuestion) return;
    if (progress.lastQuestionId === currentQuestion.id) return;
    updateCurrentProgress((prev) => ({ ...prev, lastQuestionId: currentQuestion.id }));
  }, [currentQuestion, progress.lastQuestionId, updateCurrentProgress]);

  const openRoundSummary = useCallback(() => {
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    setNoteOpen(false);
    setRoundSession((prev) => ({ ...prev, finishedAt: Date.now() }));
    setShowSummary(true);
  }, []);

  const goPrev = useCallback(() => {
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    setNoteOpen(false);
    setCurrentIdx((i) => Math.max(0, i - 1));
  }, []);

  const goNext = useCallback(() => {
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    setNoteOpen(false);
    setCurrentIdx((i) => Math.min(Math.max(0, filteredQuestions.length - 1), i + 1));
  }, [filteredQuestions.length]);

  const handleSelectAnswer = useCallback(
    (selected: string, correct: boolean) => {
      if (!currentQuestion) return;
      const qid = currentQuestion.id;
      const now = Date.now();

      // Record into current round session
      setRoundSession((prev) => ({
        ...prev,
        results: {
          ...prev.results,
          [qid]: {
            questionId: qid,
            outcome: correct ? 'correct' : 'wrong',
            selected,
            at: now,
          },
        },
      }));

      // Record into persistent bank progress
      updateCurrentProgress((prev) => {
        const wrongSet = new Set(prev.wrongIds);
        const masteredSet = new Set(prev.masteredIds);
        if (!correct) {
          wrongSet.add(qid);
          masteredSet.delete(qid);
        } else {
          if (settings.removeWrongOnCorrect) wrongSet.delete(qid);
          masteredSet.add(qid);
        }
        return {
          ...prev,
          answers: {
            ...prev.answers,
            [qid]: { selected, correct, updatedAt: now },
          },
          wrongIds: Array.from(wrongSet),
          masteredIds: Array.from(masteredSet),
        };
      });

      if (correct && settings.autoNextOnCorrect) {
        if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
        autoNextTimerRef.current = window.setTimeout(() => {
          setNoteOpen(false);
          if (safeIndex >= filteredQuestions.length - 1) {
            setRoundSession((prev) => ({ ...prev, finishedAt: Date.now() }));
            setShowSummary(true);
          } else {
            setCurrentIdx((i) => Math.min(filteredQuestions.length - 1, i + 1));
          }
        }, 520);
      }
    },
    [
      currentQuestion,
      filteredQuestions.length,
      safeIndex,
      settings.autoNextOnCorrect,
      settings.removeWrongOnCorrect,
      updateCurrentProgress,
    ]
  );

  const handleResetAnswer = useCallback(() => {
    if (!currentQuestion) return;
    const qid = currentQuestion.id;
    setRoundSession((prev) => {
      const nextResults = { ...prev.results };
      delete nextResults[qid];
      return { ...prev, results: nextResults };
    });
    updateCurrentProgress((prev) => {
      const nextAnswers = { ...prev.answers };
      delete nextAnswers[qid];
      return { ...prev, answers: nextAnswers };
    });
  }, [currentQuestion, updateCurrentProgress]);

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

  const handleFlashcardMaster = useCallback(() => {
    if (!currentQuestion) return;
    const qid = currentQuestion.id;
    const now = Date.now();
    const isFinalCard = safeIndex >= filteredQuestions.length - 1;

    setRoundSession((prev) => ({
      ...prev,
      finishedAt: isFinalCard ? now : prev.finishedAt,
      results: {
        ...prev.results,
        [qid]: { questionId: qid, outcome: 'mastered', at: now },
      },
    }));

    updateCurrentProgress((prev) => {
      const masteredSet = new Set(prev.masteredIds);
      masteredSet.add(qid);
      const wrongIds = settings.removeWrongOnCorrect
        ? prev.wrongIds.filter((id) => id !== qid)
        : prev.wrongIds;
      return { ...prev, masteredIds: Array.from(masteredSet), wrongIds };
    });

    setNoteOpen(false);
    if (isFinalCard) {
      setShowSummary(true);
    } else {
      setCurrentIdx((i) => Math.min(filteredQuestions.length - 1, i + 1));
      showToast('已标为掌握 ✓');
    }
  }, [
    currentQuestion,
    filteredQuestions.length,
    safeIndex,
    settings.removeWrongOnCorrect,
    showToast,
    updateCurrentProgress,
  ]);

  const handleFlashcardReview = useCallback(() => {
    if (!currentQuestion) return;
    const qid = currentQuestion.id;
    const now = Date.now();
    const isFinalCard = safeIndex >= filteredQuestions.length - 1;

    setRoundSession((prev) => ({
      ...prev,
      finishedAt: isFinalCard ? now : prev.finishedAt,
      results: {
        ...prev.results,
        [qid]: { questionId: qid, outcome: 'review', at: now },
      },
    }));

    updateCurrentProgress((prev) => {
      const wrongSet = new Set(prev.wrongIds);
      wrongSet.add(qid);
      const masteredIds = prev.masteredIds.filter((id) => id !== qid);
      return { ...prev, wrongIds: Array.from(wrongSet), masteredIds };
    });

    setNoteOpen(false);
    if (isFinalCard) {
      setShowSummary(true);
    } else {
      setCurrentIdx((i) => Math.min(filteredQuestions.length - 1, i + 1));
      showToast('已加入错题本，稍后重点复习');
    }
  }, [
    currentQuestion,
    filteredQuestions.length,
    safeIndex,
    showToast,
    updateCurrentProgress,
  ]);

  // Round review actions
  const handleRetryRoundWrong = useCallback(
    (wrongIds: string[]) => {
      if (wrongIds.length === 0) return;
      // Clear previous answers for those wrong questions so user can freshly re-answer them
      updateCurrentProgress((prev) => {
        const nextAnswers = { ...prev.answers };
        for (const id of wrongIds) delete nextAnswers[id];
        return { ...prev, answers: nextAnswers };
      });
      setRoundRetryIds(wrongIds);
      setRoundSession(createFreshRound());
      setShowSummary(false);
      setCurrentIdx(0);
      showToast(`已开启本轮错题重练（共 ${wrongIds.length} 题）`);
    },
    [showToast, updateCurrentProgress]
  );

  const handleRestartRound = useCallback(() => {
    const idsInRound = filteredQuestions.map((q) => q.id);
    if (studyMode === 'practice') {
      updateCurrentProgress((prev) => {
        const nextAnswers = { ...prev.answers };
        for (const id of idsInRound) delete nextAnswers[id];
        return { ...prev, answers: nextAnswers };
      });
    }
    setRoundSession(createFreshRound());
    setShowSummary(false);
    setCurrentIdx(0);
    showToast('已开启新一轮练习');
  }, [filteredQuestions, showToast, studyMode, updateCurrentProgress]);

  const handleNextChapter = useCallback(() => {
    if (!nextChapterName) return;
    setRoundRetryIds(null);
    setChapterFilter(nextChapterName);
    setShowSummary(false);
    setCurrentIdx(0);
    showToast(`已切换到 ${nextChapterName}`);
  }, [nextChapterName, showToast]);

  const handleJumpFromSummary = useCallback(
    (questionId: string) => {
      const idx = filteredQuestions.findIndex((q) => q.id === questionId);
      if (idx >= 0) setCurrentIdx(idx);
      setShowSummary(false);
    },
    [filteredQuestions]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    if (navOpen || settingsOpen || showSummary) return;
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
      } else if (studyMode === 'practice' && currentQuestion && !progress.answers[currentQuestion.id]) {
        if (currentQuestion.type === 'multi') return;
        const idxMap: Record<string, number> = {
          '1': 0, '2': 1, '3': 2, '4': 3, '5': 4,
          a: 0, b: 1, c: 2, d: 3, e: 4,
          A: 0, B: 1, C: 2, D: 3, E: 4,
        };
        if (e.key in idxMap) {
          const opt = currentQuestion.options[idxMap[e.key]];
          if (opt) {
            const correct = currentQuestion.answer ? opt.key === currentQuestion.answer : true;
            handleSelectAnswer(opt.key, correct);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentQuestion,
    goNext,
    goPrev,
    handleSelectAnswer,
    handleToggleStar,
    isLastQuestion,
    navOpen,
    openRoundSummary,
    progress.answers,
    roundDoneCount,
    settingsOpen,
    showSummary,
    studyMode,
  ]);

  const handleToggleOrder = () => {
    if (orderMode === 'sequential') {
      setShuffleSeed(Date.now());
      setOrderMode('random');
      showToast('已切换随机乱序出题');
    } else {
      setOrderMode('sequential');
      showToast('已恢复按题库顺序出题');
    }
  };

  const handleToggleWrongScope = () => {
    setRoundRetryIds(null);
    setShowSummary(false);
    if (scope === 'wrong') {
      setScope('all');
    } else {
      setScope('wrong');
      setChapterFilter('全部章节');
      setTypeFilter('all');
    }
  };

  const handleImportBackup = async (file: File) => {
    try {
      const payload = parseBackupJson(await file.text());
      setSettings(payload.settings);
      setProgressByBank(payload.progressByBank);
      setCustomBanks(payload.customBanks);
      setActiveBankId(payload.activeBankId);
      setRoundRetryIds(null);
      setShowSummary(false);
      showToast('已恢复备份进度与笔记');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '恢复备份失败');
    }
  };

  const handleResetProgress = () => {
    updateCurrentProgress(() => createEmptyProgress());
    setRoundRetryIds(null);
    setRoundSession(createFreshRound());
    setShowSummary(false);
    setCurrentIdx(0);
    showToast('已清空当前题库的答题记录与错题本');
  };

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
          chapterLabel={
            roundRetryIds
              ? '本轮错题重练'
              : scope === 'wrong'
                ? '错题本'
                : scope === 'starred'
                  ? '收藏夹'
                  : chapterFilter
          }
          currentIndex={safeIndex}
          totalCount={filteredQuestions.length}
          studyMode={studyMode}
          refractionEnabled={settings.refractionEnabled}
          onChangeMode={(m) => {
            setStudyMode(m);
            setShowSummary(false);
            setNoteOpen(false);
            setRoundSession(createFreshRound());
          }}
          onOpenNavigator={() => setNavOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="focus-main">
          {showSummary ? (
            <RoundSummaryCard
              roundTitle={roundTitle}
              studyMode={studyMode}
              questions={filteredQuestions}
              session={roundSession}
              starredIds={progress.starredIds}
              notes={progress.notes}
              nextChapterName={nextChapterName}
              refractionEnabled={settings.refractionEnabled}
              onRetryRoundWrong={handleRetryRoundWrong}
              onRestartRound={handleRestartRound}
              onNextChapter={handleNextChapter}
              onContinueBack={() => setShowSummary(false)}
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
                {scope === 'wrong'
                  ? '错题本空空如也'
                  : scope === 'starred'
                    ? '收藏夹里还没有题目'
                    : '当前筛选条件下没有匹配的题目'}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                {scope === 'wrong'
                  ? '答错或闪卡左滑「没记住」的题目会自动收录在这里。'
                  : '可以切换回「全部题目」或调整章节/关键词筛选。'}
              </div>
              <button
                type="button"
                className="dock-btn primary"
                style={{ marginTop: 8 }}
                onClick={() => {
                  setRoundRetryIds(null);
                  setScope('all');
                  setChapterFilter('全部章节');
                  setTypeFilter('all');
                  setSearchQuery('');
                }}
              >
                返回全部题目
              </button>
            </GlassSurface>
          ) : studyMode === 'flashcard' ? (
            <FlashcardStage
              question={currentQuestion}
              index={safeIndex}
              total={filteredQuestions.length}
              isMastered={progress.masteredIds.includes(currentQuestion.id)}
              refractionEnabled={settings.refractionEnabled}
              noteText={progress.notes[currentQuestion.id] || ''}
              noteOpen={noteOpen}
              onSwipeRight={handleFlashcardMaster}
              onSwipeLeft={handleFlashcardReview}
              onUpdateNote={handleUpdateNote}
            />
          ) : (
            <QuestionCard
              question={currentQuestion}
              index={safeIndex}
              total={filteredQuestions.length}
              scope={scope}
              memorizeMode={studyMode === 'memorize'}
              shuffleOptions={settings.shuffleOptions}
              refractionEnabled={settings.refractionEnabled}
              record={progress.answers[currentQuestion.id]}
              noteText={progress.notes[currentQuestion.id] || ''}
              noteOpen={noteOpen}
              onSelectAnswer={handleSelectAnswer}
              onResetAnswer={handleResetAnswer}
              onUpdateNote={handleUpdateNote}
            />
          )}
        </main>

        {!showSummary && (
          <BottomDock
            studyMode={studyMode}
            scope={scope}
            orderMode={orderMode}
            wrongCount={progress.wrongIds.length}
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
        scope={scope}
        chapterFilter={chapterFilter}
        typeFilter={typeFilter}
        orderMode={orderMode}
        searchQuery={searchQuery}
        filteredQuestions={filteredQuestions}
        currentQuestionId={currentQuestion?.id}
        onClose={() => setNavOpen(false)}
        onChangeScope={(s) => {
          setRoundRetryIds(null);
          setScope(s);
        }}
        onChangeChapter={(ch) => {
          setRoundRetryIds(null);
          setChapterFilter(ch);
        }}
        onChangeType={(t) => {
          setRoundRetryIds(null);
          setTypeFilter(t);
        }}
        onChangeOrder={(o) => {
          if (o === 'random') setShuffleSeed(Date.now());
          setOrderMode(o);
        }}
        onChangeSearch={(q) => {
          setRoundRetryIds(null);
          setSearchQuery(q);
        }}
        onJumpToIndex={(idx) => {
          setShowSummary(false);
          setNoteOpen(false);
          setCurrentIdx(idx);
        }}
      />

      {/* Bank Importer & Settings Modal */}
      <BankAndSettingsModal
        open={settingsOpen}
        banks={banks}
        activeBankId={activeBank.id}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSelectBank={(id) => {
          setActiveBankId(id);
          setRoundRetryIds(null);
          setScope('all');
          setChapterFilter('全部章节');
          setTypeFilter('all');
          setSearchQuery('');
        }}
        onAddCustomBank={(bank) => {
          setCustomBanks((prev) => [...prev, bank]);
          setActiveBankId(bank.id);
          setRoundRetryIds(null);
          setScope('all');
          setChapterFilter('全部章节');
          setTypeFilter('all');
        }}
        onDeleteCustomBank={(id) => {
          setCustomBanks((prev) => prev.filter((b) => b.id !== id));
          if (activeBankId === id) setActiveBankId(BUILTIN_MARX_BANK.id);
          showToast('已删除自定义题库');
        }}
        onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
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
