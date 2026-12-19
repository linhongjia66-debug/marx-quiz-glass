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
export type ScopeFilter = 'all' | 'wrong' | 'starred';
export type OrderMode = 'sequential' | 'random';
export type ThemePreset = 'slate' | 'pearl' | 'graphite' | 'obsidian';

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
  lastQuestionId?: string;
}

export interface AppSettings {
  theme: ThemePreset;
  customBg?: string | null;
  autoNextOnCorrect: boolean;
  shuffleOptions: boolean;
  removeWrongOnCorrect: boolean;
  refractionEnabled: boolean;
}

export interface BackupPayload {
  version: 1;
  exportedAt: number;
  activeBankId: string;
  settings: AppSettings;
  progressByBank: Record<string, BankProgress>;
  customBanks: QuestionBank[];
}

export type RoundOutcome = 'correct' | 'wrong' | 'mastered' | 'review';

export interface RoundResultItem {
  questionId: string;
  outcome: RoundOutcome;
  selected?: string;
  at: number;
}

export interface RoundSession {
  startedAt: number;
  finishedAt?: number;
  results: Record<string, RoundResultItem>;
}

