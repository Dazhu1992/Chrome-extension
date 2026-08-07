// content script: enhanced sniffing + inject page script for MSE/XHR/fetch monitoring
(function () {
  const BTN_CLASS = 'stream-sniffer-add-btn';
  const TOOLTIP_CLASS = 'stream-sniffer-tooltip';

  // inject page script (for monkey-patching fetch/XHR/MediaSource in page context)
  function injectPageScript() {
    try {
      const s = document.createElement('script');
      s.src = chrome.runtime.getURL('page-inject.js');
      s.onload = () => s.remove();
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {
      console.warn('failed to inject page script', e);
    }
  }

  injectPageScript();

  // create + button with SVG icon
  function createAddButton(targetEl) {
    if (targetEl.dataset.snifferAttached) return;
    targetEl.dataset.snifferAttached = '1';

    const wrapper = document.createElement('div');
    wrapper.className = 'stream-sniffer-wrapper';
    wrapper.style.position = 'absolute';
    wrapper.style.zIndex = 2147483647;
    wrapper.style.pointerEvents = 'none';

    const btn = document.createElement('button');
    btn.className = BTN_CLASS;
    btn.style.pointerEvents = 'auto';

    const img = document.createElement('img');
    img.src = chrome.runtime.getURL('icons/icon.svg');
    img.alt = '+';
    img.style.width = '18px';
    img.style.height = '18px';
    img.style.display = 'block';
    img.style.objectFit = 'contain';
    btn.appendChild(img);

    const tip = document.createElement('div');
    tip.className = TOOLTIP_CLASS;
    tip.textContent = '加入播放列表 (或选中媒体后按 Ctrl+Shift+A)';
    tip.style.pointerEvents = 'none';
    tip.style.display = 'none';

    wrapper.appendChild(btn);
    wrapper.appendChild(tip);
    document.body.appendChild(wrapper);

    function positionButton() {
      const rect = targetEl.getBoundingClientRect();
      wrapper.style.left = (window.scrollX + rect.right - 48) + 'px';
      wrapper.style.top = (window.scrollY + rect.top + 8) + 'px';
    }

    positionButton();

    btn.addEventListener('mouseenter', () => { tip.style.display = 'block'; });
    btn.addEventListener('mouseleave', () => { tip.style.display = 'none'; });

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();

      let src = targetEl.currentSrc || targetEl.src;
      if ((!src || src === '') && targetEl.querySelector) {
        const s = targetEl.querySelector('source');
        if (s) src = s.src || s.getAttribute('src');
      }

      let title = '';
      if (targetEl.getAttribute('aria-label')) title = targetEl.getAttribute('aria-label');
      else if (targetEl.getAttribute('title')) title = targetEl.getAttribute('title');
      else if (targetEl.closest && targetEl.closest('figure') && targetEl.closest('figure').querySelector('figcaption')) {
        title = targetEl.closest('figure').querySelector('figcaption').innerText.trim();
      }
      if (!title) title = document.title || window.location.hostname;
      const item = {
        src: src || '',
        type: targetEl.tagName.toLowerCase(),
        title,
        pageUrl: window.location.href,
        time: Date.now()
      };
      chrome.runtime.sendMessage({type: 'ADD_MEDIA', item}, (resp) => {
        if (resp && resp.ok) {
          btn.textContent = '✓';
          setTimeout(()=>{ btn.innerHTML = ''; btn.appendChild(img); }, 1000);
        } else if (resp && resp.reason === 'duplicate') {
          btn.textContent = '已在列表';
          setTimeout(()=>{ btn.innerHTML = ''; btn.appendChild(img); }, 1200);
        } else {
          btn.textContent = '错误';
          setTimeout(()=>{ btn.innerHTML = ''; btn.appendChild(img); }, 1000);
        }
      });
    });

    // reposition on scroll/resize or when element moves
    const ro = new ResizeObserver(positionButton);
    ro.observe(targetEl);
    window.addEventListener('scroll', positionButton, true);
    window.addEventListener('resize', positionButton);
    const intervalId = setInterval(positionButton, 1000);

    // 清理
    const mo = new MutationObserver(() => {
      if (!document.contains(targetEl)) {
        ro.disconnect();
        mo.disconnect();
        clearInterval(intervalId);
        if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
      }
    });
    mo.observe(document.documentElement, {childList: true, subtree: true});
  }

  function scanAndAttach(root = document) {
    const nodes = root.querySelectorAll('video, audio');
    nodes.forEach(createAddButton);
  }

  // 初次扫描
  scanAndAttach();

  // 动态监听
  const pageMo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.addedNodes && m.addedNodes.length) {
        m.addedNodes.forEach(n => {
          try {
            if (n.nodeType === 1) {
              if (n.matches && (n.matches('video') || n.matches('audio'))) {
                createAddButton(n);
              } else {
                scanAndAttach(n);
              }
            }
          } catch (e) {}
        });
      }
    }
  });
  pageMo.observe(document.documentElement, {childList: true, subtree: true});

  // Hotkey: Ctrl+Shift+A to add focused media
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyA') {
      const focused = document.activeElement;
      if (focused && (focused.tagName === 'VIDEO' || focused.tagName === 'AUDIO')) {
        e.preventDefault();
        const el = focused;
        let src = el.currentSrc || el.src;
        if ((!src || src === '') && el.querySelector) {
          const s = el.querySelector('source');
          if (s) src = s.src || s.getAttribute('src');
        }
        let title = '';
        if (el.getAttribute('aria-label')) title = el.getAttribute('aria-label');
        else if (el.getAttribute('title')) title = el.getAttribute('title');
        else if (el.closest && el.closest('figure') && el.closest('figure').querySelector('figcaption')) {
          title = el.closest('figure').querySelector('figcaption').innerText.trim();
        }
        if (!title) title = document.title || window.location.hostname;
        const item = {
          src: src || '',
          type: el.tagName.toLowerCase(),
          title,
          pageUrl: window.location.href,
          time: Date.now()
        };
        chrome.runtime.sendMessage({type: 'ADD_MEDIA', item}, (resp) => {
          console.log('Stream Sniffer: added via hotkey', resp);
        });
      }
    }
  }, false);

  // --- New: handle media candidates from background via webRequest ---
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg) return;
    if (msg.type === 'STREAM_SNIFFER_MEDIA_CANDIDATE') {
      const cand = msg.candidate;
      // Try to match to a media element on the page
      const matched = matchCandidateToMediaElement(cand);
      if (matched) {
        const item = {
          src: matched.src || cand.url,
          type: matched.type || 'video',
          title: document.title || window.location.hostname,
          pageUrl: location.href,
          time: Date.now()
        };
        chrome.runtime.sendMessage({type: 'ADD_MEDIA', item});
      } else {
        // If no element matched, still offer the raw URL to user via small console/log
        console.log('Stream Sniffer discovered media candidate:', cand.url);
        // Optionally we could surface a small UI prompt to let user add
      }
    }
  });

  function matchCandidateToMediaElement(cand) {
    const vids = Array.from(document.querySelectorAll('video, audio'));
    vids.sort((a,b) => (scoreElement(b) - scoreElement(a)));
    for (const el of vids) {
      const srcs = new Set();
      if (el.currentSrc) srcs.add(el.currentSrc);
      if (el.src) srcs.add(el.src);
      const sources = el.querySelectorAll && el.querySelectorAll('source');
      if (sources) for (const s of sources) if (s.src) srcs.add(s.src);

      for (const s of srcs) {
        if (!s) continue;
        if (s === cand.url) return { el, src: s, type: el.tagName.toLowerCase() };
        try {
          if (cand.url.includes(s) || s.includes(cand.url) || (new URL(s, location.href).href === cand.url)) {
            return { el, src: s, type: el.tagName.toLowerCase() };
          }
        } catch (e){}
      }

      // resource timing heuristic
      const perf = performance.getEntriesByType('resource').find(r => r.name && cand.url && r.name.includes(cand.url));
      if (perf) return { el, src: el.currentSrc || el.src || cand.url, type: el.tagName.toLowerCase() };
    }
    return null;
  }

  function scoreElement(el) {
    try {
      const r = el.getBoundingClientRect();
      const area = (r.width || 0) * (r.height || 0);
      const inView = r.bottom > 0 && r.right > 0 && r.left < (innerWidth || document.documentElement.clientWidth) && r.top < (innerHeight || document.documentElement.clientHeight);
      const playing = !el.paused;
      return (inView ? 4 : 0) + (area > 30000 ? 2 : 0) + (playing ? 8 : 0);
    } catch(e) { return 0; }
  }

  // --- New: listen to page messages from injected script (MSE/fetch/XHR hooks)
  window.addEventListener('message', (ev) => {
    if (!ev.data) return;
    const d = ev.data;
    if (d && d.type === 'STREAM_SNIPPER_SEGMENT') {
      // Received a segment or playlist fetch observed in page
      const url = d.url;
      // Try to match to elements
      const matched = matchCandidateToMediaElement({ url });
      if (matched) {
        const item = { src: matched.src || url, type: matched.type || 'video', title: document.title || window.location.hostname, pageUrl: location.href, time: Date.now() };
        chrome.runtime.sendMessage({type: 'ADD_MEDIA', item});
      } else {
        console.log('page-inject reported media fetch:', url);
      }
    }
  }, false);

})();
