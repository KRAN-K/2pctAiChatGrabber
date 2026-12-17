// Runs inside your own claude.ai tab, so the requests carry your own sign-in.
// Nothing leaves the browser except the two files you download.
;(function () {
  const L = self.GrabberLib
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  let running = false

  async function getJson(url, tries = 4) {
    for (let i = 0; i < tries; i++) {
      const res = await fetch(url, { credentials: 'include' })
      if (res.status === 429 || res.status >= 500) {
        await sleep(1500 * (i + 1))
        continue
      }
      if (!res.ok) throw new Error(`${res.status} for ${url.replace(/[0-9a-f-]{36}/g, '…')}`)
      return res.json()
    }
    throw new Error('Too many tries. Wait a minute and run it again.')
  }

  function overlay() {
    let el = document.getElementById('twopct-grabber')
    if (!el) {
      el = document.createElement('div')
      el.id = 'twopct-grabber'
      el.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;padding:10px 14px;border-radius:10px;background:#111;color:#fff;font:14px system-ui;box-shadow:0 2px 12px #0008'
      document.body.appendChild(el)
    }
    return el
  }
  function say(text) {
    overlay().textContent = text
    try { chrome.runtime.sendMessage({ kind: 'progress', text }) } catch (e) { /* popup closed */ }
  }

  function save(name, data) {
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }

  // Hands the chats to an open 2%Ai tab. The file is saved either way.
  async function deliver(chats) {
    const site = /chatgpt|openai/.test(location.hostname) ? 'chatgpt' : 'claude'
    try { await chrome.storage.local.set({ ['last_' + site]: { json: JSON.stringify(chats), at: Date.now(), count: chats.length } }) } catch (e) { /* the file is saved anyway */ }
    say('Adding to 2%Ai…')
    let r
    try { r = await chrome.runtime.sendMessage({ kind: 'deliver', json: JSON.stringify(chats) }) } catch (e) { r = { ok: false, reason: 'error' } }
    if (r && r.ok) return `Added ${r.added} new to 2%Ai, ${r.skipped} were already there${r.separate ? `, ${r.separate} continued in 2%Ai got a second copy` : ''}.`
    if (r && r.reason === 'no-tab') return 'File saved. To add it to 2%Ai automatically, open 2pct.app in another tab and press the button again.'
    if (r && r.reason === 'no-bridge') return 'File saved. Reload your 2pct.app tab once, then press the button again.'
    return `File saved. 2%Ai did not take it${r && r.error ? ': ' + r.error : ''}. Import the file in Settings, Data, Import.`
  }

  async function runChatgpt() {
    say('Signing in to ChatGPT…')
    const session = await getJson('/api/auth/session')
    if (!session || !session.accessToken) throw new Error('Not signed in. Sign in to ChatGPT in this tab first.')
    const auth = { Authorization: `Bearer ${session.accessToken}` }
    const get = async (url) => {
      for (let i = 0; i < 4; i++) {
        const res = await fetch(url, { credentials: 'include', headers: auth })
        if (res.status === 429 || res.status >= 500) { await sleep(1500 * (i + 1)); continue }
        if (!res.ok) throw new Error(`${res.status} for ${url.replace(/[0-9a-f-]{36}/g, '…')}`)
        return res.json()
      }
      throw new Error('Too many tries. Wait a minute and run it again.')
    }
    say('Listing your chats…')
    const page = async (offset, limit, extra) => ((await get(`/backend-api/conversations?offset=${offset}&limit=${limit}&order=updated${extra}`)).items || [])
    const list = await L.listAll((o, l) => page(o, l, ''), 100, 'id')
    try {
      const archived = await L.listAll((o, l) => page(o, l, '&is_archived=true'), 100, 'id')
      const have = new Set(list.map((x) => x.id))
      for (const a of archived) if (!have.has(a.id)) list.push(a)
    } catch (e) { /* archived chats are a bonus */ }
    const out = []
    let failed = 0
    for (let i = 0; i < list.length; i++) {
      say(`Chat ${i + 1} of ${list.length}`)
      try { out.push(L.toChatgptExport(await get(`/backend-api/conversation/${list[i].id}`))) } catch (e) { failed += 1 }
      await sleep(400)
    }
    save(`chatgpt-conversations-${new Date().toISOString().slice(0, 10)}.json`, out)
    const added = await deliver(out)
    say(`Saved ${out.length} chats${failed ? `, ${failed} could not be read` : ''}. ${added}`)
  }

  async function run(opts) {
    if (running) return
    running = true
    try {
      if (/chatgpt\.com|openai\.com/.test(location.hostname)) { await runChatgpt(); return }
      say('Finding your account…')
      const org = L.pickOrg(await getJson('/api/organizations'))
      if (!org) throw new Error('Not signed in. Sign in to claude.ai in this tab first.')
      const base = `/api/organizations/${org}`
      const stamp = new Date().toISOString().slice(0, 10)

      if (opts.chats) {
        say('Listing your chats…')
        const list = await L.listAll((offset, limit) => getJson(`${base}/chat_conversations?limit=${limit}&offset=${offset}`), 100)
        const out = []
        let failed = 0
        for (let i = 0; i < list.length; i++) {
          say(`Chat ${i + 1} of ${list.length}`)
          try {
            const full = await getJson(`${base}/chat_conversations/${list[i].uuid}?tree=True&rendering_mode=messages&render_all_tools=true`)
            out.push(L.toExportConversation(full))
          } catch (e) {
            failed += 1
          }
          await sleep(250)
        }
        save(`claude-conversations-${stamp}.json`, out)
        const added = await deliver(out)
        say(`Saved ${out.length} chats${failed ? `, ${failed} could not be read` : ''}. ${added}`)
        await sleep(1500)
      }

      if (opts.projects) {
        say('Listing your projects…')
        const list = await L.listAll((offset, limit) => getJson(`${base}/projects?limit=${limit}&offset=${offset}`), 100)
        const out = []
        for (let i = 0; i < list.length; i++) {
          say(`Project ${i + 1} of ${list.length}`)
          let docs = []
          try { docs = await getJson(`${base}/projects/${list[i].uuid}/docs`) } catch (e) { /* a project without readable docs still keeps its name and instructions */ }
          out.push(L.toExportProject(list[i], docs))
          await sleep(250)
        }
        save(`claude-projects-${stamp}.json`, out)
        say(`Saved ${out.length} projects.`)
      }
      say('Done. Check your Downloads folder.')
    } catch (e) {
      say(`Stopped: ${e.message}`)
    } finally {
      running = false
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.kind === 'run') void run({ chats: !!msg.chats, projects: !!msg.projects })
  })
})()
