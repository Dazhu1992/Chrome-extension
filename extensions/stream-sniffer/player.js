// Player 页逻辑（增强版：shuffle、loop、导入导出、命名播放列表、拖拽排序）
const playlistEl = document.getElementById('playlist');
const mediaEl = document.getElementById('mediaElement');
const currentTitleEl = document.getElementById('currentTitle');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const clearBtn = document.getElementById('clearBtn');
const shuffleBtn = document.getElementById('shuffleBtn');
const loopModeSel = document.getElementById('loopMode');
const importBtn = document.getElementById('importBtn');
const exportBtn = document.getElementById('exportBtn');
const importFile = document.getElementById('importFile');
const playlistNameInput = document.getElementById('playlistNameInput');
const saveNamedBtn = document.getElementById('saveNamedBtn');
const namedSelect = document.getElementById('namedSelect');
const loadNamedBtn = document.getElementById('loadNamedBtn');
const deleteNamedBtn = document.getElementById('deleteNamedBtn');

let playlist = [];
let currentIndex = 0;
let shuffle = false;
let loopMode = 'none'; // 'none' | 'one' | 'all'
let draggingIndex = null;

function renderPlaylist() {
  playlistEl.innerHTML = '';
  playlist.forEach((item, idx) => {
    const div = document.createElement('div');
    div.className = 'playlist-item';
    div.draggable = true;
    div.dataset.index = idx;

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.innerHTML = `<div><strong>${escapeHtml(item.title || item.src || '(未知)')}</strong></div>
                      <div style="font-size:12px;color:#666">${escapeHtml(item.pageUrl || '')}</div>`;

    const actions = document.createElement('div');

    const playBtn = document.createElement('button');
    playBtn.textContent = '播放';
    playBtn.className = 'small';
    playBtn.addEventListener('click', () => playIndex(idx));

    const removeBtn = document.createElement('button');
    removeBtn.textContent = '移除';
    removeBtn.className = 'small';
    removeBtn.addEventListener('click', () => {
      playlist.splice(idx,1);
      chrome.storage.local.set({playlist}, () => {
        renderPlaylist();
      });
    });

    actions.appendChild(playBtn);
    actions.appendChild(removeBtn);

    div.appendChild(meta);
    div.appendChild(actions);
    playlistEl.appendChild(div);

    // 拖拽事件
    div.addEventListener('dragstart', (e) => {
      draggingIndex = idx;
      div.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    div.addEventListener('dragend', (e) => {
      draggingIndex = null;
      div.classList.remove('dragging');
    });
    div.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    div.addEventListener('drop', (e) => {
      e.preventDefault();
      const targetIndex = parseInt(div.dataset.index, 10);
      if (draggingIndex === null || isNaN(targetIndex)) return;
      const item = playlist.splice(draggingIndex, 1)[0];
      playlist.splice(targetIndex, 0, item);
      chrome.storage.local.set({playlist}, () => {
        renderPlaylist();
      });
    });
  });
}

function playIndex(idx) {
  if (!playlist || playlist.length === 0) return;
  if (idx < 0) idx = 0;
  if (idx >= playlist.length) idx = playlist.length - 1;
  currentIndex = idx;
  const item = playlist[currentIndex];
  currentTitleEl.textContent = item.title || item.src || '(未知)';

  // 如果 Hls.js 已注入并且是 m3u8，尝试使用 Hls
  if (item.src && item.src.endsWith('.m3u8') && window.Hls && Hls.isSupported()) {
    if (window._hls) {
      window._hls.destroy();
      window._hls = null;
    }
    const hls = new Hls();
    window._hls = hls;
    hls.loadSource(item.src);
    hls.attachMedia(mediaEl);
    hls.on(Hls.Events.MANIFEST_PARSED, function () {
      mediaEl.play().catch(()=>{});
    });
  } else if (item.src && item.src !== '') {
    mediaEl.src = item.src;
    mediaEl.load();
    mediaEl.play().catch(()=>{});
  } else {
    mediaEl.removeAttribute('src');
    alert('该媒体项没有可直接播放的 URL（可能使用 MSE/动态流）。请在源页面播放或使用开发者工具获取实际媒体 URL。\n来源页面：' + item.pageUrl);
  }
}

prevBtn.addEventListener('click', () => {
  if (shuffle) {
    playIndex(Math.floor(Math.random() * playlist.length));
  } else {
    if (currentIndex > 0) playIndex(currentIndex - 1);
  }
});
nextBtn.addEventListener('click', () => {
  if (shuffle) {
    playIndex(Math.floor(Math.random() * playlist.length));
    return;
  }
  if (loopMode === 'one') {
    playIndex(currentIndex); // replay same
    return;
  }
  if (currentIndex < playlist.length - 1) {
    playIndex(currentIndex + 1);
  } else {
    if (loopMode === 'all') {
      playIndex(0);
    } else {
      // 已到末尾
      mediaEl.pause();
    }
  }
});
clearBtn.addEventListener('click', () => {
  if (!confirm('确认清空播放列表？')) return;
  playlist = [];
  chrome.storage.local.set({playlist}, () => {
    renderPlaylist();
    mediaEl.removeAttribute('src');
    currentTitleEl.textContent = '(空)';
  });
});

shuffleBtn.addEventListener('click', () => {
  shuffle = !shuffle;
  shuffleBtn.textContent = 'Shuffle: ' + (shuffle ? '开' : '关');
});

loopModeSel.addEventListener('change', () => {
  loopMode = loopModeSel.value;
});

mediaEl.addEventListener('ended', () => {
  if (loopMode === 'one') {
    mediaEl.currentTime = 0;
    mediaEl.play().catch(()=>{});
    return;
  }
  // 默认行为：下一曲
  nextBtn.click();
});

// 导出播放列表为 JSON（使用 chrome.downloads）
exportBtn.addEventListener('click', async () => {
  const data = JSON.stringify(playlist, null, 2);
  const blob = new Blob([data], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  try {
    const filename = 'playlist-' + (new Date()).toISOString().replace(/[:.]/g, '-') + '.json';
    chrome.downloads.download({url, filename}, () => {
      setTimeout(()=> URL.revokeObjectURL(url), 3000);
    });
  } catch (e) {
    // fallback: create temporary link
    const a = document.createElement('a');
    a.href = url;
    a.download = 'playlist.json';
    a.click();
    setTimeout(()=> URL.revokeObjectURL(url), 3000);
  }
});

// 导入 JSON
importBtn.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const arr = JSON.parse(reader.result);
      if (Array.isArray(arr)) {
        // 合并并存储（避免重复 src）
        chrome.storage.local.get({playlist: []}, (res) => {
          const base = res.playlist || [];
          arr.forEach(item => {
            if (!item || typeof item !== 'object') return;
            if (item.src && base.some(b => b.src === item.src)) return;
            base.push(item);
          });
          playlist = base;
          chrome.storage.local.set({playlist}, () => {
            renderPlaylist();
            alert('导入完成：添加 ' + arr.length + ' 项（重复项已忽略）');
          });
        });
      } else {
        alert('导入文件格式错误：需要 JSON 数组');
      }
    } catch (err) {
      alert('读取文件失败：' + err.message);
    }
    importFile.value = '';
  };
  reader.readAsText(f);
});

// 命名播放列表管理（保存/载入/删除）
function refreshNamedList() {
  chrome.storage.local.get({namedPlaylists: {}}, (res) => {
    const named = res.namedPlaylists || {};
    namedSelect.innerHTML = '<option value="">（选择）</option>';
    Object.keys(named).forEach(k => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = k;
      namedSelect.appendChild(opt);
    });
  });
}
saveNamedBtn.addEventListener('click', () => {
  const name = (playlistNameInput.value || '').trim();
  if (!name) { alert('请输入播放列表名称'); return; }
  chrome.storage.local.get({namedPlaylists: {}}, (res) => {
    const named = res.namedPlaylists || {};
    named[name] = playlist.slice(); // copy
    chrome.storage.local.set({namedPlaylists: named}, () => {
      refreshNamedList();
      alert('已保存 "' + name + '"');
    });
  });
});
loadNamedBtn.addEventListener('click', () => {
  const name = namedSelect.value;
  if (!name) { alert('请选择要载入的命名播放列表'); return; }
  chrome.storage.local.get({namedPlaylists: {}}, (res) => {
    const named = res.namedPlaylists || {};
    const arr = named[name];
    if (!arr) { alert('未找到名为 ' + name + ' 的播放列表'); return; }
    playlist = arr.slice();
    chrome.storage.local.set({playlist}, () => {
      renderPlaylist();
      alert('已载入 "' + name + '"');
    });
  });
});
deleteNamedBtn.addEventListener('click', () => {
  const name = namedSelect.value;
  if (!name) { alert('请选择要删除的命名播放列表'); return; }
  if (!confirm('确认删除 "' + name + '" ?')) return;
  chrome.storage.local.get({namedPlaylists: {}}, (res) => {
    const named = res.namedPlaylists || {};
    delete named[name];
    chrome.storage.local.set({namedPlaylists: named}, () => {
      refreshNamedList();
      alert('已删除 "' + name + '"');
    });
  });
});

// 接收 background 的更新通知
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'PLAYLIST_UPDATED') {
    playlist = msg.playlist || [];
    renderPlaylist();
  }
});

// 初始读取 playlist 与命名列表
chrome.storage.local.get({playlist: [], namedPlaylists: {}}, (res) => {
  playlist = res.playlist || [];
  renderPlaylist();
  refreshNamedList();
});

// 辅助函数
function escapeHtml(s) {
  if (!s) return '';
  return s.replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;"}[m]));
}

// --- BEGIN: UI bindings merged from player.ui.bindings.js ---
(function(){
  // Minimal UI bindings for the new player layout
  if(!mediaEl) return;

  const bigPlay = document.getElementById('bigPlay');
  const playToggle = document.getElementById('playToggle');
  const progress = document.getElementById('progress');
  const timeLeft = document.getElementById('time-left');
  const timeRight = document.getElementById('time-right');
  const volume = document.getElementById('volume');
  const rewindBtn = document.getElementById('rewindBtn');
  const forwardBtn = document.getElementById('forwardBtn');
  const fullscreenBtn = document.getElementById('fullscreenBtn');

  let dragging = false;

  function fmt(t){ if(!isFinite(t)) return '00:00'; t = Math.floor(t); const m = Math.floor(t/60); const s = t%60; return `${m<10?'0'+m:m}:${s<10?'0'+s:s}`; }

  function updateTimeUI(){
    if(!dragging){
      progress.max = isFinite(mediaEl.duration)?mediaEl.duration:0;
      progress.value = isFinite(mediaEl.currentTime)?mediaEl.currentTime:0;
      if(timeLeft) timeLeft.textContent = fmt(mediaEl.currentTime || 0);
      if(timeRight) timeRight.textContent = isFinite(mediaEl.duration) ? fmt(mediaEl.duration) : '00:00';
    }
    if(playToggle) playToggle.textContent = mediaEl.paused ? '▶' : '⏸';
  }

  function togglePlay(){
    if(mediaEl.src === '' || mediaEl.readyState === 0){
      mediaEl.play().catch(()=>{});
    } else {
      mediaEl.paused ? mediaEl.play().catch(()=>{}) : mediaEl.pause();
    }
    updateTimeUI();
  }

  bigPlay?.addEventListener('click', togglePlay);
  playToggle?.addEventListener('click', togglePlay);

  mediaEl.addEventListener('play', updateTimeUI);
  mediaEl.addEventListener('pause', updateTimeUI);
  mediaEl.addEventListener('timeupdate', updateTimeUI);
  mediaEl.addEventListener('loadedmetadata', updateTimeUI);

  progress?.addEventListener('input', ()=>{ dragging = true; if(timeLeft) timeLeft.textContent = fmt(progress.value); });
  progress?.addEventListener('change', ()=>{ mediaEl.currentTime = parseFloat(progress.value); dragging = false; updateTimeUI(); });

  volume?.addEventListener('input', ()=>{ mediaEl.volume = parseFloat(volume.value); });

  rewindBtn?.addEventListener('click', ()=>{ mediaEl.currentTime = Math.max(0, mediaEl.currentTime - 5); });
  forwardBtn?.addEventListener('click', ()=>{ mediaEl.currentTime = Math.min(mediaEl.duration || Infinity, mediaEl.currentTime + 5); });

  fullscreenBtn?.addEventListener('click', async ()=>{
    try{
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch(e){console.warn(e)}
  });

  // HLS helper
  window.streamSnifferLoadSource = function(url){
    if(window.Hls && url.endsWith('.m3u8')){
      try{ if(window.hlsInstance) window.hlsInstance.destroy(); window.hlsInstance = new Hls(); window.hlsInstance.attachMedia(mediaEl); window.hlsInstance.on(Hls.Events.MEDIA_ATTACHED, ()=>{ window.hlsInstance.loadSource(url); }); }
      catch(e){ mediaEl.src = url; }
    } else { mediaEl.src = url; }
  }

})();
// --- END: UI bindings ---
