// Passes the copied chats from the Claude or ChatGPT tab to an open 2%Ai tab (2pct.app).
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.kind !== 'deliver') return
  ;(async () => {
    const tabs = await chrome.tabs.query({ url: 'https://2pct.app/*' })
    if (!tabs.length) return sendResponse({ ok: false, reason: 'no-tab' })
    try {
      sendResponse(await chrome.tabs.sendMessage(tabs[0].id, { kind: 'deliver', json: msg.json }))
    } catch (e) {
      sendResponse({ ok: false, reason: 'no-bridge' })
    }
  })()
  return true
})
