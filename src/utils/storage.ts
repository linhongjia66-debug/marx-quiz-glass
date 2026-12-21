import type { AppSettings, BackupPayload, BankProgress, QuestionBank } from '../types';

const STORAGE_KEYS = {
  SETTINGS: 'lg_quiz_settings_v1',
  PROGRESS: 'lg_quiz_progress_v1',
  CUSTOM_BANKS: 'lg_quiz_custom_banks_v1',
  ACTIVE_BANK: 'lg_quiz_active_bank_v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'slate', // Locked default: 冷灰 Nordic Slate Liquid Glass
  customBg: null,
  autoNextOnCorrect: true,
  shuffleOptions: false,
  removeWrongOnCorrect: true,
  refractionEnabled: true,
  memoryPace: 'standard',
  dailyNewLimit: 20,
};

export function createEmptyProgress(): BankProgress {
  return {
    answers: {},
    wrongIds: [],
    starredIds: [],
    masteredIds: [],
    notes: {},
    memory: {},
    roundLogs: [],
    activeRounds: null,
  };
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadSettings(): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...safeParse<Partial<AppSettings>>(localStorage.getItem(STORAGE_KEYS.SETTINGS), {}),
  };
}

export function saveSettings(settings: AppSettings): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function loadAllProgress(): Record<string, BankProgress> {
  return safeParse<Record<string, BankProgress>>(localStorage.getItem(STORAGE_KEYS.PROGRESS), {});
}

export function saveAllProgress(all: Record<string, BankProgress>): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function loadCustomBanks(): QuestionBank[] {
  return safeParse<QuestionBank[]>(localStorage.getItem(STORAGE_KEYS.CUSTOM_BANKS), []);
}

export function saveCustomBanks(banks: QuestionBank[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.CUSTOM_BANKS, JSON.stringify(banks));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveBankId(fallbackId: string): string {
  return localStorage.getItem(STORAGE_KEYS.ACTIVE_BANK) || fallbackId;
}

export function saveActiveBankId(id: string): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_BANK, id);
    return true;
  } catch {
    return false;
  }
}

export function exportBackupFile(payload: BackupPayload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `quiz-backup-${dateStr}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseBackupJson(text: string): BackupPayload {
  const data = JSON.parse(text) as Partial<BackupPayload>;
  if (!data || data.version !== 1 || !data.progressByBank) {
    throw new Error('备份文件格式无效，请选择本应用导出的 JSON 备份文件。');
  }
  return {
    version: 1,
    exportedAt: data.exportedAt || Date.now(),
    activeBankId: data.activeBankId || 'builtin-marx-310',
    settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
    progressByBank: data.progressByBank,
    customBanks: Array.isArray(data.customBanks) ? data.customBanks : [],
  };
}
