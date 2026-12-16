import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import marxBankRaw from './data/marxBank.json';
import type {
  AppSettings,
  BankProgress,
  OrderMode,
  Question,
  QuestionBank,
  QuestionType,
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

  // Apply theme attribute to body
  useEffect(() => {
    document.body.dataset.theme = settings.theme;
  }, [settings.theme]);

  // Persist changes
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

  // Restore last visited question on bank switch / initial mount when in default view
  useEffect(() => {
    if (scope === 'all' && chapterFilter === '全部章节' && typeFilter === 'all' && !searchQuery && orderMode === 'sequential') {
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
    // Only run when filter/bank identity changes, not on every progress edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBank.id, scope, chapterFilter, typeFilter, orderMode, shuffleSeed, searchQuery]);

  // Keep index within bounds if wrong/starred list shrinks
  const safeIndex =
    filteredQuestions.length === 0 ? 0 : Math.min(currentIdx, filteredQuestions.length - 1);
  const currentQuestion: Question | undefined = filteredQuestions[safeIndex];

  // Record last visited question for resume
  useEffect(() => {
    if (!currentQuestion) return;
    if (progress.lastQuestionId === currentQuestion.id) return;
    updateCurrentProgress((prev) => ({ ...prev, lastQuestionId: currentQuestion.id }));
  }, [currentQuestion, progress.lastQuestionId, updateCurrentProgress]);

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
            [qid]: { selected, correct, updatedAt: Date.now() },
          },
          wrongIds: Array.from(wrongSet),
          masteredIds: Array.from(masteredSet),
        };
      });

      if (correct && settings.autoNextOnCorrect && safeIndex < filteredQuestions.length - 1) {
        if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
        autoNextTimerRef.current = window.setTimeout(() => {
          setNoteOpen(false);
          setCurrentIdx((i) => Math.min(filteredQuestions.length - 1, i + 1));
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
    updateCurrentProgress((prev) => {
      const nextAnswers = { ...prev.answers };
      delete nextAnswers[qid];
      return { ...prev, answers: nextAnswers };
    });
  }, [currentQuestion, updateCurrentProgress]);

  const handleToggleStar = useCallback(() => {
    if (!currentQuestion) return;
    const qid = currentQuestion.id;
    updateCurrentProgress((prev) => {
      const exists = prev.starredIds.includes(qid);
      const starredIds = exists
        ? prev.starredIds.filter((id) => id !== qid)
        : [...prev.starredIds, qid];
      return { ...prev, starredIds };
    });
  }, [currentQuestion, updateCurrentProgress]);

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
    updateCurrentProgress((prev) => {
      const masteredSet = new Set(prev.masteredIds);
      masteredSet.add(qid);
      const wrongIds = settings.removeWrongOnCorrect
        ? prev.wrongIds.filter((id) => id !== qid)
        : prev.wrongIds;
      return { ...prev, masteredIds: Array.from(masteredSet), wrongIds };
    });
    setNoteOpen(false);
    setCurrentIdx((i) => (i + 1 < filteredQuestions.length ? i + 1 : 0));
    showToast('已标为掌握 ✓');
  }, [currentQuestion, filteredQuestions.length, settings.removeWrongOnCorrect, showToast, updateCurrentProgress]);

  const handleFlashcardReview = useCallback(() => {
    if (!currentQuestion) return;
    const qid = currentQuestion.id;
    updateCurrentProgress((prev) => {
      const wrongSet = new Set(prev.wrongIds);
      wrongSet.add(qid);
      const masteredIds = prev.masteredIds.filter((id) => id !== qid);
      return { ...prev, wrongIds: Array.from(wrongSet), masteredIds };
    });
    setNoteOpen(false);
    setCurrentIdx((i) => (i + 1 < filteredQuestions.length ? i + 1 : 0));
    showToast('已加入错题本，稍后重点复习');
  }, [currentQuestion, filteredQuestions.length, showToast, updateCurrentProgress]);

  // Global keyboard shortcuts (Practice & Memorize mode)
  useEffect(() => {
    if (navOpen || settingsOpen) return;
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
      if (studyMode === 'flashcard') return; // handled inside FlashcardStage

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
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
    navOpen,
    progress.answers,
    settingsOpen,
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
      showToast('已恢复备份进度与笔记');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '恢复备份失败');
    }
  };

  const handleResetProgress = () => {
    updateCurrentProgress(() => createEmptyProgress());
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

      {/* Subtle Monochrome Architectural Light Beams (visible when no custom photo wallpaper) */}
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
            scope === 'wrong'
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
            setNoteOpen(false);
          }}
          onOpenNavigator={() => setNavOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="focus-main">
          {!currentQuestion ? (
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

        <BottomDock
          studyMode={studyMode}
          scope={scope}
          orderMode={orderMode}
          wrongCount={progress.wrongIds.length}
          isStarred={Boolean(currentQuestion && progress.starredIds.includes(currentQuestion.id))}
          noteOpen={noteOpen}
          hasNote={Boolean(currentQuestion && progress.notes[currentQuestion.id])}
          canPrev={safeIndex > 0}
          canNext={safeIndex < filteredQuestions.length - 1}
          refractionEnabled={settings.refractionEnabled}
          onPrev={goPrev}
          onNext={goNext}
          onToggleStar={handleToggleStar}
          onToggleNote={() => setNoteOpen((o) => !o)}
          onToggleWrongScope={handleToggleWrongScope}
          onToggleOrder={handleToggleOrder}
        />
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
        onChangeScope={setScope}
        onChangeChapter={setChapterFilter}
        onChangeType={setTypeFilter}
        onChangeOrder={(o) => {
          if (o === 'random') setShuffleSeed(Date.now());
          setOrderMode(o);
        }}
        onChangeSearch={setSearchQuery}
        onJumpToIndex={(idx) => {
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
          setScope('all');
          setChapterFilter('全部章节');
          setTypeFilter('all');
          setSearchQuery('');
        }}
        onAddCustomBank={(bank) => {
          setCustomBanks((prev) => [...prev, bank]);
          setActiveBankId(bank.id);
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
