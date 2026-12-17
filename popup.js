const st = document.getElementById('st')
const up = document.getElementById('up')
const current = chrome.runtime.getManifest().version
document.getElementById('ver').textContent = 'v' + current

chrome.runtime.onMessage.addListener((m) => { if (m && m.kind === 'progress') st.textContent = m.text })

document.getElementById('go').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab || !/^https:\/\/(claude\.ai|chatgpt\.com|chat\.openai\.com)\//.test(tab.url || '')) {
    st.textContent = 'Open claude.ai or chatgpt.com in this tab first.'
    return
  }
  const msg = { kind: 'run', chats: document.getElementById('chats').checked, projects: document.getElementById('projects').checked }
  try {
    await chrome.tabs.sendMessage(tab.id, msg)
    st.textContent = 'Started. You can leave this popup open.'
  } catch (e) {
    st.textContent = 'Reload the chat tab once, then try again.'
  }
})

// Sends the newest grab of each site (kept in this browser) to the open 2%Ai tab. Add-only on the app side.
document.getElementById('push').addEventListener('click', async () => {
  const got = await chrome.storage.local.get(['last_claude', 'last_chatgpt'])
  const sets = [['Claude', got.last_claude], ['ChatGPT', got.last_chatgpt]].filter(([, v]) => v && v.json)
  if (!sets.length) { st.textContent = 'Nothing grabbed yet. Press the copy button on claude.ai or chatgpt.com first.'; return }
  const lines = []
  for (const [name, v] of sets) {
    st.textContent = `Sending ${name}…`
    let r
    try { r = await chrome.runtime.sendMessage({ kind: 'deliver', json: v.json }) } catch (e) { r = { ok: false, reason: 'error' } }
    if (r && r.ok) lines.push(`${name}: ${r.added} added, ${r.skipped} already there.`)
    else if (r && r.reason === 'no-tab') { st.textContent = 'Open 2pct.app in another tab, then press this again.'; return }
    else if (r && r.reason === 'no-bridge') { st.textContent = 'Reload your 2pct.app tab once, then press this again.'; return }
    else lines.push(`${name}: 2%Ai did not take it${r && r.error ? ' (' + r.error + ')' : ''}.`)
  }
  st.textContent = lines.join(' ')
})

// Opens the folder with the newest file this extension saved; the Downloads folder when there is none yet.
document.getElementById('show').addEventListener('click', async () => {
  const items = await chrome.downloads.search({ orderBy: ['-startTime'], limit: 50 })
  const mine = items.find((d) => /(claude|chatgpt)-(conversations|projects)-/.test(d.filename || ''))
  if (mine) chrome.downloads.show(mine.id)
  else chrome.downloads.showDefaultFolder()
})

document.getElementById('check').addEventListener('click', async () => {
  const { REPO, BRANCH, PATH } = GRABBER_CONFIG
  if (!REPO) {
    up.textContent = 'No update address is set yet.'
    return
  }
  up.textContent = 'Checking…'
  try {
    const url = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${PATH ? PATH + '/' : ''}manifest.json?t=${Date.now()}`
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) throw new Error('status ' + res.status)
    const latest = (await res.json()).version
    if (GrabberLib.isNewer(latest, current)) {
      up.innerHTML = `Version ${latest} is ready. <a id="dl" href="#">Download it</a>, replace the files in your chat-grabber folder, then press Reload.`
      document.getElementById('dl').addEventListener('click', (e) => {
        e.preventDefault()
        chrome.tabs.create({ url: `https://github.com/${REPO}/archive/refs/heads/${BRANCH}.zip` })
      })
    } else {
      up.textContent = `You have the latest version (${current}).`
    }
  } catch (e) {
    up.textContent = 'Could not check: ' + e.message
  }
})

// After the files are replaced, this loads the new version.
document.getElementById('reload').addEventListener('click', () => chrome.runtime.reload())
