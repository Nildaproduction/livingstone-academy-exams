(() => {
  'use strict';
  const emblem = new URL('livingstone-monogram.png', document.currentScript.src).href;
  let active = null;

  // Every caller must await this decision before changing records or sending messages.
  window.LAConfirm = (question, options = {}) => {
    if (active) return Promise.resolve(false);
    const { detail = '', yes = 'Yes', no = 'No', lang = 'en' } = options;
    return new Promise(resolve => {
      const previous = document.activeElement;
      const dialog = document.createElement('dialog');
      dialog.className = 'la-confirm-dialog';
      dialog.lang = lang;
      dialog.setAttribute('aria-labelledby', 'la-confirm-question');
      dialog.setAttribute('aria-modal', 'true');
      dialog.innerHTML = '<div class="la-confirm-card"><div class="la-confirm-emblem"><img alt="" width="90" height="90"></div><div class="la-confirm-brand">Livingstone Academy</div><h2 id="la-confirm-question"></h2><p id="la-confirm-detail" hidden></p><div class="la-confirm-actions"><button type="button" class="la-confirm-no" autofocus></button><button type="button" class="la-confirm-yes"></button></div></div>';
      dialog.querySelector('img').src = emblem;
      dialog.querySelector('#la-confirm-question').textContent = question;
      const description = dialog.querySelector('#la-confirm-detail');
      if (detail) {
        description.hidden = false;
        description.textContent = detail;
        dialog.setAttribute('aria-describedby', description.id);
      }
      const noButton = dialog.querySelector('.la-confirm-no');
      const yesButton = dialog.querySelector('.la-confirm-yes');
      yesButton.textContent = yes;
      noButton.textContent = no;
      let settled = false;
      const finish = decision => {
        if (settled) return;
        settled = true;
        if (dialog.open) dialog.close();
        dialog.remove();
        active = null;
        if (previous && previous.isConnected && !previous.disabled) {
          try { previous.focus({ preventScroll: true }); } catch {}
        }
        resolve(decision);
      };
      active = dialog;
      noButton.addEventListener('click', () => finish(false));
      yesButton.addEventListener('click', () => finish(true));
      dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
      dialog.addEventListener('close', () => finish(false));
      try {
        (document.fullscreenElement || document.body).appendChild(dialog);
        dialog.showModal();
        noButton.focus({ preventScroll: true });
      } catch (error) {
        // Fail closed rather than executing a confirmation without consent.
        console.error('Academy confirmation could not open:', error);
        finish(false);
      }
    });
  };
})();
