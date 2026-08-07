(function(){
  // Minimal UI bindings for the new player layout
  const video = document.getElementById('mediaElement');
  if(!video) return;

  const bigPlay = document.getElementById('bigPlay');
  const playToggle = document.getElementById('playToggle');
  const progress = document.getElementById('progress');
  const timeLeft = document.getElementById('time-left');
  const timeRight = document.getElementById('time-right');
  const volume = document.getElementById('volume');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const rewindBtn = document.getElementById('rewindBtn');
  const forwardBtn = document.getElementById('forwardBtn');
  const fullscreenBtn = document.getElementById('fullscreenBtn');

  let dragging = false;

  function fmt(t){ if(!isFinite(t)) return '00:00'; t = Math.floor(t); const m = Math.floor(t/60); const s = t%60; return `${m<10?'0'+m:m}:${s<10?'0'+s:s}`; }

  function updateTimeUI(){
    if(!dragging){
      progress.max = isFinite(video.duration)?video.duration:0;
      progress.value = isFinite(video.currentTime)?video.currentTime:0;
      timeLeft.textContent = fmt(video.currentTime || 0);
      timeRight.textContent = isFinite(video.duration) ? fmt(video.duration) : '00:00';
    }
    playToggle.textContent = video.paused ? '▶' : '⏸';
  }

  function togglePlay(){
    if(video.src === '' || video.readyState === 0){
      video.play().catch(()=>{});
    } else {
      video.paused ? video.play().catch(()=>{}) : video.pause();
    }
    updateTimeUI();
  }

  bigPlay?.addEventListener('click', togglePlay);
  playToggle?.addEventListener('click', togglePlay);

  video.addEventListener('play', updateTimeUI);
  video.addEventListener('pause', updateTimeUI);
  video.addEventListener('timeupdate', updateTimeUI);
  video.addEventListener('loadedmetadata', updateTimeUI);

  progress?.addEventListener('input', ()=>{ dragging = true; timeLeft.textContent = fmt(progress.value); });
  progress?.addEventListener('change', ()=>{ video.currentTime = parseFloat(progress.value); dragging = false; updateTimeUI(); });

  volume?.addEventListener('input', ()=>{ video.volume = parseFloat(volume.value); });

  rewindBtn?.addEventListener('click', ()=>{ video.currentTime = Math.max(0, video.currentTime - 5); });
  forwardBtn?.addEventListener('click', ()=>{ video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 5); });

  fullscreenBtn?.addEventListener('click', async ()=>{
    try{
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch(e){console.warn(e)}
  });

  // HLS helper
  window.streamSnifferLoadSource = function(url){
    if(window.Hls && url.endsWith('.m3u8')){
      try{ if(window.hlsInstance) window.hlsInstance.destroy(); window.hlsInstance = new Hls(); window.hlsInstance.attachMedia(video); window.hlsInstance.on(Hls.Events.MEDIA_ATTACHED, ()=>{ window.hlsInstance.loadSource(url); }); }
      catch(e){ video.src = url; }
    } else { video.src = url; }
  }

})();
