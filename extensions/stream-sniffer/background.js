// background service worker (Manifest V3)
chrome.action.onClicked.addListener(() => {
  openOrFocusPlayer();
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'open-player') {
    openOrFocusPlayer();
  }
});

function openOrFocusPlayer() {
  const url = chrome.runtime.getURL('player.html');
  chrome.tabs.query({url: url + '*'}, (tabs) => {
    if (tabs && tabs.length > 0) {
      chrome.tabs.update(tabs[0].id, {active: true});
    } else {
      chrome.tabs.create({url});
    }
  });
}

// 接收来自 content script 的添加请求，保存到 storage，并通知 player 页面
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'ADD_MEDIA') {
    const item = message.item; // {src, type, title, pageUrl, time}
    chrome.storage.local.get({playlist: []}, (res) => {
      const playlist = res.playlist || [];
      // 简单去重：相同 src 则忽略（但允许没有 src 的项存在）
      if (item.src && playlist.some(p => p.src === item.src)) {
        sendResponse({ok: false, reason: 'duplicate'});
      } else {
        playlist.push(item);
        chrome.storage.local.set({playlist}, () => {
          // 通知所有扩展页面（包括 player）更新
          chrome.runtime.sendMessage({type: 'PLAYLIST_UPDATED', playlist});
          sendResponse({ok: true});
        });
        return true; // 异步响应
      }
    });
    return true;
  }
});

// --- New: webRequest-based media detection to discover streams more reliably ---
const MEDIA_CONTENT_TYPES = [
  /^video\//i,
  /^audio\//i,
  /application\/vnd\.apple\.mpegurl/i,
  /application\/x-mpegurl/i,
  /application\/dash\+xml/i
];
const MEDIA_EXTS = /\.(m3u8|mpd|m4s|ts|mp4|m4v|webm|m3u|mkv|m4a|aac|mp3|wav)(?:[\?#].*)?$/i;

function extractContentType(responseHeaders) {
  if (!responseHeaders) return null;
  for (const h of responseHeaders) {
    if (h && h.name && h.name.toLowerCase() === 'content-type') {
      return h.value || null;
    }
  }
  return null;
}

chrome.webRequest.onResponseStarted.addListener((details) => {
  try {
    const { tabId, frameId, url, responseHeaders } = details;
    if (tabId < 0) return; // ignore background requests

    const contentType = extractContentType(responseHeaders);
    const isMediaByType = contentType && MEDIA_CONTENT_TYPES.some(rx => rx.test(contentType));
    const isMediaByExt = MEDIA_EXTS.test(url);

    if (isMediaByType || isMediaByExt) {
      const candidate = { url, contentType, tabId, frameId, time: Date.now() };
      // forward candidate to content script in that tab
      chrome.tabs.sendMessage(tabId, { type: 'STREAM_SNIFFER_MEDIA_CANDIDATE', candidate }, () => { /* ignore errors */ });
    }
  } catch (e) {
    console.error('stream-sniffer webRequest error', e);
  }
}, { urls: ["<all_urls>"] }, ["responseHeaders"]);
