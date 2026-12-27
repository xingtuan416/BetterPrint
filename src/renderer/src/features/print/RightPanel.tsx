import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../../components/Icons'
import { buildSheets, describeRangeIssue, effectivePaperOrientation } from '../../engine/layout'
import { useDocStore } from '../../stores/docStore'
import { useUiStore } from '../../stores/uiStore'
import { ModeGuideModal } from './panel/ModeGuideModal'
import { ModeSection } from './panel/ModeSection'
import { PageNumberSection } from './panel/PageNumberSection'
import { Field, Seg, SwitchRow } from './panel/PanelPrimitives'
import { getPhysicalSheetCount } from './printRules'

export function RightPanel() {
  const settings = useUiStore((s) => s.printSettings)
  const update = useUiStore((s) => s.updatePrint)
  const setMode = useUiStore((s) => s.setMode)
  const appPrefs = useUiStore((s) => s.appPrefs)
  const setAppPref = useUiStore((s) => s.setAppPref)
  const openPrintPreview = useUiStore((s) => s.openPrintPreview)
  const toast = useUiStore((s) => s.toast)
  const pages = useDocStore((s) => s.pages)
  const selectedIds = useDocStore((s) => s.selectedIds)

  const [appVersion, setAppVersion] = useState('')
  const [checking, setChecking] = useState(false)
  const guideOpen = useUiStore((s) => s.modeGuideOpen)
  const setGuideOpen = useUiStore((s) => s.setModeGuideOpen)

  useEffect(() => {
    void window.api.appInfo().then((i) => setAppVersion(i.version))
  }, [])

  const eff = effectivePaperOrientation(settings)
  const sheetCount = useMemo(
    () => (pages.length === 0 ? 0 : buildSheets(pages, settings, selectedIds).length),
    [pages, settings, selectedIds]
  )
  const rangeIssue = useMemo(
    () => (settings.rangeMode === 'custom' ? describeRangeIssue(settings.rangeText, pages.length) : null),
    [settings.rangeMode, settings.rangeText, pages.length]
  )
  const physicalSheets = getPhysicalSheetCount(sheetCount)

  const checkUpdate = async (): Promise<void> => {
    if (checking) return
    setChecking(true)
    try {
      const r = await window.api.checkForUpdates()
      if (!r.ok) toast('error', `检查更新失败：${r.message ?? '网络不可达'}`)
      else if (r.hasUpdate) {
        toast('info', `发现新版本 v${r.latest}，正在打开下载页`)
        void window.api.openUrl(r.url ?? 'https://github.com/xingtuan416/BetterPrint/releases')
      } else {
        toast('success', `已是最新版本 v${r.current}`)
      }
    } finally {
      setChecking(false)
    }
  }

  const orientationLocked = settings.mode !== 'standard'
  const orientationLockHint =
    settings.mode === 'booklet'
      ? '小册子固定横向'
      : settings.mode === 'exam'
        ? settings.examStyle === 'fold'
          ? 'A3 对折固定横向'
          : '紧凑版固定纵向'
        : settings.mode === 'book'
          ? '由书页排布决定'
          : undefined
  const paperLocked = settings.mode === 'exam' && settings.examStyle === 'fold'
  const canPrint = sheetCount > 0 && !rangeIssue
  const singleFace = sheetCount === 1
  const totalPhysicalSheets = physicalSheets * settings.copies

  return (
    <div className="panel right">
      <div className="panel-title">
        <span>打印模式</span>
        <button
          type="button"
          className="panel-help-btn"
          onClick={() => setGuideOpen(true)}
          title="查看 4 种打印模式的动画图解与适用场景"
          aria-label="查看打印模式动画说明"
        >
          <Icon name="help" size={14} />
        </button>
      </div>

      <div className="panel-scroll">
        <ModeSection settings={settings} onSetMode={setMode} onUpdate={update} />

        <div className="panel-card">
          <div className="panel-card-title">纸张与排版</div>

          <Field label="纸张规格" value={paperLocked ? 'A3 对折固定' : undefined}>
            <select
              value={eff.paper}
              onChange={(e) => update({ paper: e.target.value as typeof settings.paper })}
              disabled={paperLocked}
              style={{ width: '100%' }}
              title={paperLocked ? 'A3 对折试卷模式固定使用 A3 纸张' : '选择放入打印机的实际纸张尺寸'}
            >
              <option value="A4">A4（210 × 297 mm）</option>
              <option value="A3">A3（297 × 420 mm）</option>
              <option value="Letter">Letter（8.5 × 11 in）</option>
            </select>
          </Field>

          <Field label="纸张方向" value={orientationLockHint}>
            <Seg
              value={eff.orientation}
              options={[
                { v: 'portrait' as const, label: '纵向', title: '纸张竖放打印' },
                { v: 'landscape' as const, label: '横向', title: '纸张横放打印' }
              ]}
              onChange={(v) => update({ orientation: v })}
              disabled={orientationLocked}
            />
          </Field>

          <Field label="页面四周留白" value={`${settings.margin} mm`}>
            <input
              type="range"
              min={0}
              max={25}
              step={1}
              value={settings.margin}
              onChange={(e) => update({ margin: Number(e.target.value) })}
              title="调节纸张边缘到内容区域的留白宽度"
            />
          </Field>

          <Field label="内容缩放方式" value={settings.zoomMode === 'custom' ? `${settings.zoomPercent}%` : undefined}>
            <Seg
              value={settings.zoomMode}
              options={[
                { v: 'fit' as const, label: '适应纸面', title: '自动等比缩放，确保整页内容完整印入纸面' },
                { v: 'actual' as const, label: '原始尺寸', title: '按原文档 100% 物理尺寸输出，超出部分会被裁切' },
                { v: 'custom' as const, label: '自定义', title: '手动微调打印输出的内容缩放比例' }
              ]}
              onChange={(v) => update({ zoomMode: v })}
            />
            {settings.zoomMode === 'custom' && (
              <input
                type="range"
                min={50}
                max={200}
                step={5}
                value={settings.zoomPercent}
                onChange={(e) => update({ zoomPercent: Number(e.target.value) })}
                style={{ marginTop: 4 }}
              />
            )}
          </Field>
        </div>

        <PageNumberSection
          pn={settings.pageNumbers}
          onChange={(partial) => update({ pageNumbers: { ...settings.pageNumbers, ...partial } })}
        />

        <div className="panel-card">
          <div className="panel-card-title">打印范围与份数</div>

          <SwitchRow
            label="转为黑白打印（省彩墨）"
            title="输出与导出 PDF 时自动去色转为灰度黑白"
            on={settings.grayscale}
            onChange={(v) => update({ grayscale: v })}
          />

          <Field label="打印份数">
            <input
              type="number"
              min={1}
              max={999}
              step={1}
              value={settings.copies}
              onChange={(e) => update({ copies: Math.min(999, Math.max(1, Math.trunc(Number(e.target.value) || 1))) })}
              style={{ width: '100%' }}
            />
          </Field>

          <Field label="打印页范围" value={settings.rangeMode === 'selected' ? `已选 ${selectedIds.length} 页` : undefined}>
            <Seg
              value={settings.rangeMode}
              options={[
                { v: 'all' as const, label: '全部页面', title: '打印工作台中的全部页面' },
                { v: 'selected' as const, label: '仅选中页', title: '只打印在左侧画布中选中的页面' },
                { v: 'custom' as const, label: '指定页码', title: '按输入的页码区间打印，如 1-3, 5, 8-' }
              ]}
              onChange={(v) => update({ rangeMode: v })}
            />
            {settings.rangeMode === 'custom' && (
              <>
                <input
                  type="text"
                  placeholder="输入页码如 1-3, 5, 8-"
                  value={settings.rangeText}
                  onChange={(e) => update({ rangeText: e.target.value })}
                  style={{ width: '100%', marginTop: 6 }}
                />
                {rangeIssue && <div className="field-warn">{rangeIssue}</div>}
              </>
            )}
          </Field>
        </div>

        <div className="panel-card">
          <div className="panel-card-title">使用偏好</div>

          <SwitchRow
            label="首次导入后自动弹出双面向导"
            title="从空白工作台导入第一批文件后，自动进入打印预览并打开双面向导"
            on={appPrefs.autoWizard}
            onChange={(v) => setAppPref({ autoWizard: v })}
          />

          <SwitchRow
            label="用本机 Office/WPS 精准转换 Word"
            title="调用系统已安装的 Office / WPS / LibreOffice 转换 .docx，版式还原更接近原稿"
            on={appPrefs.useOfficeConvert}
            onChange={(v) => setAppPref({ useOfficeConvert: v })}
          />
          <p className="panel-hint">
            开启后 .docx 会先由本机 Word / WPS / LibreOffice 转为 PDF 再排版，样式还原更准，但导入耗时稍长。
          </p>
        </div>

        <div className="ver-row">
          <span>BetterPrint v{appVersion || '…'} · 设置自动保存</span>
          <button type="button" className="ver-check" onClick={() => void checkUpdate()} disabled={checking}>
            {checking ? '检查中…' : '检查更新'}
          </button>
        </div>
      </div>

      <div className="panel-cta">
        {canPrint ? (
          <div className="cta-summary">
            <span>
              共 <b>{sheetCount}</b> 面 · {singleFace ? '单面需 ' : '双面需 '}
              <b>{totalPhysicalSheets}</b> 张纸{settings.copies > 1 ? `（${settings.copies} 份）` : ''}
            </span>
            <span className="cta-spec">
              {eff.paper} {eff.orientation === 'portrait' ? '纵向' : '横向'}
            </span>
          </div>
        ) : (
          <div className="cta-summary muted">
            {pages.length === 0
              ? '导入文档后即可预览排版并打印'
              : rangeIssue || '当前打印页范围未匹配任何页面'}
          </div>
        )}
        <button
          type="button"
          className="cta-btn"
          onClick={() => openPrintPreview(true)}
          disabled={!canPrint}
          title={
            singleFace
              ? `进入预览并确认打印这 ${totalPhysicalSheets} 张纸`
              : '普通单面打印机分两步翻面打双面（先打正面、翻面再打反面）'
          }
        >
          <Icon name="print" size={16} />
          {singleFace ? `开始打印（${totalPhysicalSheets} 张纸）` : '启动手动双面向导'}
        </button>
        <button
          type="button"
          className="cta-sub"
          onClick={() => openPrintPreview(false)}
          disabled={!canPrint}
          title="检查排版效果；如果你只需单面打印、使用自动双面打印机或导出 PDF，请点这里"
        >
          <Icon name="eye" size={14} />
          排版预览 / 直接打印 / 导出 PDF
        </button>
      </div>

      {guideOpen && (
        <ModeGuideModal
          currentMode={settings.mode}
          onSelectMode={setMode}
          onApplyPreset={(partial, msg) => {
            if (partial.mode) setMode(partial.mode)
            const rest = { ...partial }
            delete rest.mode
            if (Object.keys(rest).length > 0) update(rest)
            toast('success', msg)
          }}
          onClose={() => setGuideOpen(false)}
        />
      )}
    </div>
  )
}
