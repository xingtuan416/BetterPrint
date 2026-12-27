import { useEffect, useState } from 'react'
import { Icon } from '../../components/Icons'
import { useUiStore } from '../../stores/uiStore'

export function TitleBar() {
  const theme = useUiStore((s) => s.theme)
  const toggleTheme = useUiStore((s) => s.toggleTheme)
  const [maximized, setMaximized] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [version, setVersion] = useState('')
  // 同步读取平台标识，彻底消除 macOS 启动首帧闪烁 Windows 窗口按钮
  const isMac = window.api.platform === 'darwin'

  useEffect(() => {
    let stateReceived = false
    const offState = window.api.onWindowState((v) => {
      stateReceived = true
      setMaximized(v)
    })
    const offFullscreen = window.api.onFullscreenChange(setFullscreen)
    void window.api.isMaximized().then((v) => {
      if (!stateReceived) setMaximized(v)
    })
    void window.api.appInfo().then((info) => setVersion(info.version))
    return () => {
      offState()
      offFullscreen()
    }
  }, [])

  return (
    <div className={`titlebar ${isMac && !fullscreen ? 'mac' : ''}`}>
      <div className="brand">
        <img src="./icon.png" width={21} height={21} alt="BetterPrint" draggable={false} style={{ display: 'block' }} />
        <span className="name">BetterPrint</span>
        {version && <span className="ver">v{version}</span>}
      </div>
      <div className="tb-actions">
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          title={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
        </button>
        {!isMac && (
          <>
            <button type="button" className="tb-btn" onClick={() => window.api.minimize()} title="最小化">
              <Icon name="min" size={15} />
            </button>
            <button type="button" className="tb-btn" onClick={() => window.api.toggleMaximize()} title={maximized ? '向下还原' : '最大化'}>
              <Icon name={maximized ? 'restore' : 'max'} size={13} />
            </button>
            <button type="button" className="tb-btn close" onClick={() => window.api.close()} title="关闭">
              <Icon name="close" size={14} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
