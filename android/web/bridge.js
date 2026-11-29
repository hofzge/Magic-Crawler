// Android-Brücke: ersetzt Node-Funktionen (fetch ohne CORS, Dateien) durch die native App.
// Wird als klassisches Script vor allen Modulen geladen.
(() => {
  const native = window.NativeBridge;
  globalThis.process = { pid: 1, env: {} };

  // ---- HTTP über Java (keine CORS-Beschränkung, eigener User-Agent) ----
  const pending = new Map();
  let nextId = 1;
  window.__nativeHttpDone = (id, result) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (result.error) p.reject(new TypeError(result.error));
    else p.resolve(new Response(result.status === 204 || result.status === 304 ? null : result.body, {
      status: result.status,
      headers: result.headers,
    }));
  };

  const browserFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.origin === location.origin || !native) return browserFetch(input, init);
    const headers = {};
    new Headers(init.headers ?? {}).forEach((v, k) => { headers[k] = v; });
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      native.http(id, init.method ?? 'GET', url.href, JSON.stringify(headers), init.body ?? '');
    });
  };
})();
