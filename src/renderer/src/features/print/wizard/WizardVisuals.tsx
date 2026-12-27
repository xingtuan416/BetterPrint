function InkLines() {
  return (
    <div className="ink-lines">
      <i style={{ width: '74%' }} />
      <i style={{ width: '90%' }} />
      <i style={{ width: '62%' }} />
      <i style={{ width: '82%' }} />
      <i style={{ width: '48%' }} />
    </div>
  )
}

/** 翻面动画：纸张从右侧翻向左侧，完全容纳于舞台盒内无裁切 */
export function FlipAnimation() {
  return (
    <div className="flip-stage" aria-hidden>
      <div className="flip-axis" />
      <div className="flip-book">
        <div className="flip-under">
          <InkLines />
        </div>
        <div className="flip-sheet">
          <div className="flip-face front">
            <InkLines />
          </div>
          <div className="flip-face back">
            <span>空白面</span>
          </div>
        </div>
      </div>
    </div>
  )
}

/** 出纸方向示意：打印机托盘 + 纸叠 + 印刷面高亮 + 朝向箭头（纯矢量无重叠文字） */
export function FaceGlyph({ down }: { down: boolean }) {
  return (
    <svg width="56" height="40" viewBox="0 0 56 40" fill="none" aria-hidden>
      {/* 出纸托盘底座 */}
      <path
        d="M6 34h28l4-4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.35"
      />
      {/* 底层纸张 */}
      <rect x="9" y="25" width="22" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.3" opacity="0.32" />
      {/* 顶层纸张 */}
      <rect x="9" y="13" width="22" height="9" rx="2" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.5" />
      {/* 印刷面粗线（朝下则在底部，朝上则在顶部） */}
      <line
        x1="12"
        y1={down ? 20 : 15}
        x2="28"
        y2={down ? 20 : 15}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* 朝向箭头 */}
      {down ? (
        <path
          d="M44 12v14m0 0-4-4m4 4 4-4"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M44 26V12m0 0-4 4m4-4 4 4"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}
