// Runs on your 2%Ai page (2pct.app). Hands the copied chats to the app in that tab and reports what it did.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.kind !== 'deliver') return
  const id = String(Date.now())
  const timer = setTimeout(() => {
    window.removeEventListener('message', onMessage)
    sendResponse({ ok: false, reason: 'no-answer' })
  }, 180000)
  function onMessage(e) {
    const d = e.data
    if (e.source !== window || !d || d.source !== '2pct-app' || d.id !== id) return
    clearTimeout(timer)
    window.removeEventListener('message', onMessage)
    sendResponse(Object.assign({ ok: false }, d.result))
  }
  window.addEventListener('message', onMessage)
  window.postMessage({ source: '2pct-chat-grabber', kind: 'chats', id, json: msg.json }, window.location.origin)
  return true
})
