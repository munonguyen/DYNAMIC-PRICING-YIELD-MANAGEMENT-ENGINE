const button = document.querySelector('#install-arenapulse');
let installRequest;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/arenapulse-sw.js').catch(() => {});
}

if (button) {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installRequest = event;
    button.hidden = false;
  });

  button.addEventListener('click', async () => {
    if (!installRequest) return;
    const request = installRequest;
    installRequest = undefined;
    button.hidden = true;
    await request.prompt();
  });

  window.addEventListener('appinstalled', () => {
    button.hidden = true;
    document.querySelector('#install-status').textContent = 'Đã cài ArenaPulse.';
  });
}
