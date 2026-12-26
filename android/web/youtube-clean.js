(function () {
  // Takes ads out of YouTube's own instructions to its player, before the player reads them
  var bad = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams']; function prune(o) { if (o && typeof o === 'object') { for (var i = 0; i < bad.length; i++) if (bad[i] in o) delete o[bad[i]]; if (o.playerResponse && typeof o.playerResponse === 'object') prune(o.playerResponse); } return o; }
  var parse = JSON.parse; JSON.parse = function () { return prune(parse.apply(this, arguments)); };
  var json = Response.prototype.json; Response.prototype.json = function () { return json.apply(this, arguments).then(prune); };
  ['ytInitialPlayerResponse', 'playerResponse'].forEach(function (n) { var v; try { Object.defineProperty(window, n, { configurable: true, get: function () { return v; }, set: function (x) { v = prune(x); } }); } catch (e) { } });
  var css = document.createElement('style'); css.textContent = 'ytm-reel-shelf-renderer,ytm-shorts-lockup-view-model,a[href^="/shorts"],.ytp-ad-module,.video-ads,ytm-promoted-sparkles-web-renderer,ad-slot-renderer{display:none!important}'; (document.head || document.documentElement).appendChild(css);
  setInterval(function () { var p = document.querySelector('.html5-video-player.ad-showing'), v = p && p.querySelector('video'), s = document.querySelector('.ytp-ad-skip-button,.ytp-skip-ad-button,.ytp-ad-skip-button-modern'); if (s) s.click(); else if (v && isFinite(v.duration)) v.currentTime = v.duration; }, 400);
})();
