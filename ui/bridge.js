/*
 * The view side of the Minotauris bridge, in one file and with no dependencies.
 *
 * The host loads a view in a sandboxed iframe. The two sides talk over
 * postMessage. This file announces the view, waits for host.ready, then
 * exposes window.minotauris for tool calls, state and logging.
 *
 * The host's CSP refuses inline scripts. Load this with a script src tag.
 */
(function () {
  'use strict';

  var BRIDGE_VERSION = 1;
  var REQUEST_TIMEOUT_MS = 30000;

  var nonce = null;
  var context = null;
  var theme = null;
  var sequence = 0;
  var pending = Object.create(null);
  var readyCallbacks = [];

  function post(message) {
    window.parent.postMessage(message, '*');
  }

  function request(type, payload) {
    var id = type + '#' + (sequence += 1);
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        delete pending[id];
        resolve({ ok: false, error: 'The host did not answer "' + type + '".' });
      }, REQUEST_TIMEOUT_MS);

      pending[id] = function (response) {
        clearTimeout(timer);
        resolve(response);
      };

      post({
        bridge: BRIDGE_VERSION,
        id: id,
        type: type,
        nonce: nonce,
        payload: payload || {},
      });
    });
  }

  function applyTheme(next) {
    theme = next || null;
    if (!next || !next.tokens) return;
    var root = document.documentElement;
    Object.keys(next.tokens).forEach(function (name) {
      root.style.setProperty(name, next.tokens[name]);
    });
    root.setAttribute('data-theme', next.preset || 'light');
  }

  window.addEventListener('message', function (event) {
    // event.source is the check that authenticates the host. The frame origin
    // is opaque, so it cannot be used here.
    if (event.source !== window.parent) return;

    var message = event.data;
    if (!message || typeof message !== 'object' || message.bridge !== BRIDGE_VERSION) {
      return;
    }

    if (message.type === 'host.ready') {
      nonce = message.payload.nonce;
      context = message.payload.context;
      applyTheme(message.payload.theme);
      readyCallbacks.forEach(function (callback) {
        callback(context, theme);
      });
      readyCallbacks.length = 0;
      return;
    }

    if (message.type === 'host.theme') {
      applyTheme(message.payload.theme);
      return;
    }

    if (message.id && pending[message.id]) {
      var settle = pending[message.id];
      delete pending[message.id];
      settle({
        ok: message.payload.ok === true,
        result: message.payload.result,
        error: message.payload.error,
      });
    }
  });

  window.minotauris = {
    onReady: function (callback) {
      if (context) callback(context, theme);
      else readyCallbacks.push(callback);
    },
    context: function () {
      return context;
    },
    request: request,
    tools: {
      list: function () {
        return request('tools.list');
      },
      call: function (tool, args) {
        return request('tools.call', { tool: tool, args: args || {} });
      },
    },
    state: {
      get: function (key) {
        return request('state.get', { key: key });
      },
      set: function (key, value) {
        return request('state.set', { key: key, value: value });
      },
    },
    log: function (level, message) {
      post({
        bridge: BRIDGE_VERSION,
        type: 'host.log',
        nonce: nonce,
        payload: { level: level, message: message },
      });
    },
  };

  post({
    bridge: BRIDGE_VERSION,
    id: 'ready#1',
    type: 'ext.ready',
    payload: { bridgeVersion: BRIDGE_VERSION },
  });
})();
