// 内容脚本：发现 <video> 和 <audio> 元素并为每个插入一个 + 按钮（增强版，使用自定义图标）
(function () {
  const BTN_CLASS = 'stream-sniffer-add-btn';
  const TOOLTIP_CLASS = 'stream-sniffer-tooltip';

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

    // 使用扩展内的 SVG 图标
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
          // 临时显示对勾，之后恢复图标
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

  // 快捷键：当焦点在 video/audio 上，按 Ctrl+Shift+A 会把当前媒体加入播放列表
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyA') {
      const focused = document.activeElement;
      if (focused && (focused.tagName === 'VIDEO' || focused.tagName === 'AUDIO')) {
        e.preventDefault();
        // 复用上面逻辑：触发添加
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
          // 轻微提示（控制台）
          console.log('Stream Sniffer: added via hotkey', resp);
        });
      }
    }
  }, false);

})();
