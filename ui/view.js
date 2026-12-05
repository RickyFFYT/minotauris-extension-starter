(function () {
  'use strict';

  var greeting = document.getElementById('greeting');
  var status = document.getElementById('status');
  var form = document.getElementById('form');
  var nameInput = document.getElementById('name');
  var result = document.getElementById('result');

  function show(value) {
    result.textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  }

  window.minotauris.onReady(function (context) {
    status.textContent = context && context.extensionId
      ? 'Host connected: ' + context.extensionId
      : 'Host connected.';
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    show('Calling hello_greet...');

    var response = await window.minotauris.tools.call('hello_greet', {
      name: nameInput.value || 'world',
    });

    if (!response.ok) {
      show(response.error || 'The tool call failed.');
      return;
    }

    show(response.result);
    if (typeof response.result === 'string') {
      greeting.textContent = response.result;
    }
  });
})();
