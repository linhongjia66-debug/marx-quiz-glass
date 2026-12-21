export type QuestionType = 'single' | 'multi' | 'judge' | 'disc';

export interface QuestionOption {
  key: string;
  text: string;
}

export interface Question {
  id: string;
  origSeq: number;
  chapter: string;
  type: QuestionType;
  typeLabel: string;
  numInType: string;
  stem: string;
  options: QuestionOption[];
  answer: string;
  note?: string | null;
  aiRef?: string | null;
  missingAnswer?: boolean;
}

export interface ChapterMeta {
  name: string;
  subtitle?: string;
}

export interface QuestionBank {
  id: string;
  name: string;
  shortName: string;
  description?: string;
  builtin?: boolean;
  chapters: ChapterMeta[];
  questions: Question[];
  createdAt?: number;
}

export type StudyMode = 'practice' | 'flashcard' | 'memorize';
export type ScopeFilter = 'all' | 'smart' | 'wrong' | 'starred';
export type OrderMode = 'sequential' | 'random';
export type ThemePreset = 'slate' | 'pearl' | 'graphite' | 'obsidian';

export type RecallRating = 'again' | 'hard' | 'good';
export type MemoryPace = 'standard' | 'cram';

export interface MemoryState {
  level: number;          // 0 = reset/learning, 1..5+ mastery stage
  stability: number;      // memory stability in hours (time until ~90% retention)
  ease: number;           // ease factor (1.3 ~ 3.0)
  reps: number;           // cumulative successful recalls
  lapses: number;         // cumulative forgotten count
  streak: number;         // current consecutive recalls
  dueAt: number;          // next scheduled review timestamp (ms)
  lastReviewedAt: number; // last review timestamp (ms)
}

export interface AnswerRecord {
  selected: string;
  correct: boolean;
  updatedAt: number;
  ungraded?: boolean;
}

export interface BankProgress {
  answers: Record<string, AnswerRecord>;
  wrongIds: string[];
  starredIds: string[];
  masteredIds: string[];
  notes: Record<string, string>;
  memory?: Record<string, MemoryState>;
  lastQuestionId?: string;
  roundLogs?: RoundLogEntry[];
  activeRounds?: ActiveRoundsState | null;
}

export interface AppSettings {
  theme: ThemePreset;
  customBg?: string | null;
  autoNextOnCorrect: boolean;
  shuffleOptions: boolean;
  removeWrongOnCorrect: boolean;
  refractionEnabled: boolean;
  memoryPace: MemoryPace;
  dailyNewLimit: number;
}

export interface BackupPayload {
  version: 1;
  exportedAt: number;
  activeBankId: string;
  settings: AppSettings;
  progressByBank: Record<string, BankProgress>;
  customBanks: QuestionBank[];
}

export type RoundOutcome = 'correct' | 'wrong' | 'mastered' | 'hard' | 'review';

export interface RoundResultItem {
  questionId: string;
  outcome: RoundOutcome;
  selected?: string;
  at: number;
}

export interface RoundSession {
  startedAt: number;
  finishedAt?: number;
  archivedLogId?: string;
  results: Record<string, RoundResultItem>;
}

export interface ActiveRoundsState {
  queueKey: string;
  sessions: Record<'practice' | 'flashcard', RoundSession>;
}

export interface RoundLogWrongItem {
  questionId: string;
  selected?: string;
  outcome?: RoundOutcome;
}

export interface RoundLogEntry {
  id: string;
  roundNumber: number;
  title: string;
  studyMode: 'practice' | 'flashcard';
  startedAt: number;
  finishedAt: number;
  elapsedMs: number;
  totalInRound: number;
  doneCount: number;
  goodCount: number;
  wrongCount: number;
  accuracy: number;
  wrongItems: RoundLogWrongItem[];
}

