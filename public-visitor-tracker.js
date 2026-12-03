(function () {
  if (typeof window === 'undefined' || window.__crearVisitorTrackerLoaded) return;
  window.__crearVisitorTrackerLoaded = true;

  var WORKER_BASE = 'https://so-ar-copiloto.jose-sanchez-e01.workers.dev';
  var EVENT_URL = WORKER_BASE + '/public/visitor-event';
  var LEAD_URL = WORKER_BASE + '/public/visitor-lead';

  function getOrCreateVisitorId() {
    try {
      var existing = localStorage.getItem('crear_psl_visitor_id');
      if (existing && /^[a-zA-Z0-9_-]{6,72}$/.test(existing)) return existing;
      var generated = 'vis_' + (window.crypto && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
        : (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)));
      localStorage.setItem('crear_psl_visitor_id', generated);
      return generated;
    } catch (_) {
      return 'vis_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }
  }

  function getOrCreateSessionId() {
    try {
      var sid = sessionStorage.getItem('crear_psl_session_id');
      if (sid && sid.length >= 6) return sid;
      sid = 'ses_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      sessionStorage.setItem('crear_psl_session_id', sid);
      return sid;
    } catch (_) {
      return 'ses_' + Date.now().toString(36);
    }
  }

  function getUtm() {
    var out = {};
    try {
      var sp = new URLSearchParams(window.location.search || '');
      ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) {
        var v = sp.get(k);
        if (v) out[k] = v;
      });
    } catch (_) {}
    return out;
  }

  var visitorId = getOrCreateVisitorId();
  var sessionId = getOrCreateSessionId();
  var utm = getUtm();

  function sendEvent(eventType, label, detail, secondsDelta, useBeacon) {
    var payload = {
      visitorId: visitorId,
      sessionId: sessionId,
      eventType: eventType || 'interaction',
      pagePath: window.location.pathname || '/',
      pageTitle: document.title || '',
      label: label || '',
      detail: detail || '',
      secondsDelta: secondsDelta || 0,
      referrer: document.referrer || '',
      screen: (window.screen && window.screen.width ? window.screen.width + 'x' + window.screen.height : ''),
      language: navigator.language || '',
      utm: utm
    };
    var body = JSON.stringify(payload);
    if (useBeacon && navigator.sendBeacon) {
      try {
        var blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon(EVENT_URL, blob)) return;
      } catch (_) {}
    }
    try {
      fetch(EVENT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        keepalive: Boolean(useBeacon)
      }).catch(function () {});
    } catch (_) {}
  }

  window.__crearTrackEvent = sendEvent;
  window.__crearSubmitLead = function (data) {
    return fetch(LEAD_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorId: visitorId,
        sessionId: sessionId,
        pagePath: window.location.pathname || '/',
        pageTitle: document.title || '',
        referrer: document.referrer || '',
        screen: (window.screen && window.screen.width ? window.screen.width + 'x' + window.screen.height : ''),
        language: navigator.language || '',
        utm: utm,
        nombre: data.nombre || '',
        whatsapp: data.whatsapp || '',
        email: data.email || '',
        etapaInteres: data.etapaInteres || '',
        horarioPreferido: data.horarioPreferido || '',
        consulta: data.consulta || '',
        autorizoContacto: data.autorizoContacto === true,
        autorizacionTexto: data.autorizacionTexto || ''
      })
    }).then(function (r) { return r.json(); });
  };

  sendEvent('page_view', document.title || window.location.pathname || '/', window.location.href, 0, false);

  var seenSections = {};
  if ('IntersectionObserver' in window) {
    var secObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var key = el.id || el.getAttribute('data-track-section') || '';
        if (!key || seenSections[key]) return;
        seenSections[key] = true;
        var heading = el.querySelector('h1, h2, h3');
        var secTitle = heading ? heading.textContent.trim().slice(0, 90) : key;
        sendEvent('section_view', 'Sección: ' + secTitle, '#' + key, 0, false);
      });
    }, { threshold: 0.35 });
    document.querySelectorAll('section[id], [data-track-section]').forEach(function (el) {
      secObserver.observe(el);
    });
  }

  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('a, button, summary') : null;
    if (!target) return;
    var href = target.getAttribute('href') || '';
    var txt = (target.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 90);
    if (/wa\.me|whatsapp\.com/i.test(href) || target.classList.contains('wa-joyce') || target.classList.contains('wa-dina')) {
      sendEvent('whatsapp_click', 'Clic WhatsApp: ' + (txt || href), href, 0, false);
    } else if (target.tagName === 'SUMMARY') {
      sendEvent('faq_open', 'Abrió FAQ: ' + txt, '', 0, false);
    } else if (target.classList.contains('btn') || target.matches('nav a, header a, .cta, button[data-track]')) {
      sendEvent('cta_click', 'Clic: ' + (txt || href), href, 0, false);
    }
  }, true);

  var lastPingTs = Date.now();
  function flushTimePing(useBeacon) {
    if (document.visibilityState === 'hidden' && !useBeacon) return;
    var now = Date.now();
    var sec = Math.round((now - lastPingTs) / 1000);
    if (sec >= 10) {
      lastPingTs = now;
      sendEvent('time_ping', 'Permanencia en página', sec + 's activos', sec, useBeacon);
    }
  }
  setInterval(function () { flushTimePing(false); }, 25000);
  window.addEventListener('pagehide', function () { flushTimePing(true); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushTimePing(true);
    else lastPingTs = Date.now();
  });
})();
