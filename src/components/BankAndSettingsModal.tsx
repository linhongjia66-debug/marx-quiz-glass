import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppSettings, QuestionBank, ThemePreset } from '../types';
import { downloadExcelTemplate, importBankFromFile } from '../utils/bankImporter';

interface BankAndSettingsModalProps {
  open: boolean;
  banks: QuestionBank[];
  activeBankId: string;
  settings: AppSettings;
  onClose: () => void;
  onSelectBank: (id: string) => void;
  onAddCustomBank: (bank: QuestionBank) => boolean;
  onDeleteCustomBank: (id: string) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => boolean;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetCurrentProgress: () => void;
  onToast: (msg: string) => void;
}

const THEMES: Array<{ id: ThemePreset; name: string; desc: string }> = [
  { id: 'slate', name: '冷灰', desc: '默认推荐' },
  { id: 'pearl', name: '银白', desc: '极净浅色' },
  { id: 'graphite', name: '深空灰', desc: '夜刷暗色' },
  { id: 'obsidian', name: '黑曜', desc: '深邃高对比' },
];

export const BankAndSettingsModal: React.FC<BankAndSettingsModalProps> = ({
  open,
  banks,
  activeBankId,
  settings,
  onClose,
  onSelectBank,
  onAddCustomBank,
  onDeleteCustomBank,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetCurrentProgress,
  onToast,
}) => {
  const [tab, setTab] = useState<'banks' | 'settings'>('banks');
  const [excludeMulti, setExcludeMulti] = useState(false);
  const [importing, setImporting] = useState(false);
  const bankFileRef = useRef<HTMLInputElement | null>(null);
  const backupFileRef = useRef<HTMLInputElement | null>(null);
  const bgFileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleBankUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    try {
      const bank = await importBankFromFile(file, { excludeMulti });
      if (onAddCustomBank(bank)) {
        onToast(`已导入「${bank.name}」（共 ${bank.questions.length} 题）`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '题库解析失败，请检查文件格式');
    } finally {
      setImporting(false);
    }
  };

  const handleBackupUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onImportBackup(file);
  };

  const compressWallpaper = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxEdge = 1600;
          let { width, height } = img;
          if (width > maxEdge || height > maxEdge) {
            const ratio = Math.min(maxEdge / width, maxEdge / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('浏览器不支持画布压缩'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          if (dataUrl.length > 900_000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.62);
          }
          resolve(dataUrl);
        } catch (err) {
          reject(err);
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('图片读取失败，请更换其他图片'));
      };
      img.src = url;
    });

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      onToast('图片超过 12MB，请选择更轻量的壁纸');
      return;
    }
    try {
      const compressed = await compressWallpaper(file);
      if (compressed.length > 1_200_000) {
        onToast('压缩后体积仍偏大，请换一张分辨率更低的图片');
        return;
      }
      if (onUpdateSettings({ customBg: compressed })) {
        onToast('已更换自定义背景壁纸（已自动压缩适配本地存储）');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '自定义壁纸处理失败');
    }
  };

  return (
    <div className="overlay-mask" onClick={onClose}>
      <div className="glass-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="题库管理与偏好设置">
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div className="chip-row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`chip ${tab === 'banks' ? 'active' : ''}`}
              onClick={() => setTab('banks')}
            >
              题库与备份
            </button>
            <button
              type="button"
              className={`chip ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              外观与刷题设置
            </button>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="sheet-body">
          {tab === 'banks' ? (
            <>
              <div>
                <div className="sheet-section-label">
                  <span>已载入题库</span>
                  <span>点击切换</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {banks.map((b) => {
                    const active = b.id === activeBankId;
                    return (
                      <div
                        key={b.id}
                        className={`bank-item ${active ? 'active' : ''}`}
                        onClick={() => {
                          onSelectBank(b.id);
                          onToast(`已切换到「${b.name}」`);
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>{b.name}</span>
                            {b.builtin && <span className="badge-soft" style={{ fontSize: 10.5, padding: '2px 7px' }}>内置</span>}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {b.description || `共 ${b.questions.length} 题`}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          {active && <Check size={16} />}
                          {!b.builtin && (
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label="删除自定义题库"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteCustomBank(b.id);
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="sheet-section-label">
                  <span>导入其他科目题库（Excel / JSON）</span>
                  <button
                    type="button"
                    onClick={downloadExcelTemplate}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--ink)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <FileSpreadsheet size={13} />
                    <span>下载 Excel 模板</span>
                  </button>
                </div>

                <label className="dropzone">
                  <Upload size={20} style={{ color: 'var(--ink-sub)' }} />
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {importing ? '正在解析题库...' : '点击选择 .xlsx / .xls / .csv / .json 文件'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    完全兼容《马原题库整理.xlsx》表头，纯浏览器本地解析不上传服务器
                  </div>
                  <input
                    ref={bankFileRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.json"
                    style={{ display: 'none' }}
                    onChange={handleBankUpload}
                  />
                </label>

                <label
                  style={{
                    marginTop: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12.5,
                    color: 'var(--ink-sub)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={excludeMulti}
                    onChange={(e) => setExcludeMulti(e.target.checked)}
                  />
                  <span>导入时自动剔除多项选择题</span>
                </label>
              </div>

              <div>
                <div className="sheet-section-label">
                  <span>进度与笔记备份（换设备 / 防清缓存）</span>
                </div>
                <div className="chip-row">
                  <button type="button" className="chip" onClick={onExportBackup}>
                    <Download size={13} />
                    <span>导出 JSON 备份</span>
                  </button>
                  <button
                    type="button"
                    className="chip"
                    onClick={() => backupFileRef.current?.click()}
                  >
                    <Upload size={13} />
                    <span>恢复 JSON 备份</span>
                  </button>
                  <button
                    type="button"
                    className="chip"
                    style={{ color: 'var(--err)' }}
                    onClick={onResetCurrentProgress}
                  >
                    <RotateCcw size={13} />
                    <span>重置当前题库进度</span>
                  </button>
                  <input
                    ref={backupFileRef}
                    type="file"
                    accept=".json"
                    style={{ display: 'none' }}
                    onChange={handleBackupUpload}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="sheet-section-label">
                  <span>主题配色与背景壁纸</span>
                  {settings.customBg && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSettings({ customBg: null });
                        onToast('已恢复预设背景');
                      }}
                      style={{ border: 'none', background: 'transparent', color: 'var(--ink)', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
                    >
                      清除自定义壁纸
                    </button>
                  )}
                </div>
                <div className="chip-row">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`chip ${settings.theme === t.id && !settings.customBg ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ theme: t.id, customBg: null })}
                    >
                      <span>{t.name}</span>
                      <span style={{ opacity: 0.65, fontSize: 11 }}>{t.desc}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`chip ${settings.customBg ? 'active' : ''}`}
                    onClick={() => bgFileRef.current?.click()}
                  >
                    <ImageIcon size={13} />
                    <span>自定义壁纸</span>
                  </button>
                  <input
                    ref={bgFileRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleBgUpload}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="setting-row">
                  <div>
                    <div className="setting-title">答对后自动切下一题</div>
                    <div className="setting-desc">选对短暂高亮 520ms 后自动翻页，答错则停留看答案</div>
                  </div>
                  <button
                    type="button"
                    className={`toggle-switch ${settings.autoNextOnCorrect ? 'on' : ''}`}
                    onClick={() => onUpdateSettings({ autoNextOnCorrect: !settings.autoNextOnCorrect })}
                    aria-pressed={settings.autoNextOnCorrect}
                  >
                    <span className="toggle-knob" />
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-title">打乱选项顺序</div>
                    <div className="setting-desc">防止背“A/B/C/D 位置”而非背知识点（仅影响选择题）</div>
                  </div>
                  <button
                    type="button"
                    className={`toggle-switch ${settings.shuffleOptions ? 'on' : ''}`}
                    onClick={() => onUpdateSettings({ shuffleOptions: !settings.shuffleOptions })}
                    aria-pressed={settings.shuffleOptions}
                  >
                    <span className="toggle-knob" />
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-title">做对后自动移出错题本</div>
                    <div className="setting-desc">重刷错题或闪卡右滑「已掌握」时自动从错题本消去</div>
                  </div>
                  <button
                    type="button"
                    className={`toggle-switch ${settings.removeWrongOnCorrect ? 'on' : ''}`}
                    onClick={() => onUpdateSettings({ removeWrongOnCorrect: !settings.removeWrongOnCorrect })}
                    aria-pressed={settings.removeWrongOnCorrect}
                  >
                    <span className="toggle-knob" />
                  </button>
                </div>

                <div className="setting-row">
                  <div>
                    <div className="setting-title">Liquid Glass 物理折射滤镜</div>
                    <div className="setting-desc">Chrome / Edge 启用 Snell 凸面边缘折射，关闭则切换纯磨砂玻璃</div>
                  </div>
                  <button
                    type="button"
                    className={`toggle-switch ${settings.refractionEnabled ? 'on' : ''}`}
                    onClick={() => onUpdateSettings({ refractionEnabled: !settings.refractionEnabled })}
                    aria-pressed={settings.refractionEnabled}
                  >
                    <span className="toggle-knob" />
                  </button>
                </div>
              </div>

              <div>
                <div className="sheet-section-label">
                  <span>智能记忆算法（仿不背单词遗忘曲线）</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                    <div>
                      <div className="setting-title">遗忘曲线复习节奏</div>
                      <div className="setting-desc">
                        {settings.memoryPace === 'cram'
                          ? '考前冲刺：3h → 12h → 1天 → 2天，适合考前一周密集突击'
                          : '常规备考：12h → 1天 → 3天 → 7天 → 15天，适合日常稳步记忆'}
                      </div>
                    </div>
                    <div className="chip-row">
                      <button
                        type="button"
                        className={`chip ${settings.memoryPace === 'standard' ? 'active' : ''}`}
                        onClick={() => onUpdateSettings({ memoryPace: 'standard' })}
                      >
                        <span>常规备考</span>
                        <span style={{ opacity: 0.65, fontSize: 11 }}>稳步巩固</span>
                      </button>
                      <button
                        type="button"
                        className={`chip ${settings.memoryPace === 'cram' ? 'active' : ''}`}
                        onClick={() => onUpdateSettings({ memoryPace: 'cram' })}
                      >
                        <span>考前冲刺</span>
                        <span style={{ opacity: 0.65, fontSize: 11 }}>密集高频</span>
                      </button>
                    </div>
                  </div>

                  <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                    <div>
                      <div className="setting-title">每轮智能记忆新题上限</div>
                      <div className="setting-desc">
                        智能队列会优先安排到期复习题，再穿插新题；没记住或模糊的题会在本轮自动回炉巩固
                      </div>
                    </div>
                    <div className="chip-row">
                      {[10, 20, 30, 50].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`chip ${settings.dailyNewLimit === n ? 'active' : ''}`}
                          onClick={() => onUpdateSettings({ dailyNewLimit: n })}
                        >
                          <span className="tabular">{n} 题/轮</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
