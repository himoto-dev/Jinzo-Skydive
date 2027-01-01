// The window can be hidden by the global shortcut or by leaving practice. Keep
// one process and let a second launch bring the existing window back.
export function claimSingleInstance(app, reveal) {
  if (app.requestSingleInstanceLock() === false) return false
  app.on('second-instance', () => reveal?.())
  return true
}

// Pass app only when the person asked for the window. On macOS a window alone does not take the
// keyboard: unless the app itself becomes active, the keys still go to the app that was in front.
export function revealWindow(win, { app, platform = process.platform } = {}) {
  if (!win || win.isDestroyed?.()) return false
  if (platform === 'darwin') app?.focus?.({ steal: true })
  if (win.isMinimized?.()) win.restore?.()
  if (!win.isVisible?.()) win.show?.()
  win.focus?.()
  return true
}
