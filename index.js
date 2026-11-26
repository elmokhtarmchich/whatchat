// Service worker registration for offline PWA support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch((error) => {
        console.error('Error during service worker registration:', error);
      });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const menuToggle = document.querySelector('#menuToggle');
  const mobileMenu = document.querySelector('#mobileMenu');
  const notifyBtn = document.querySelector('#notifyBtn');
  const toolbarNotifyBtn = document.querySelector('#toolbarNotifyBtn');
  const dialerStatus = document.querySelector('#dialer-status');
  const contactForm = document.querySelector('#contactForm');
  const contactStatus = document.querySelector('#contact-status');
  const waFab = document.querySelector('#waFab');

  const doubleTickSvg = `<svg class="wa-ticks" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L7 17l-5-5"></path><path d="M22 10l-7.5 7.5L13 16"></path></svg>`;

  function showDialerBubble(html, isError = false) {
    if (!dialerStatus) return;
    if (isError) {
      dialerStatus.className = 'wa-bubble wa-bubble-error';
      dialerStatus.innerHTML = html;
    } else {
      dialerStatus.className = 'wa-bubble wa-bubble-out';
      dialerStatus.innerHTML = `<div>${html}</div><div class="wa-bubble-footer"><span>Just now</span>${doubleTickSvg}</div>`;
    }
    dialerStatus.style.display = 'block';
  }

  function showAlert(element, html, isError = false) {
    if (!element) return;
    element.className = isError ? 'alert alert-error' : 'alert alert-info';
    element.innerHTML = html;
    element.style.display = 'flex';
  }

  function hideStatus(element) {
    if (!element) return;
    element.style.display = 'none';
    element.innerHTML = '';
  }

  // Mobile navigation overflow menu
  if (menuToggle && mobileMenu) {
    const closeMenu = () => {
      mobileMenu.classList.remove('is-open');
      menuToggle.setAttribute('aria-expanded', 'false');
    };

    menuToggle.addEventListener('click', () => {
      const isOpen = mobileMenu.classList.toggle('is-open');
      menuToggle.setAttribute('aria-expanded', String(isOpen));
    });

    mobileMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMenu);
    });

    document.addEventListener('click', (e) => {
      if (!mobileMenu.contains(e.target) && !menuToggle.contains(e.target)) {
        closeMenu();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeMenu();
      }
    });
  }

  // Dialer page logic (only initialized when #phone is present)
  const phoneInputField = document.querySelector('#phone');
  if (phoneInputField) {
    const dialerForm = document.querySelector('#login');
    const pasteButton = document.querySelector('#btn1');
    const pasteRowBtn = document.querySelector('#pasteRowBtn');
    const clearButton = document.querySelector('#btn3');
    const saveButton = document.querySelector('#btnSave');
    const openButton = document.querySelector('#btn4');
    let phoneInput = null;

    function getIp(callback) {
      fetch('https://ipinfo.io/json', { headers: { Accept: 'application/json' } })
        .then((resp) => (resp.ok ? resp.json() : { country: 'US' }))
        .then((resp) => callback(resp && resp.country ? resp.country : 'US'))
        .catch(() => callback('US'));
    }

    function getFormattedNumber() {
      if (phoneInput) {
        const num = phoneInput.getNumber();
        if (num) return num;
      }
      const digits = phoneInputField.value.replace(/\D/g, '');
      return digits ? `+${digits}` : '';
    }

    function isValidPhone(num) {
      const digits = (num || '').replace(/\D/g, '');
      return digits.length >= 6 && digits.length <= 15;
    }

    if (window.intlTelInput) {
      try {
        phoneInput = window.intlTelInput(phoneInputField, {
          initialCountry: 'auto',
          separateDialCode: false,
          geoIpLookup: getIp,
          utilsScript: './vendor/intl-tel-input/17.0.8/utils.js',
        });
      } catch (error) {
        console.error('intl-tel-input initialization failed:', error);
        phoneInput = null;
      }
    }

    function normalizeDigits(str) {
      return String(str || '')
        .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
    }

    function extractPhoneCandidate(rawInput) {
      const text = normalizeDigits(rawInput).trim();
      if (!text) return null;

      // Direct WhatsApp or tel:/sms: links
      const waMatch = text.match(/(?:wa\.me\/|api\.whatsapp\.com\/send\?(?:[^#\s]*&)?phone=)(\d{6,15})/i);
      if (waMatch) {
        return `+${waMatch[1]}`;
      }

      const uriMatch = text.match(/(?:tel|sms):([+\d().\-\s\u00A0]{6,28})/i);
      if (uriMatch) {
        const rawUriNum = uriMatch[1].trim();
        const digits = rawUriNum.replace(/\D/g, '');
        if (digits.length >= 6 && digits.length <= 15) {
          if (rawUriNum.startsWith('+')) return `+${digits}`;
          if (digits.startsWith('00') && digits.length >= 8) return `+${digits.slice(2)}`;
          return digits;
        }
      }

      // Strip unprefixed standalone dates (e.g. 2026-11-25, 25/11/2026) and split prose separators like " - "
      const sanitizedText = text
        .replace(/(^|[\s(,;:])\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?=$|[\s),;:])/g, '$1\n')
        .replace(/(^|[\s(,;:])\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}(?=$|[\s),;:])/g, '$1\n')
        .replace(/\s+[-\u2013\u2014/]\s+/g, '\n');

      // Scan free-form text for phone numbers while filtering out decimals and short IDs
      const pattern = /(?:\+|00[\s.\-\u00A0]*)?(?:\(\s*\d{1,5}\s*\)|\d+)(?:[\s.\-\/\u00A0]?\(?\d+\)?){0,8}/g;
      const matches = sanitizedText.match(pattern) || [];

      let best = null;
      let bestScore = -Infinity;

      for (const rawMatch of matches) {
        const trimmed = rawMatch.trim();
        const hasPlus = trimmed.startsWith('+');
        const hasDoubleZero = !hasPlus && /^00[\s.\-\u00A0]*\d/.test(trimmed);
        const digits = trimmed.replace(/\D/g, '');

        if (digits.length < 6 || digits.length > 15) continue;

        if (/^\d+\.\d+$/.test(trimmed) && !hasPlus) continue;

        let score = 0;
        if (hasPlus) score += 60;
        else if (hasDoubleZero && digits.length >= 8) score += 45;

        if (/[()\s-]/.test(trimmed)) score += 15;
        if (digits.length >= 8 && digits.length <= 15) score += 25;
        if (digits.length >= 9 && digits.length <= 13) score += 10;

        if (score > bestScore) {
          bestScore = score;
          if (hasPlus) {
            best = `+${digits}`;
          } else if (hasDoubleZero && digits.length >= 8) {
            best = `+${digits.slice(2)}`;
          } else {
            best = digits;
          }
        }
      }

      return best;
    }

    function extractSharedPhone({ phone, text, url, title }) {
      const candidates = [];
      if (phone) candidates.push(phone);
      if (url && /(?:wa\.me|whatsapp\.com|tel:|sms:)/i.test(url)) candidates.push(url);
      if (text) candidates.push(text);
      if (url) candidates.push(url);
      if (title) candidates.push(title);

      for (const part of candidates) {
        const found = extractPhoneCandidate(part);
        if (found) return found;
      }
      return null;
    }

    function applyNumberToDialer(candidate, statusPrefix) {
      if (!candidate) return false;

      const applyFormatted = () => {
        if (phoneInput) {
          phoneInput.setNumber(candidate);
        } else {
          phoneInputField.value = candidate;
        }
        const formatted = getFormattedNumber() || candidate;
        showDialerBubble(`${statusPrefix}: <strong>${formatted}</strong>`, false);
      };

      if (phoneInput && !candidate.startsWith('+') && phoneInput.promise) {
        phoneInputField.value = candidate;
        phoneInput.promise
          .then(() => {
            if (
              !phoneInput.getSelectedCountryData()?.iso2 &&
              window.intlTelInputGlobals?.autoCountry
            ) {
              phoneInput.setCountry(window.intlTelInputGlobals.autoCountry);
            }
            applyFormatted();
          })
          .catch(() => applyFormatted());
      } else {
        applyFormatted();
      }
      return true;
    }

    window.process = function (event) {
      if (event) event.preventDefault();
      const phoneNumber = getFormattedNumber();
      if (!isValidPhone(phoneNumber)) {
        showDialerBubble('Please enter a valid phone number including country code.', true);
        return;
      }
      showDialerBubble(`Ready to chat: <strong>${phoneNumber}</strong>`, false);
    };

    window.clearPhoneInput = function () {
      phoneInputField.value = '';
      phoneInputField.focus();
      hideStatus(dialerStatus);
    };

    window.openChat = function () {
      const phoneNumber = getFormattedNumber();
      if (!isValidPhone(phoneNumber)) {
        showDialerBubble('Please enter a valid phone number before opening WhatsApp.', true);
        return;
      }
      const cleanDigits = phoneNumber.replace(/\D/g, '');
      window.location.href = `https://api.whatsapp.com/send?phone=${encodeURIComponent(cleanDigits)}`;
    };

    async function handlePaste() {
      try {
        const text = await navigator.clipboard.readText();
        if (!text || text.trim().length === 0) {
          showDialerBubble('Clipboard is empty. Copy a phone number first.', true);
          return;
        }
        const candidate = extractPhoneCandidate(text);
        if (!candidate) {
          showDialerBubble('Clipboard does not contain a phone number.', true);
          return;
        }
        applyNumberToDialer(candidate, 'Pasted');
      } catch (error) {
        console.error('Failed to read clipboard:', error);
        showDialerBubble('Clipboard access was denied. Please paste manually into the field.', true);
      }
    }

    // Handle incoming Web Share Target parameters (?text=...&title=...&url=... or ?phone=...)
    const shareParams = new URLSearchParams(window.location.search);
    const sharedPayload = {
      phone: shareParams.get('phone') || '',
      title: shareParams.get('title') || '',
      text: shareParams.get('text') || '',
      url: shareParams.get('url') || '',
    };
    if (sharedPayload.phone || sharedPayload.title || sharedPayload.text || sharedPayload.url) {
      const sharedCandidate = extractSharedPhone(sharedPayload);
      if (sharedCandidate) {
        applyNumberToDialer(sharedCandidate, 'Shared number');
      } else {
        showDialerBubble('No phone number found in the shared text. Please enter a number manually.', true);
      }
      if (window.history && typeof window.history.replaceState === 'function') {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
      }
    }

    if ('launchQueue' in window && typeof window.launchQueue.setConsumer === 'function') {
      window.launchQueue.setConsumer((launchParams) => {
        if (!launchParams || !launchParams.targetURL) return;
        try {
          const target = new URL(launchParams.targetURL);
          const payload = {
            phone: target.searchParams.get('phone') || '',
            title: target.searchParams.get('title') || '',
            text: target.searchParams.get('text') || '',
            url: target.searchParams.get('url') || '',
          };
          if (payload.phone || payload.title || payload.text || payload.url) {
            const candidate = extractSharedPhone(payload);
            if (candidate) {
              applyNumberToDialer(candidate, 'Shared number');
            } else {
              showDialerBubble('No phone number found in the shared text. Please enter a number manually.', true);
            }
          }
        } catch (err) {
          console.error('Failed to process launchQueue targetURL:', err);
        }
      });
    }

    function escapeVCardText(val) {
      return String(val || '')
        .replace(/\\/g, '\\\\')
        .replace(/\r?\n/g, '\\n')
        .replace(/,/g, '\\,')
        .replace(/;/g, '\\;');
    }

    function buildVCard(phoneNumber, rawName) {
      const cleanName = String(rawName || '').trim();
      const displayName = cleanName || phoneNumber;
      let structuredName = ';;;;';

      if (cleanName) {
        const parts = cleanName.split(/\s+/);
        if (parts.length === 1) {
          structuredName = `;${escapeVCardText(parts[0])};;;`;
        } else {
          const last = parts.pop();
          const first = parts.join(' ');
          structuredName = `${escapeVCardText(last)};${escapeVCardText(first)};;;`;
        }
      }

      return [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${escapeVCardText(displayName)}`,
        `N:${structuredName}`,
        `TEL;TYPE=CELL,VOICE:${phoneNumber}`,
        'NOTE:Saved via WatsapGO',
        'END:VCARD',
      ].join('\r\n');
    }

    function triggerVCardSave(phoneNumber, rawName) {
      const vcard = buildVCard(phoneNumber, rawName);
      const cleanSlug = String(rawName || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const filename = cleanSlug ? `${cleanSlug}.vcf` : `contact-${phoneNumber.replace(/\D/g, '')}.vcf`;
      const ua = window.navigator.userAgent || '';
      const isIOS = /iPhone|iPad|iPod/i.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

      if (isIOS) {
        window.location.href = `data:text/vcard;charset=utf-8,${encodeURIComponent(vcard)}`;
        showDialerBubble(`Contact card ready for <strong>${phoneNumber}</strong>. Tap Save in Contacts.`, false);
        return;
      }

      const blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      showDialerBubble(`Contact card ready for <strong>${phoneNumber}</strong>. Open the .vcf file to save to Contacts.`, false);
    }

    let saveModal = null;
    let activeSavePhone = '';

    function openSaveContactModal() {
      const phoneNumber = getFormattedNumber();
      if (!isValidPhone(phoneNumber)) {
        showDialerBubble('Please enter a valid phone number before saving a contact.', true);
        phoneInputField.focus();
        return;
      }
      activeSavePhone = phoneNumber;

      if (!saveModal) {
        const backdrop = document.createElement('div');
        backdrop.id = 'saveContactModal';
        backdrop.className = 'pwa-modal-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-labelledby', 'saveModalTitle');
        backdrop.hidden = true;

        backdrop.innerHTML = `
          <div class="pwa-modal">
            <div class="pwa-modal-header">
              <div>
                <div class="pwa-modal-eyebrow">Local Contact Card (.VCF)</div>
                <h2 class="pwa-modal-title" id="saveModalTitle">Save to Contacts</h2>
              </div>
              <button type="button" class="pwa-modal-x" aria-label="Close save contact dialog">&times;</button>
            </div>
            <p class="pwa-modal-subtitle">Generate a contact card on your device to save this number in your address book.</p>
            <div class="save-phone-preview" id="saveContactPhonePreview"></div>
            <form id="saveContactForm">
              <label class="field-label" for="saveContactName">Contact name (optional)</label>
              <input type="text" id="saveContactName" class="save-name-input" placeholder="e.g. Alex Delivery" autocomplete="name" maxlength="80">
              <div class="pwa-modal-actions">
                <button type="button" class="button" data-save-cancel>Cancel</button>
                <button type="submit" class="button button-primary">Save Contact</button>
              </div>
            </form>
          </div>
        `;

        const closeSaveModal = () => {
          backdrop.hidden = true;
          if (saveButton) saveButton.focus();
        };

        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) closeSaveModal();
        });
        backdrop.querySelector('.pwa-modal-x').addEventListener('click', closeSaveModal);
        backdrop.querySelector('[data-save-cancel]').addEventListener('click', closeSaveModal);
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && !backdrop.hidden) closeSaveModal();
        });

        backdrop.querySelector('#saveContactForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const nameVal = backdrop.querySelector('#saveContactName').value;
          backdrop.hidden = true;
          triggerVCardSave(activeSavePhone, nameVal);
        });

        document.body.appendChild(backdrop);
        saveModal = backdrop;
      }

      saveModal.querySelector('#saveContactPhonePreview').textContent = phoneNumber;
      const nameInput = saveModal.querySelector('#saveContactName');
      nameInput.value = '';
      saveModal.hidden = false;
      nameInput.focus();
    }

    if (pasteButton) pasteButton.addEventListener('click', handlePaste);
    if (pasteRowBtn) pasteRowBtn.addEventListener('click', handlePaste);
    if (dialerForm) dialerForm.addEventListener('submit', window.process);
    if (clearButton) clearButton.addEventListener('click', window.clearPhoneInput);
    if (saveButton) saveButton.addEventListener('click', openSaveContactModal);
    if (openButton) openButton.addEventListener('click', window.openChat);

    if (waFab) {
      waFab.addEventListener('click', () => {
        const phoneNumber = getFormattedNumber();
        if (isValidPhone(phoneNumber)) {
          window.openChat();
        } else {
          phoneInputField.scrollIntoView({ behavior: 'smooth', block: 'center' });
          phoneInputField.focus();
        }
      });
    }
  } else if (waFab) {
    waFab.addEventListener('click', () => {
      window.location.href = '/';
    });
  }

  // Browser notifications
  window.notifyMe = function () {
    const notifyMessage = (msg, isError) => {
      if (dialerStatus) {
        showDialerBubble(msg, isError);
      } else if (contactStatus) {
        showAlert(contactStatus, msg, isError);
      }
    };

    if (!('Notification' in window)) {
      notifyMessage('Desktop notifications are not supported in this browser.', true);
      return;
    }
    if (Notification.permission === 'granted') {
      new Notification('WatsapGO notifications are enabled.');
      notifyMessage('Browser notifications are enabled.', false);
    } else if (Notification.permission !== 'denied') {
      Notification.requestPermission().then((permission) => {
        if (permission === 'granted') {
          new Notification('WatsapGO notifications are enabled.');
          notifyMessage('Browser notifications are enabled.', false);
        } else {
          notifyMessage('Notification permission was not granted.', true);
        }
      });
    } else {
      notifyMessage('Notifications are blocked in your browser settings.', true);
    }
  };

  if (notifyBtn) notifyBtn.addEventListener('click', window.notifyMe);
  if (toolbarNotifyBtn) toolbarNotifyBtn.addEventListener('click', window.notifyMe);

  // Contact form submission
  if (contactForm) {
    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = contactForm.email.value.trim();
      const message = contactForm.message.value.trim();
      if (!email || !message) {
        showAlert(contactStatus, 'Please enter both your email and a message.', true);
        return;
      }
      try {
        const body = new URLSearchParams({ email, message });
        const resp = await fetch('/contact_form.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        });
        if (!resp.ok) {
          throw new Error('Request failed');
        }
        contactForm.reset();
        showAlert(contactStatus, 'Message sent successfully. Thank you for your feedback.', false);
      } catch (err) {
        showAlert(contactStatus, 'Unable to send message right now. Please try again.', true);
      }
    });
  }

  // PWA Install Prompt & Guided Fallback Modal
  const installButtons = Array.from(document.querySelectorAll('[data-pwa-install]'));
  if (installButtons.length > 0) {
    let deferredPrompt = null;
    let installModal = null;
    let lastTriggerEl = null;

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const isStandaloneMode = () =>
      standaloneQuery.matches || window.navigator.standalone === true;

    const setInstallButtonsVisible = (visible) => {
      installButtons.forEach((btn) => {
        btn.hidden = !visible;
        btn.style.display = visible ? '' : 'none';
      });
    };

    const getPlatformSteps = () => {
      const ua = window.navigator.userAgent || '';
      const isIOS = /iPhone|iPad|iPod/i.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isMacSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua);
      const isAndroid = /Android/i.test(ua);

      if (isIOS) {
        return {
          title: 'Install on iPhone or iPad',
          subtitle: 'Add WatsapGO to your Home Screen using Safari for quick offline access.',
          steps: [
            'Tap the <strong>Share</strong> button in Safari&rsquo;s toolbar.',
            'Scroll down the share sheet and tap <strong>Add to Home Screen</strong>.',
            'Tap <strong>Add</strong> in the top-right corner to finish installing.',
          ],
        };
      }

      if (isMacSafari) {
        return {
          title: 'Install on Mac (Safari)',
          subtitle: 'Add WatsapGO to your macOS Dock as a standalone app.',
          steps: [
            'In Safari&rsquo;s menu bar, click <strong>File</strong> &rarr; <strong>Add to Dock</strong> (or click the <strong>Share</strong> icon).',
            'Confirm the app name and click <strong>Add</strong>.',
          ],
        };
      }

      if (isAndroid) {
        return {
          title: 'Install on Android',
          subtitle: 'Install WatsapGO onto your home screen for one-tap WhatsApp dialing.',
          steps: [
            'Open your browser&rsquo;s menu (<strong>&vellip;</strong>) in the top-right corner.',
            'Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.',
            'Confirm to launch WatsapGO as a standalone app.',
          ],
        };
      }

      return {
        title: 'Install WatsapGO App',
        subtitle: 'Install WatsapGO as a standalone desktop app for faster access and offline support.',
        steps: [
          'Look for the <strong>Install</strong> icon in your browser&rsquo;s address bar (Chrome or Edge).',
          'Or open your browser menu (<strong>&vellip;</strong>) and choose <strong>Install WatsapGO</strong> / <strong>Save and share &rarr; Install page as app</strong>.',
        ],
      };
    };

    const ensureInstallModal = () => {
      if (installModal) return installModal;
      const { title, subtitle, steps } = getPlatformSteps();
      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

      const backdrop = document.createElement('div');
      backdrop.id = 'pwaInstallModal';
      backdrop.className = 'pwa-modal-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-labelledby', 'pwaModalTitle');
      backdrop.hidden = true;

      const stepsHtml = steps
        .map(
          (step, idx) =>
            `<li class="pwa-modal-step"><span class="pwa-modal-step-num">0${idx + 1}.</span><span>${step}</span></li>`
        )
        .join('');

      const iframeNote = inIframe
        ? `<div class="pwa-modal-note">Preview Note: Browsers restrict native PWA install prompts inside embedded preview frames. Open WatsapGO directly in its own browser tab to trigger one-click install.</div>`
        : '';

      backdrop.innerHTML = `
        <div class="pwa-modal">
          <div class="pwa-modal-header">
            <div>
              <div class="pwa-modal-eyebrow">PWA Installation</div>
              <h2 class="pwa-modal-title" id="pwaModalTitle">${title}</h2>
            </div>
            <button type="button" class="pwa-modal-x" aria-label="Close install instructions">&times;</button>
          </div>
          <p class="pwa-modal-subtitle">${subtitle}</p>
          <ol class="pwa-modal-steps">${stepsHtml}</ol>
          ${iframeNote}
          <div class="pwa-modal-actions">
            <button type="button" class="button" data-pwa-close>Close</button>
          </div>
        </div>
      `;

      const closeModal = () => {
        backdrop.hidden = true;
        if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
          lastTriggerEl.focus();
        }
      };

      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          closeModal();
        }
      });

      backdrop.querySelector('.pwa-modal-x').addEventListener('click', closeModal);
      backdrop.querySelector('[data-pwa-close]').addEventListener('click', closeModal);

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !backdrop.hidden) {
          closeModal();
        }
      });

      document.body.appendChild(backdrop);
      installModal = backdrop;
      return installModal;
    };

    const closeInstallModal = () => {
      if (installModal) {
        installModal.hidden = true;
      }
    };

    if (isStandaloneMode()) {
      setInstallButtonsVisible(false);
    }

    if (typeof standaloneQuery.addEventListener === 'function') {
      standaloneQuery.addEventListener('change', (e) => {
        if (e.matches) {
          setInstallButtonsVisible(false);
          closeInstallModal();
        }
      });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (!isStandaloneMode()) {
        setInstallButtonsVisible(true);
        installButtons.forEach((btn) => btn.setAttribute('data-pwa-ready', 'true'));
      }
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      setInstallButtonsVisible(false);
      closeInstallModal();
      if (dialerStatus) {
        showDialerBubble('WatsapGO has been installed on your device.', false);
      }
    });

    installButtons.forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (mobileMenu && menuToggle) {
          mobileMenu.classList.remove('is-open');
          menuToggle.setAttribute('aria-expanded', 'false');
        }

        if (deferredPrompt) {
          try {
            await deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            deferredPrompt = null;
            installButtons.forEach((el) => el.removeAttribute('data-pwa-ready'));
            if (outcome === 'accepted') {
              setInstallButtonsVisible(false);
            }
            return;
          } catch (err) {
            console.error('PWA install prompt failed:', err);
          }
        }

        lastTriggerEl = btn;
        const modal = ensureInstallModal();
        modal.hidden = false;
        const closeBtn = modal.querySelector('[data-pwa-close]');
        if (closeBtn) closeBtn.focus();
      });
    });
  }
});