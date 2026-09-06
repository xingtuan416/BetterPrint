import { useEffect, useState } from 'react'
import { Icon } from './Icons'
import { useUiStore } from '../stores/uiStore'

export function TitleBar() {
  const theme = useUiStore((s) => s.theme)
  const toggleTheme = useUiStore((s) => s.toggleTheme)
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    window.api.isMaximized().then(setMaximized)
    return window.api.onWindowState(setMaximized)
  }, [])

  return (
    <div className="titlebar">
      <div className="brand">
        <img src="./icon.png" width={21} height={21} alt="BetterPrint" draggable={false} style={{ display: 'block' }} />
        <span className="name">BetterPrint</span>
        <span className="ver">v1.0</span>
      </div>
      <div className="tb-actions">
        <button
          className="theme-toggle"
          onClick={toggleTheme}
          title={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
        </button>
        <button className="tb-btn" onClick={() => window.api.minimize()} title="最小化">
          <Icon name="min" size={15} />
        </button>
        <button className="tb-btn" onClick={() => window.api.toggleMaximize()} title={maximized ? '向下还原' : '最大化'}>
          <Icon name={maximized ? 'restore' : 'max'} size={13} />
        </button>
        <button className="tb-btn close" onClick={() => window.api.close()} title="关闭">
          <Icon name="close" size={14} />
        </button>
      </div>
    </div>
  )
}
