/* Client API : Google Apps Script en production, simulateur local (même Code.gs) en mode démo. */
(function () {
  'use strict';
  const CFG = window.ROTARYCONNECT_CONFIG || {};
  const TOKEN_KEY = 'rc_token';
  const USER_KEY = 'rc_user';
  const CACHE_PREFIX = 'rc_cache_';
  const demo = !CFG.API_URL;

  class ApiError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }

  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* stockage plein ou indisponible */ } },
    del: k => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  let bridgeFrame = null;
  let bridgeTarget = null;
  let bridgeReady = null;
  let bridgeReadyResolve = null;
  let bridgeRequestId = 0;
  const bridgeRequests = new Map();

  function isBridgeDescendant(source, frameWindow, depth) {
    if (source === frameWindow) return true;
    if (depth >= 8) return false;
    for (let i = 0; i < frameWindow.frames.length; i++) {
      if (isBridgeDescendant(source, frameWindow.frames[i], depth + 1)) return true;
    }
    return false;
  }

  window.addEventListener('message', event => {
    if (!bridgeFrame || !isBridgeDescendant(event.source, bridgeFrame.contentWindow, 0)) return;
    const message = event.data;
    if (!message || message.app !== 'rotaryconnect') return;
    if (message.type === 'ready') {
      bridgeTarget = event.source;
      if (bridgeReadyResolve) bridgeReadyResolve(bridgeFrame);
      bridgeReadyResolve = null;
      return;
    }
    if (event.source !== bridgeTarget) return;
    const request = bridgeRequests.get(message.id);
    if (!request) return;
    bridgeRequests.delete(message.id);
    clearTimeout(request.timer);
    if (message.type === 'result') request.resolve(message.result);
    else request.reject(new Error('La passerelle Apps Script a échoué.'));
  });

  function getBridge() {
    if (bridgeReady) return bridgeReady;
    const frame = document.createElement('iframe');
    frame.title = 'Connexion sécurisée à RotaryConnect';
    frame.hidden = true;
    frame.src = CFG.API_URL + '?bridge=1';
    bridgeFrame = frame;
    bridgeReady = new Promise((resolve, reject) => {
      let timer;
      const fail = error => {
        clearTimeout(timer);
        frame.remove();
        if (bridgeFrame === frame) {
          bridgeFrame = null;
          bridgeTarget = null;
          bridgeReady = null;
          bridgeReadyResolve = null;
        }
        reject(error);
      };
      bridgeReadyResolve = value => {
        clearTimeout(timer);
        resolve(value);
      };
      timer = setTimeout(() => fail(new Error('Délai de connexion Apps Script dépassé.')), 20000);
      frame.addEventListener('error', () => fail(new Error('Impossible de charger la passerelle Apps Script.')), { once: true });
    });
    document.body.appendChild(frame);
    return bridgeReady;
  }

  let runtimePromise = null;
  function demoRuntime() {
    if (!runtimePromise) {
      runtimePromise = fetch('apps-script/Code.gs')
        .then(r => { if (!r.ok) throw new Error('Code.gs introuvable'); return r.text(); })
        .then(src => {
          const rt = GasShim.createRuntime(src, { get: k => store.get('rc_demo_' + k), set: (k, v) => store.set('rc_demo_' + k, v) });
          if (!rt.isInitialised()) DemoSeed.seed(rt);
          return rt;
        });
    }
    return runtimePromise;
  }

  async function callRemote(body) {
    const frame = await getBridge();
    const id = ++bridgeRequestId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        bridgeRequests.delete(id);
        reject(new Error('Délai de réponse Apps Script dépassé.'));
      }, 30000);
      bridgeRequests.set(id, { resolve: resolve, reject: reject, timer: timer });
      try {
        if (!bridgeTarget) throw new Error('La passerelle Apps Script n’est pas prête.');
        bridgeTarget.postMessage({ app: 'rotaryconnect', type: 'call', id: id, payload: body }, '*');
      } catch (error) {
        clearTimeout(timer);
        bridgeRequests.delete(id);
        reject(error);
      }
    });
  }

  async function call(action, params) {
    const body = Object.assign({ action: action, token: store.get(TOKEN_KEY) || '' }, params || {});
    let json;
    try {
      json = demo ? (await demoRuntime()).call(body) : await callRemote(body);
    } catch (e) {
      if (action === 'meetings') {
        const cached = store.get(CACHE_PREFIX + 'meetings');
        if (cached) return Object.assign(JSON.parse(cached), { _offline: true });
      }
      const err = new ApiError('reseau', 'Impossible de joindre le serveur. Vérifiez votre connexion.');
      err.offline = true;
      throw err;
    }
    if (!json || !json.ok) {
      const code = json && json.code;
      if (code === 'session_expiree') {
        clearSession();
        window.dispatchEvent(new Event('rc:logout'));
      }
      throw new ApiError(code || 'erreur', (json && json.error) || 'Erreur inattendue.');
    }
    if (action === 'meetings') store.set(CACHE_PREFIX + 'meetings', JSON.stringify(json.data));
    return json.data;
  }

  function setSession(token, user) {
    if (token) store.set(TOKEN_KEY, token);
    store.set(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    store.del(TOKEN_KEY);
    store.del(USER_KEY);
    store.del(CACHE_PREFIX + 'meetings');
  }

  function getUser() {
    try { return store.get(TOKEN_KEY) ? JSON.parse(store.get(USER_KEY)) : null; } catch (e) { return null; }
  }

  window.API = {
    demo: demo,
    ApiError: ApiError,
    call: call,
    setSession: setSession,
    clearSession: clearSession,
    getUser: getUser,
    async demoMails() { return (await demoRuntime()).mails.slice().reverse(); },
    async demoRelances() { return (await demoRuntime()).run('envoyerRelances'); },
    resetDemo() {
      Object.keys(localStorage).filter(k => k.indexOf('rc_demo_') === 0).forEach(k => localStorage.removeItem(k));
      clearSession();
    }
  };
})();
