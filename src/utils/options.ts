import type { Question, QuestionOption } from '../types';

export interface DisplayOption {
  option: QuestionOption;
  displayBadge: string;
}

export function deterministicShuffle(options: QuestionOption[], seedStr: string): QuestionOption[] {
  const arr = [...options];
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let i = arr.length - 1; i > 0; i--) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getDisplayOptions(question: Question, shuffleOptions: boolean): DisplayOption[] {
  const isChoice = question.type !== 'judge' && question.type !== 'disc';
  const ordered =
    shuffleOptions && isChoice
      ? deterministicShuffle(question.options, question.id)
      : question.options;

  return ordered.map((option, idx) => ({
    option,
    displayBadge: isChoice && shuffleOptions ? String.fromCharCode(65 + idx) : option.key,
  }));
}

export function formatAnswerWithOptions(
  question: Question,
  rawKey: string | undefined,
  shuffleOptions: boolean
): string {
  if (!rawKey) return '未作答';
  if (question.type === 'judge' || question.type === 'disc') {
    return rawKey === '√' ? '√ 正确' : rawKey === '×' ? '× 错误' : rawKey;
  }
  const keys = new Set(rawKey.split(''));
  const displayOpts = getDisplayOptions(question, shuffleOptions);
  const matched = displayOpts
    .filter(({ option }) => keys.has(option.key))
    .map(({ option, displayBadge }) => `${displayBadge}. ${option.text}`);
  return matched.length > 0 ? matched.join(' / ') : rawKey;
}
