import type { PrintMode } from '../../../types'

export interface ModeMeta {
  id: PrintMode
  name: string
  shortDesc: string
  icon: string
  paperTag: string
  detail: string
  bestFor: string
}

/** 4 种打印模式的统一说明数据（悬停动画预览与问号图解弹窗共用） */
export const PRINT_MODES: ModeMeta[] = [
  {
    id: 'standard',
    name: '常规逐页',
    shortDesc: '正常一面 1 页（打课本/资料），也可 2/4 合 1',
    icon: 'modeStandard',
    paperTag: '常规双面 / 单面',
    detail: '最常用的正常打印：选「1 页/面」时，第 1 页印正面、第 2 页印背面，印完左侧装订就是正常大小的书本或讲义；也支持 2/4 页缩印省纸。',
    bestFor: '适合：语文书、教材、报告与日常文档'
  },
  {
    id: 'booklet',
    name: '对折小册子',
    shortDesc: 'A4 横向对折成半大小书，中缝订装',
    icon: 'modeBooklet',
    paperTag: 'A4 折成 A5 小册',
    detail: '自动按骑马钉顺序重排页码（如 8-1 / 2-7），一张纸正反共印 4 页，印完沿中间对折用订书钉一订即成便携小册子。',
    bestFor: '适合：便携小册子、复习手册与曲谱'
  },
  {
    id: 'book',
    name: '双页装订',
    shortDesc: '每面按顺序拼 2 页，左侧留装订边',
    icon: 'modeBook',
    paperTag: '省纸 2 合 1 · 留白',
    detail: '不重排页序、不用对折，直接按阅读顺序每面拼 2 页（1-2、3-4），并在左侧自动预留打孔/夹装空白区，防止文字被遮挡。',
    bestFor: '适合：省纸打孔活页夹或抽杆夹装订'
  },
  {
    id: 'exam',
    name: '试卷打印',
    shortDesc: 'A3 对折还原考卷，或普通纸 2 合 1',
    icon: 'modeExam',
    paperTag: 'A3 对折 / 普通纸',
    detail: '选「A3 对折试卷册」用 A3 横向双面印完对折，直接还原学校标准 A4 试卷；家里只有 A4 纸可切到「普通纸 2 合 1」。',
    bestFor: '适合：模拟真题卷、期中期末考卷'
  }
]

export const MODE_META_MAP: Record<PrintMode, ModeMeta> = Object.fromEntries(
  PRINT_MODES.map((m) => [m.id, m])
) as Record<PrintMode, ModeMeta>

/** 四种打印模式的物理纸张微动画演示 */
export function ModeAnimation({ mode }: { mode: PrintMode }) {
  if (mode === 'standard') {
    return (
      <div className="ma-stage ma-standard" aria-hidden>
        <div className="ma-std-wrap">
          <div className="ma-paper-back">
            <span>背面 2</span>
          </div>
          <div className="ma-paper-v">
            <div className="ma-std-layer ma-std-1">
              <div className="ma-mini-pg">
                <span>正面 1</span>
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className="ma-std-layer ma-std-2">
              <div className="ma-mini-pg">
                <span>1</span>
                <i />
                <i />
              </div>
              <div className="ma-mini-pg">
                <span>2</span>
                <i />
                <i />
              </div>
            </div>
            <div className="ma-std-layer ma-std-4">
              <div className="ma-mini-pg">
                <span>1</span>
              </div>
              <div className="ma-mini-pg">
                <span>2</span>
              </div>
              <div className="ma-mini-pg">
                <span>3</span>
              </div>
              <div className="ma-mini-pg">
                <span>4</span>
              </div>
            </div>
          </div>
        </div>
        <div className="ma-std-pills">
          <span className="p1">1 页/面 · 书本</span>
          <span className="p2">2 页/面 · 省纸</span>
          <span className="p4">4 页/面 · 讲义</span>
        </div>
      </div>
    )
  }

  if (mode === 'booklet') {
    return (
      <div className="ma-stage ma-booklet" aria-hidden>
        <div className="ma-fold-sheet">
          <div className="ma-half ma-right-base">
            <span className="ma-pg-num accent">1</span>
            <div className="ma-lines">
              <i className="w70" />
              <i className="w90" />
              <i className="w55" />
            </div>
            <span className="ma-corner-tag">封面</span>
          </div>
          <div className="ma-half ma-left-flap">
            <div className="ma-flap-face front">
              <span className="ma-pg-num">8</span>
              <div className="ma-lines">
                <i className="w65" />
                <i className="w80" />
                <i className="w45" />
              </div>
              <span className="ma-corner-tag">封底</span>
            </div>
            <div className="ma-flap-face back">
              <span className="ma-pg-num">2</span>
              <div className="ma-lines">
                <i className="w80" />
                <i className="w60" />
                <i className="w70" />
              </div>
              <span className="ma-corner-tag">内页</span>
            </div>
          </div>
          <div className="ma-spine">
            <i />
            <i />
          </div>
        </div>
        <span className="ma-chip">中缝对折装订</span>
      </div>
    )
  }

  if (mode === 'book') {
    return (
      <div className="ma-stage ma-book" aria-hidden>
        <div className="ma-book-stack">
          <div className="ma-book-back">
            <span>3</span>
            <span>4</span>
          </div>
          <div className="ma-book-front">
            <div className="ma-gutter">
              <i />
              <i />
              <i />
            </div>
            <div className="ma-book-cols">
              <div className="ma-book-col">
                <span className="ma-pg-num">1</span>
                <div className="ma-lines">
                  <i className="w85" />
                  <i className="w70" />
                  <i className="w60" />
                </div>
              </div>
              <div className="ma-book-col">
                <span className="ma-pg-num">2</span>
                <div className="ma-lines">
                  <i className="w75" />
                  <i className="w90" />
                  <i className="w50" />
                </div>
              </div>
            </div>
          </div>
        </div>
        <span className="ma-chip">不折纸 · 左侧打孔留白</span>
      </div>
    )
  }

  return (
    <div className="ma-stage ma-exam" aria-hidden>
      <div className="ma-fold-sheet exam">
        <div className="ma-half ma-right-base">
          <span className="ma-exam-head">试卷 · 第 1 页</span>
          <div className="ma-lines">
            <i className="w90" />
            <i className="w75" />
            <i className="w85" />
            <i className="w55" />
          </div>
        </div>
        <div className="ma-half ma-left-flap">
          <div className="ma-flap-face front">
            <span className="ma-exam-head">第 4 页</span>
            <div className="ma-lines">
              <i className="w80" />
              <i className="w90" />
              <i className="w60" />
              <i className="w70" />
            </div>
          </div>
          <div className="ma-flap-face back">
            <span className="ma-exam-head">第 2 页</span>
            <div className="ma-lines">
              <i className="w85" />
              <i className="w70" />
              <i className="w90" />
              <i className="w50" />
            </div>
          </div>
        </div>
        <div className="ma-spine exam" />
      </div>
      <span className="ma-chip">A3 对折 → A4 考卷</span>
    </div>
  )
}
