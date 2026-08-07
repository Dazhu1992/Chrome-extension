// page-inject.js
// Runs in page context. Monkey-patch fetch and XHR to notify content script about media-related requests.
(function(){
  try {
    const MEDIA_RE = /\.(m3u8|mpd|m4s|ts|mp4|m4v|webm|m3u|mkv|m4a|aac|mp3|wav)(?:[?#].*)?$/i;
    const HLS_RE = /m3u8($|\?)/i;

    function notify(url){
      try{window.postMessage({type:'STREAM_SNIPPER_SEGMENT', url}, '*');}catch(e){}
    }

    // patch fetch
    const _fetch = window.fetch;
    window.fetch = function(input, init){
      try{
        const url = typeof input === 'string' ? input : input && input.url;
        if (url && (MEDIA_RE.test(url) || HLS_RE.test(url) || /player|segment|fragment/i.test(url))) notify(url);
      }catch(e){}
      return _fetch.apply(this, arguments);
    };

    // patch XHR
    const _open = XMLHttpRequest.prototype.open;
    const _send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url){
      this.__ss_url = url;
      return _open.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function(body){
      try{ if (this.__ss_url && (MEDIA_RE.test(this.__ss_url) || HLS_RE.test(this.__ss_url))) notify(this.__ss_url); }catch(e){}
      return _send.apply(this, arguments);
    };

    // patch MediaSource.addSourceBuffer - notify when a sourceBuffer is created
    if ('MediaSource' in window && MediaSource.prototype.addSourceBuffer){
      const _add = MediaSource.prototype.addSourceBuffer;
      MediaSource.prototype.addSourceBuffer = function(mime){
        try{ window.postMessage({type:'STREAM_SNIPPER_MSE', mime}, '*'); }catch(e){}
        return _add.apply(this, arguments);
      };
    }
  } catch (e) {
    console.warn('page-inject error', e);
  }
})();
