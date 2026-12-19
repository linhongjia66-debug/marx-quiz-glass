import type { Question, QuestionBank, QuestionOption, QuestionType } from '../types';

export interface ImportOptions {
  bankName?: string;
  excludeMulti?: boolean;
}

function normalizeText(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

const JUDGE_NEG_EXACT = /^(×|错|错误|不对|不正确|否|F|FALSE|0|NO|N|╳|✕|✗|✘)$/i;
const JUDGE_POS_EXACT = /^(√|对|正确|是|T|TRUE|1|YES|Y|✓|✔)$/i;

function detectType(rawType: string, answer: string, options: QuestionOption[]): { type: QuestionType; label: string } {
  const t = rawType.replace(/\s+/g, '');
  if (t.includes('多选') || t.includes('不定项')) return { type: 'multi', label: rawType || '多项选择题' };
  if (t.includes('辨析')) return { type: 'disc', label: '辨析题' };
  if (t.includes('判断') || t.includes('是非')) return { type: 'judge', label: '判断题' };
  if (t.includes('单选')) return { type: 'single', label: '单项选择题' };

  const compactAns = answer.replace(/\s+/g, '');
  if (
    options.length === 0 &&
    (JUDGE_NEG_EXACT.test(compactAns) || JUDGE_POS_EXACT.test(compactAns))
  ) {
    return { type: 'judge', label: '判断题' };
  }
  const cleanChoiceAns = compactAns.replace(/[^A-Ea-e]/g, '').toUpperCase();
  if (options.length >= 2 && cleanChoiceAns.length > 1) {
    return { type: 'multi', label: '多项选择题' };
  }
  return { type: 'single', label: '单项选择题' };
}

function normalizeAnswer(raw: string, type: QuestionType): string {
  const s = raw.trim();
  if (!s) return '';
  if (type === 'judge' || type === 'disc') {
    const compact = s.replace(/\s+/g, '');
    if (
      JUDGE_NEG_EXACT.test(compact) ||
      /[×╳✕✗✘错否]|不对|不正确|false/i.test(compact)
    ) {
      return '×';
    }
    if (
      JUDGE_POS_EXACT.test(compact) ||
      /[√✓✔对正]|true/i.test(compact)
    ) {
      return '√';
    }
    return s;
  }
  return s
    .toUpperCase()
    .replace(/[^A-E]/g, '')
    .split('')
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .sort()
    .join('');
}

function pickField(row: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    if (row[k] != null && String(row[k]).trim() !== '') {
      return normalizeText(row[k]);
    }
  }
  return '';
}

export async function importBankFromFile(file: File, opts: ImportOptions = {}): Promise<QuestionBank> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const defaultName = (opts.bankName || file.name.replace(/\.[^.]+$/, '')).trim() || '自定义题库';

  if (ext === 'json') {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed.questions)) {
      const qs: Question[] = opts.excludeMulti
        ? parsed.questions.filter((q: Question) => q.type !== 'multi')
        : parsed.questions;
      const chapters = Array.from(new Set(qs.map((q) => q.chapter || '默认章节'))).map((name) => ({ name }));
      return {
        id: `custom-${Date.now()}`,
        name: opts.bankName || parsed.name || defaultName,
        shortName: (opts.bankName || parsed.shortName || defaultName).slice(0, 6),
        description: `自定义 JSON 题库 · 共 ${qs.length} 题`,
        builtin: false,
        chapters,
        questions: qs,
        createdAt: Date.now(),
      };
    }
    throw new Error('JSON 文件缺少 questions 数组。');
  }

  // Excel / CSV parsing (lazy-load SheetJS)
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  // Prefer sheet named 全部题目 / 题库 / first sheet with enough rows
  let targetSheet = wb.SheetNames[0];
  for (const name of wb.SheetNames) {
    if (name.includes('全部') || name.includes('题库') || name.includes('题目')) {
      targetSheet = name;
      break;
    }
  }
  const sheet = wb.Sheets[targetSheet];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const questions: Question[] = [];
  let seqCounter = 0;

  for (const row of rows) {
    const stem = pickField(row, ['题干', '题目', '问题', 'stem', 'question']);
    if (!stem) continue;

    const chapter = pickField(row, ['章节', '分类', '单元', 'chapter']) || '未分章';
    const rawType = pickField(row, ['题型', '类型', 'type']);
    const rawAnswer = pickField(row, ['答案', '正确答案', '参考答案', 'answer']);
    const note = pickField(row, ['备注', 'note']);
    const aiRef = pickField(row, ['解析', '答案解析', '辨析', 'explanation', 'aiRef']);
    const numInType = pickField(row, ['题号', 'numInType']) || String(seqCounter + 1);
    const origSeqRaw = pickField(row, ['序号', 'origSeq', 'id']);

    const rawOptions: QuestionOption[] = [];
    const optMap: Array<[string, string[]]> = [
      ['A', ['选项A', '选项 A', 'A', 'optionA']],
      ['B', ['选项B', '选项 B', 'B', 'optionB']],
      ['C', ['选项C', '选项 C', 'C', 'optionC']],
      ['D', ['选项D', '选项 D', 'D', 'optionD']],
      ['E', ['选项E', '选项 E', 'E', 'optionE']],
    ];
    for (const [key, aliases] of optMap) {
      const text = pickField(row, aliases);
      if (text) rawOptions.push({ key, text });
    }

    const { type, label } = detectType(rawType, rawAnswer, rawOptions);
    if (opts.excludeMulti && type === 'multi') continue;

    const options =
      type === 'judge' || type === 'disc'
        ? [
            { key: '√', text: '正确' },
            { key: '×', text: '错误' },
          ]
        : rawOptions;

    if (options.length < 2) continue;

    seqCounter += 1;
    const answer = normalizeAnswer(rawAnswer, type);
    questions.push({
      id: `imp-${Date.now()}-${seqCounter}`,
      origSeq: Number(origSeqRaw) || seqCounter,
      chapter,
      type,
      typeLabel: label,
      numInType,
      stem,
      options,
      answer,
      note: note || null,
      aiRef: aiRef || null,
      missingAnswer: !answer,
    });
  }

  if (questions.length === 0) {
    throw new Error('未识别到有效题目，请确认表头包含「题干」「选项A~D」「答案」等列（可先下载模板参考）。');
  }

  const chapterOrder: string[] = [];
  for (const q of questions) {
    if (!chapterOrder.includes(q.chapter)) chapterOrder.push(q.chapter);
  }

  return {
    id: `custom-${Date.now()}`,
    name: defaultName,
    shortName: defaultName.slice(0, 6),
    description: `导入自 ${file.name} · 共 ${questions.length} 题`,
    builtin: false,
    chapters: chapterOrder.map((name) => ({ name })),
    questions,
    createdAt: Date.now(),
  };
}

export async function downloadExcelTemplate() {
  const XLSX = await import('xlsx');
  const sampleRows = [
    {
      序号: 1,
      章节: '第一章',
      题型: '单项选择题',
      题号: 1,
      题干: '马克思主义的直接理论来源是（）。',
      选项A: '法国唯物主义、英国经验主义、德国理性主义',
      选项B: '细胞学说、能量守恒定律、生物进化论',
      选项C: '德国古典哲学、英国古典政治经济学、英法空想社会主义',
      选项D: '法国历史哲学、英国科学主义、欧洲人文主义',
      选项E: '',
      答案: 'C',
      解析: '德国古典哲学、英国古典政治经济学和英法空想社会主义是三大直接理论来源。',
      备注: '',
    },
    {
      序号: 2,
      章节: '第一章',
      题型: '判断题',
      题号: 1,
      题干: '唯心主义否认思维和存在的同一性。',
      选项A: '',
      选项B: '',
      选项C: '',
      选项D: '',
      选项E: '',
      答案: '×',
      解析: '彻底的唯心主义（如黑格尔）同样承认思维和存在的同一性。',
      备注: '',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '全部题目');
  XLSX.writeFile(wb, '题库导入模板.xlsx');
}
