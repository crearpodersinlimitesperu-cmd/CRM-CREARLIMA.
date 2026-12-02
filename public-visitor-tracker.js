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
  var pagePath = (window.location.pathname || '/') + (window.location.hash ? '' : '');
  var pageTitle = document.title || pagePath;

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

  sendEvent('page_view', pageTitle, window.location.href, 0, false);

  // Observar secciones visibles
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

  // Clics en CTAs, WhatsApp, teléfonos y enlaces relevantes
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

  // Tiempo activo en página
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

  // Widget discreto de contacto autorizado en landings que no traen formulario propio (#crear-lead-form)
  function mountFloatingOptInWidget() {
    if (document.querySelector('script[data-hide-lead-widget="true"]')) return;
    if (document.getElementById('crear-lead-form')) return;
    if (document.getElementById('crear-float-optin')) return;

    var wrap = document.createElement('div');
    wrap.id = 'crear-float-optin';
    wrap.innerHTML = [
      '<style>',
      '#crear-float-optin{position:fixed;right:18px;bottom:18px;z-index:9998;font-family:system-ui,-apple-system,sans-serif}',
      '#crear-float-btn{background:linear-gradient(135deg,#f4d483,#c9962d);color:#140e03;border:none;border-radius:999px;padding:11px 18px;font-weight:800;font-size:13px;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.35);display:flex;align-items:center;gap:8px}',
      '#crear-float-box{display:none;width:min(350px,calc(100vw - 32px));background:#0c111e;color:#f4f1ea;border:1px solid rgba(232,193,100,.4);border-radius:16px;padding:16px;box-shadow:0 22px 54px rgba(0,0,0,.65);margin-bottom:10px}',
      '#crear-float-box.open{display:block}',
      '#crear-float-box input,#crear-float-box select{width:100%;box-sizing:border-box;background:#131a2b;color:#f4f1ea;border:1px solid rgba(255,255,255,.16);border-radius:9px;padding:8px 10px;font-size:13px;margin-top:6px}',
      '#crear-float-box label.chk{display:flex;align-items:flex-start;gap:8px;font-size:11px;line-height:1.4;color:#cbd5e1;margin:10px 0;cursor:pointer}',
      '#crear-float-box label.chk input{width:auto;margin-top:2px}',
      '</style>',
      '<div id="crear-float-box" aria-hidden="true">',
      '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">',
      '    <strong style="font-size:14px;color:#e8c164">¿Quieres que te contactemos?</strong>',
      '    <button type="button" id="crear-float-close" style="background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;line-height:1">&times;</button>',
      '  </div>',
      '  <div style="font-size:12px;color:#94a3b8;margin-bottom:8px">Déjanos tus datos y autoriza contacto directo por WhatsApp o correo.</div>',
      '  <form id="crear-widget-form">',
      '    <input type="text" name="nombre" required placeholder="Tu nombre completo *">',
      '    <input type="tel" name="whatsapp" required placeholder="Tu WhatsApp (ej. +51 999 888 777) *">',
      '    <input type="email" name="email" placeholder="Correo electrónico (opcional)">',
      '    <select name="etapaInteres">',
      '      <option value="Capítulo Uno">Capítulo Uno</option>',
      '      <option value="Capítulo Dos">Capítulo Dos</option>',
      '      <option value="Maestría del Juego">Maestría del Juego</option>',
      '      <option value="Proceso Completo">Proceso Completo</option>',
      '      <option value="Información general">Información general</option>',
      '    </select>',
      '    <label class="chk"><input type="checkbox" name="autorizo" required><span>Autorizo a CREAR Poder Sin Límites (PJ-2026-5545) a contactarme conforme a la Ley N° 29733.</span></label>',
      '    <button type="submit" style="width:100%;background:linear-gradient(135deg,#f4d483,#c9962d);color:#140e03;border:none;border-radius:10px;padding:9px 12px;font-weight:800;font-size:13px;cursor:pointer">Enviar y autorizar contacto</button>',
      '    <div id="crear-widget-msg" style="font-size:12px;margin-top:8px"></div>',
      '  </form>',
      '</div>',
      '<button type="button" id="crear-float-btn">💬 Déjanos tus datos</button>'
    ].join('');
    document.body.appendChild(wrap);

    var box = document.getElementById('crear-float-box');
    var btn = document.getElementById('crear-float-btn');
    var closeBtn = document.getElementById('crear-float-close');
    var form = document.getElementById('crear-widget-form');
    var msg = document.getElementById('crear-widget-msg');

    btn.addEventListener('click', function () {
      var open = box.classList.toggle('open');
      box.setAttribute('aria-hidden', String(!open));
      if (open) sendEvent('cta_click', 'Abrió formulario flotante de contacto', '', 0, false);
    });
    closeBtn.addEventListener('click', function () {
      box.classList.remove('open');
      box.setAttribute('aria-hidden', 'true');
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      if (!form.autorizo.checked) {
        msg.style.color = '#f87171';
        msg.textContent = 'Debes autorizar el contacto primero.';
        return;
      }
      msg.style.color = '#e8c164';
      msg.textContent = 'Enviando solicitud...';
      window.__crearSubmitLead({
        nombre: fd.get('nombre'),
        whatsapp: fd.get('whatsapp'),
        email: fd.get('email'),
        etapaInteres: fd.get('etapaInteres'),
        autorizoContacto: true
      }).then(function (res) {
        if (res && res.ok) {
          msg.style.color = '#34d399';
          msg.textContent = '¡Listo! Registramos tus datos y tu autorización de contacto.';
          form.reset();
        } else {
          msg.style.color = '#f87171';
          msg.textContent = (res && res.error) || 'No se pudo enviar. Verifica los campos.';
        }
      }).catch(function () {
        msg.style.color = '#f87171';
        msg.textContent = 'Error de conexión. Intenta nuevamente.';
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountFloatingOptInWidget);
  } else {
    mountFloatingOptInWidget();
  }
})();
