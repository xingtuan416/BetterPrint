import { PageGrid } from './features/pages/PageGrid'
import { PrintPreview } from './features/print/PrintPreview'
import { RightPanel } from './features/print/RightPanel'
import { ScanModal } from './features/scan/ScanModal'
import { ImportOverlay, Toasts } from './features/workspace/Feedback'
import { LeftPanel } from './features/workspace/LeftPanel'
import { PreviewModal } from './features/workspace/PreviewModal'
import { StatusBar } from './features/workspace/StatusBar'
import { TitleBar } from './features/workspace/TitleBar'
import { Toolbar } from './features/workspace/Toolbar'
import { useAppEffects } from './hooks/useAppEffects'

export default function App() {
  useAppEffects()

  return (
    <>
      <div className="app-root">
        <TitleBar />
        <Toolbar />
        <div className="workbench">
          <LeftPanel />
          <PageGrid />
          <RightPanel />
        </div>
        <StatusBar />
      </div>
      <PrintPreview />
      <PreviewModal />
      <ScanModal />
      <ImportOverlay />
      <Toasts />
    </>
  )
}
