import React from 'react'

interface ErrorBoundaryState {
  error: Error | null
}

/** 顶层错误边界：防止损坏配置或异常状态将整个桌面应用置为永久白屏 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  private handleReload = (): void => {
    window.location.reload()
  }

  private handleResetAndReload = async (): Promise<void> => {
    try {
      await window.api.saveSettings({ theme: 'light', recents: [] })
    } catch {
      // ignore
    }
    window.location.reload()
  }

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          padding: 32,
          background: 'var(--bg-0, #f5f5f7)',
          color: 'var(--text-1, #1d1d1f)',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          textAlign: 'center'
        }}
      >
        <h2 style={{ fontSize: 18, fontWeight: 600 }}>界面遇到未预期异常</h2>
        <p style={{ maxWidth: 460, fontSize: 13, color: 'var(--text-2, #555)', lineHeight: 1.6 }}>
          {this.state.error.message || '渲染过程中发生未知错误。'}
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid #ccc',
              background: '#fff',
              cursor: 'pointer'
            }}
          >
            重新加载
          </button>
          <button
            type="button"
            onClick={() => void this.handleResetAndReload()}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: '#c98512',
              color: '#fff',
              cursor: 'pointer'
            }}
          >
            重置配置并重载
          </button>
        </div>
      </div>
    )
  }
}
