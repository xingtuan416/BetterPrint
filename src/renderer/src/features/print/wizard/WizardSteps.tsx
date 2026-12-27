import type { PrinterInfo } from '../../../../../shared/ipc'
import { Icon } from '../../../components/Icons'
import type { PrintMode, PrintSettings } from '../../../types'
import { FaceGlyph, FlipAnimation } from './WizardVisuals'

export function SetupStep({
  modeName,
  sheetsCount,
  fronts,
  backs,
  singleFace,
  autoFlipEdge,
  printers,
  loadingPrinters,
  printer,
  copies,
  errText,
  onSelectPrinter,
  onStartFront,
  onClose
}: {
  modeName: string
  sheetsCount: number
  fronts: number
  backs: number
  singleFace: boolean
  autoFlipEdge: string
  printers: PrinterInfo[]
  loadingPrinters: boolean
  printer: string
  copies: number
  errText: string | null
  onSelectPrinter: (name: string) => void
  onStartFront: () => void
  onClose: () => void
}) {
  const totalFronts = fronts * copies
  const totalBacks = copies > 1 ? fronts * copies : backs

  return (
    <div className="wiz-body">
      <div className="wiz-title">
        <Icon name="print" size={20} />
        {singleFace ? `打印确认 · ${modeName}` : `手动双面打印向导 · ${modeName}`}
      </div>
      <p className="wiz-desc">
        {singleFace ? (
          <>
            共需 <b>{copies}</b> 张纸（单面{copies > 1 ? ` · ${copies} 份` : ''}），确认目标打印机后即可开始打印。
          </>
        ) : (
          <>
            适合<b>普通单面打印机</b>打双面：共需 <b>{totalFronts}</b> 张纸（单份 {sheetsCount} 面
            {copies > 1 ? ` × ${copies} 份` : ''}），先打正面 <b>{totalFronts}</b> 面，等出纸翻面后再打反面{' '}
            <b>{totalBacks}</b> 面。打印机驱动请保持「<b>单面打印</b>」即可。
          </>
        )}
      </p>

      {!singleFace && (
        <div className="wiz-alert">
          <Icon name="info" size={14} />
          <span>
            如果你的打印机<b>自带自动双面</b>，无需手动翻面：点下方「返回排版预览」→「<b>直接打印全部</b>」，在系统打印框里勾选双面与「<b>{autoFlipEdge}</b>」即可一次印完。
          </span>
        </div>
      )}

      <div className="wiz-field">
        <label>选择打印机</label>
        {loadingPrinters ? (
          <div className="wiz-noprinter">
            <Icon name="info" size={14} />
            正在检测本机已安装的打印机…
          </div>
        ) : printers.length > 0 ? (
          <select value={printer} onChange={(e) => onSelectPrinter(e.target.value)}>
            {printers.map((p) => (
              <option key={p.name} value={p.name}>
                {p.displayName || p.description || p.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="wiz-noprinter">
            <Icon name="alert" size={14} />
            未检测到已安装的打印机，点击开始后会弹出系统打印窗口由你手动选择
          </div>
        )}
      </div>

      {copies > 1 && (
        <div className="wiz-alert">
          <Icon name="info" size={14} />
          <span>
            当前设置打印 <b>{copies}</b> 份：将先连续印完全部正面，翻面后再连续印完反面，请保持整叠顺序勿打乱。
          </span>
        </div>
      )}
      {errText && (
        <p className="wiz-error">
          <Icon name="alert" size={14} /> {errText}
        </p>
      )}

      <div className="wiz-actions">
        <button type="button" className="wiz-btn primary" disabled={loadingPrinters} onClick={onStartFront}>
          <Icon name="print" size={15} />
          {singleFace
            ? `开始打印（${copies > 1 ? `${copies} 张` : '1 张纸'}）`
            : `第 1 步：开始打印正面（${copies > 1 ? `${totalFronts} 张 · ${copies} 份` : `${fronts} 张`}）`}
        </button>
        <button type="button" className="wiz-btn ghost" onClick={onClose}>
          返回排版预览
        </button>
      </div>
    </div>
  )
}

export function ProgressStep({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="wiz-body center">
      <div className="wiz-spinner" />
      <div className="wiz-title">{title}</div>
      <p className="wiz-desc">{desc}</p>
    </div>
  )
}

export function FlipStep({
  sheetsCount,
  fronts,
  backs,
  copies,
  outputFace,
  calStage,
  calibrating,
  errText,
  onSetOutputFace,
  onCalibrate,
  onStartBack,
  onReprintFront,
  onSkipBack
}: {
  sheetsCount: number
  fronts: number
  backs: number
  copies: number
  outputFace: PrintSettings['duplexOutputFace']
  calStage: 0 | 1 | 2
  calibrating: boolean
  errText: string | null
  onSetOutputFace: (face: 'down' | 'up') => void
  onCalibrate: (n: 1 | 2) => void
  onStartBack: () => void
  onReprintFront: () => void
  onSkipBack: () => void
}) {
  const isMultiCopy = copies > 1
  const backPrintCount = isMultiCopy ? fronts * copies : backs
  return (
    <div className="wiz-body">
      <div className="wiz-title amber">
        <Icon name="swap" size={19} />
        正面已发送完毕，请取纸翻面
      </div>
      <div className="flip-row">
        <FlipAnimation />
        <ol className="flip-steps">
          <li>等待打印机完全停止出纸，取出整叠已印好的纸，并清空进纸盒里剩余的空白纸</li>
          <li>
            {outputFace === 'down' ? (
              <>
                <b>保持整叠顺序不变</b>，按进纸方式将<b>空白面</b>朝向打印头一侧放回进纸盒
              </>
            ) : (
              <>
                <b>保持整叠顺序不变</b>，整叠一起翻面后将<b>空白面</b>朝向打印头一侧放回进纸盒
              </>
            )}
          </li>
          <li>核对下方出纸方向与你的打印机是否一致，确认后点击「已翻面，打印反面」</li>
        </ol>
      </div>

      {fronts > backs && (
        <div className="wiz-alert">
          <Icon name="alert" size={15} />
          <span>
            {isMultiCopy ? (
              <>
                本次打印 <b>{copies}</b> 份且单份为奇数面（{sheetsCount} 面）：软件已为每份自动补齐空白背面（共{' '}
                <b>{backPrintCount}</b> 张），<b>无需抽纸</b>，直接将整叠纸按上方方式翻面放回即可完全对齐。
              </>
            ) : outputFace === 'down' ? (
              <>
                本次共 <b>{sheetsCount}</b> 个打印面（奇数），第 <b>{fronts}</b> 张纸反面为空白。因反面采用逆序打印，请先从纸叠<b>最上方</b>抽出这 1 张放一旁，再把其余{' '}
                <b>{backs}</b> 张放回进纸盒。
              </>
            ) : (
              <>
                本次共 <b>{sheetsCount}</b> 个打印面（奇数），最后 1 张纸反面为空白，反面印完后该张会留在进纸盒中，直接取出放回整叠末尾即可。
              </>
            )}
          </span>
        </div>
      )}

      {errText && (
        <p className="wiz-error">
          <Icon name="alert" size={14} /> {errText}
        </p>
      )}

      <div className="wiz-field">
        <label>刚刚印完正面出纸时，印有文字的那一面朝哪边？</label>
        <div className="face-grid">
          <button
            type="button"
            className={`face-card ${outputFace === 'down' ? 'active' : ''}`}
            disabled={calibrating}
            onClick={() => onSetOutputFace('down')}
          >
            <FaceGlyph down />
            <b>文字面朝下</b>
            <span>激光打印机常见，软件会自动按逆序打印反面</span>
          </button>
          <button
            type="button"
            className={`face-card ${outputFace === 'up' ? 'active' : ''}`}
            disabled={calibrating}
            onClick={() => onSetOutputFace('up')}
          >
            <FaceGlyph down={false} />
            <b>文字面朝上</b>
            <span>喷墨后进纸常见，软件会自动按正序打印反面</span>
          </button>
        </div>
      </div>

      <details className="cal-box" open={calStage >= 2}>
        <summary>
          <span>不确定放纸方向会不会印反？先用 1 张白纸做翻面测试</span>
          <span className="cal-tag">展开测试</span>
        </summary>
        <div className="cal-row">
          <button type="button" className="cal-btn" disabled={calibrating} onClick={() => onCalibrate(1)}>
            印测试第 1 面
          </button>
          <button
            type="button"
            className="cal-btn"
            disabled={calibrating || calStage < 2}
            onClick={() => onCalibrate(2)}
          >
            翻面后印测试第 2 面
          </button>
        </div>
        {calStage >= 2 && (
          <p className="wiz-note">
            查看这张测试纸：若第 2 面正好印在第 1 面的<b>背面且文字正立</b>，说明当前方向正确；若印到了另一张纸上或上下颠倒，请调整放纸方向或切换上方出纸选项后再试。
          </p>
        )}
      </details>

      <div className="wiz-actions">
        <button type="button" className="wiz-btn primary" disabled={calibrating} onClick={onStartBack}>
          <Icon name="print" size={15} />
          第 2 步：已翻面，打印反面（{backPrintCount} 张）
        </button>
        <button type="button" className="wiz-btn ghost" disabled={calibrating} onClick={onReprintFront}>
          重打正面
        </button>
        <button type="button" className="wiz-btn ghost" disabled={calibrating} onClick={onSkipBack}>
          暂不打反面
        </button>
      </div>
    </div>
  )
}

export function DoneStep({
  mode,
  examStyle,
  singleFace,
  fronts,
  backs,
  reprintNo,
  reprintSide,
  reprinting,
  onChangeReprintNo,
  onChangeReprintSide,
  onReprint,
  onDone,
  onBackToWorkspace
}: {
  mode: PrintMode
  examStyle: PrintSettings['examStyle']
  singleFace: boolean
  fronts: number
  backs: number
  reprintNo: number
  reprintSide: 'front' | 'back'
  reprinting: boolean
  onChangeReprintNo: (n: number) => void
  onChangeReprintSide: (side: 'front' | 'back') => void
  onReprint: () => void
  onDone: () => void
  onBackToWorkspace: () => void
}) {
  const safeNo = Math.min(fronts, Math.max(1, Math.trunc(reprintNo)))
  const backDisabled = safeNo === fronts && fronts > backs

  return (
    <div className="wiz-body center">
      <div className="wiz-done">
        <Icon name="checkCircle" size={32} />
      </div>
      <div className="wiz-title">全部打印任务已发送</div>
      <p className="wiz-desc">
        {mode === 'booklet' || (mode === 'exam' && examStyle === 'fold')
          ? '等出纸完成后按纸张顺序叠齐，沿中缝对折并用订书钉装订即可。'
          : mode === 'book'
            ? '等出纸完成后理齐纸张，沿留白侧打孔或胶装即可成书。'
            : '等出纸完成后理齐纸张即可使用。'}
      </p>

      {!singleFace && (
        <div className="reprint-box">
          <label>某张纸卡纸或印坏了？可指定任意一张单独补打（共 {fronts} 张纸）</label>
          <div className="reprint-row">
            <span>第</span>
            <input
              type="number"
              min={1}
              max={fronts}
              step={1}
              value={safeNo}
              disabled={reprinting}
              onChange={(e) => onChangeReprintNo(Math.min(fronts, Math.max(1, Math.trunc(Number(e.target.value) || 1))))}
            />
            <span>张纸的</span>
            <div className="seg">
              <button
                type="button"
                className={reprintSide === 'front' ? 'active' : ''}
                disabled={reprinting}
                onClick={() => onChangeReprintSide('front')}
              >
                正面
              </button>
              <button
                type="button"
                className={reprintSide === 'back' ? 'active' : ''}
                disabled={reprinting || backDisabled}
                title={backDisabled ? '最后一张纸反面为空白，无需补打' : undefined}
                onClick={() => onChangeReprintSide('back')}
              >
                反面
              </button>
            </div>
            <button type="button" className="wiz-btn ghost" disabled={reprinting} onClick={onReprint}>
              {reprinting ? '正在发送…' : '单独补打'}
            </button>
          </div>
        </div>
      )}

      <div className="wiz-actions">
        <button type="button" className="wiz-btn primary" disabled={reprinting} onClick={onBackToWorkspace}>
          完成，返回工作台
        </button>
        <button type="button" className="wiz-btn ghost" disabled={reprinting} onClick={onDone}>
          留在排版预览
        </button>
      </div>
    </div>
  )
}
