// Capture PWA install prompt early (before DOMContentLoaded) so it is never missed
let earlyDeferredPrompt = null;
let earlyAppInstalled = false;
let onPromptReadyCallback = null;
let onAppInstalledCallback = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  earlyDeferredPrompt = e;
  if (typeof onPromptReadyCallback === 'function') {
    onPromptReadyCallback(e);
  }
});

window.addEventListener('appinstalled', () => {
  earlyDeferredPrompt = null;
  earlyAppInstalled = true;
  if (typeof onAppInstalledCallback === 'function') {
    onAppInstalledCallback();
  }
});

// Service worker registration for offline PWA support
if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .catch((error) => {
      console.error('Error during service worker registration:', error);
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
    const businessButton = document.querySelector('#btnBusiness');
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

    window.openWhatsAppBusiness = function () {
      const phoneNumber = getFormattedNumber();
      if (!isValidPhone(phoneNumber)) {
        showDialerBubble('Please enter a valid phone number before opening WhatsApp Business.', true);
        return;
      }
      const cleanDigits = phoneNumber.replace(/\D/g, '');
      const webFallback = `https://api.whatsapp.com/send?phone=${encodeURIComponent(cleanDigits)}`;
      const ua = window.navigator.userAgent || '';
      const isAndroid = /Android/i.test(ua);
      const isIOS = /iPhone|iPad|iPod/i.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

      if (isAndroid) {
        window.location.href = `intent://send?phone=${encodeURIComponent(cleanDigits)}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(webFallback)};end`;
        return;
      }

      if (isIOS) {
        window.location.href = `whatsapp-smb://send?phone=${encodeURIComponent(cleanDigits)}`;
        return;
      }

      window.location.href = webFallback;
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
    if (businessButton) businessButton.addEventListener('click', window.openWhatsAppBusiness);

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
    let deferredPrompt = earlyDeferredPrompt;
    let installModal = null;
    let lastTriggerEl = null;

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const isStandaloneMode = () =>
      standaloneQuery.matches || window.navigator.standalone === true || earlyAppInstalled;

    const setInstallButtonsVisible = (visible) => {
      installButtons.forEach((btn) => {
        btn.hidden = !visible;
        btn.style.display = visible ? '' : 'none';
      });
    };

    const triggerNativeInstall = async () => {
      if (!deferredPrompt) return false;
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        deferredPrompt = null;
        earlyDeferredPrompt = null;
        installButtons.forEach((el) => el.removeAttribute('data-pwa-ready'));
        if (outcome === 'accepted') {
          setInstallButtonsVisible(false);
          closeInstallModal();
        }
        return true;
      } catch (err) {
        console.error('PWA install prompt failed:', err);
        return false;
      }
    };

    const getPlatformSteps = () => {
      const ua = window.navigator.userAgent || '';
      const isIOS = /iPhone|iPad|iPod/i.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isIOSSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
      const isMacSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox/i.test(ua);
      const isAndroid = /Android/i.test(ua);
      const isFirefox = /Firefox|FxiOS/i.test(ua);

      if (isIOS) {
        return {
          title: 'Install on iPhone or iPad',
          subtitle: isIOSSafari
            ? 'This browser does not support automatic install prompts. Follow these steps to add WatsapGO to your Home Screen:'
            : 'Automatic install prompts are not supported on iOS browsers. You can still add WatsapGO to your Home Screen:',
          steps: isIOSSafari
            ? [
                'Tap the <strong>Share</strong> button in Safari&rsquo;s toolbar.',
                'Scroll down the share sheet and tap <strong>Add to Home Screen</strong>.',
                'Tap <strong>Add</strong> in the top-right corner to finish installing.',
              ]
            : [
                'Tap the <strong>Share</strong> button in your address bar (or open this page in <strong>Safari</strong>).',
                'Select <strong>Add to Home Screen</strong> from the share menu.',
                'Tap <strong>Add</strong> to install WatsapGO onto your home screen.',
              ],
        };
      }

      if (isMacSafari) {
        return {
          title: 'Install on Mac (Safari)',
          subtitle: 'Safari does not support one-click web install prompts. Follow these steps to install WatsapGO:',
          steps: [
            'In Safari&rsquo;s menu bar, click <strong>File</strong> &rarr; <strong>Add to Dock</strong> (or click the <strong>Share</strong> icon).',
            'Confirm the app name and click <strong>Add</strong>.',
          ],
        };
      }

      if (isFirefox && !isAndroid) {
        return {
          title: 'Browser Does Not Support App Install',
          subtitle: 'Desktop Firefox does not support installing web apps directly.',
          steps: [
            'Open <strong>WatsapGO</strong> in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> to install it as a standalone desktop app.',
            'Or bookmark this page in Firefox (<strong>Ctrl/Cmd + D</strong>) for quick one-click access.',
          ],
        };
      }

      if (isAndroid) {
        return {
          title: 'Install on Android',
          subtitle: 'Automatic install is not available in this browser right now. Install WatsapGO manually:',
          steps: [
            'Open your browser&rsquo;s menu (<strong>&vellip;</strong>) in the top-right corner.',
            'Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.',
            'Confirm to add WatsapGO as a standalone app.',
          ],
        };
      }

      return {
        title: 'Install WatsapGO App',
        subtitle: 'Automatic installation is unavailable in this window. You can install WatsapGO manually:',
        steps: [
          'Look for the <strong>Install</strong> icon on the right side of your address bar (Chrome or Edge).',
          'Or open your browser menu (<strong>&vellip;</strong>) and choose <strong>Cast, save, and share &rarr; Install WatsapGO</strong> (or <strong>Install page as app</strong>).',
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
        ? `<div class="pwa-modal-note">Preview Note: Browsers restrict native PWA install prompts inside embedded preview frames. Open WatsapGO in its own browser tab to trigger one-click install.</div>`
        : '';

      const openTabAction = inIframe
        ? `<a href="/" target="_blank" rel="noopener noreferrer" class="button button-primary" data-pwa-open-tab>Open in Browser Tab</a>`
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
            <button type="button" class="button button-primary" data-pwa-modal-install hidden>Install App</button>
            ${openTabAction}
            <button type="button" class="button" data-pwa-close>Close</button>
          </div>
        </div>
      `;

      const openTabEl = backdrop.querySelector('[data-pwa-open-tab]');
      if (openTabEl) {
        openTabEl.href = window.location.href;
      }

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

      const modalInstallBtn = backdrop.querySelector('[data-pwa-modal-install]');
      if (modalInstallBtn) {
        modalInstallBtn.addEventListener('click', () => {
          triggerNativeInstall();
        });
      }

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

    function closeInstallModal() {
      if (installModal) {
        installModal.hidden = true;
      }
    }

    const syncPromptReadyUI = (e) => {
      deferredPrompt = e;
      if (!isStandaloneMode()) {
        setInstallButtonsVisible(true);
        installButtons.forEach((btn) => btn.setAttribute('data-pwa-ready', 'true'));
        if (installModal) {
          const modalInstallBtn = installModal.querySelector('[data-pwa-modal-install]');
          if (modalInstallBtn) modalInstallBtn.hidden = false;
        }
      }
    };

    const handleAppInstalledUI = () => {
      deferredPrompt = null;
      earlyDeferredPrompt = null;
      setInstallButtonsVisible(false);
      closeInstallModal();
      if (dialerStatus) {
        showDialerBubble('WatsapGO has been installed on your device.', false);
      }
    };

    onPromptReadyCallback = syncPromptReadyUI;
    onAppInstalledCallback = handleAppInstalledUI;

    if (deferredPrompt && !isStandaloneMode()) {
      syncPromptReadyUI(deferredPrompt);
    }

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

    installButtons.forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (mobileMenu && menuToggle) {
          mobileMenu.classList.remove('is-open');
          menuToggle.setAttribute('aria-expanded', 'false');
        }

        if (deferredPrompt || earlyDeferredPrompt) {
          deferredPrompt = deferredPrompt || earlyDeferredPrompt;
          const handled = await triggerNativeInstall();
          if (handled) return;
        }

        lastTriggerEl = btn;
        const modal = ensureInstallModal();
        const modalInstallBtn = modal.querySelector('[data-pwa-modal-install]');
        if (modalInstallBtn) {
          modalInstallBtn.hidden = !deferredPrompt;
        }
        modal.hidden = false;
        const closeBtn = modal.querySelector('[data-pwa-close]');
        if (closeBtn) closeBtn.focus();
      });
    });
  }

  // Frozen Lake seasonal overlay over section#main
  const frozenMain = document.querySelector('#main');
  const frozenOverlay = document.querySelector('#frozenLakeOverlay');
  const frozenCanvas = document.querySelector('#frozenLakeCanvas');
  const frozenCloseBtn = document.querySelector('#frozenLakeClose');

  if (frozenMain && frozenOverlay && frozenCanvas && frozenCloseBtn) {
    const STORAGE_KEY = 'watsapgo_frozen_lake_hidden';
    const isHiddenSaved = (() => {
      try {
        return window.localStorage.getItem(STORAGE_KEY) === '1';
      } catch {
        return false;
      }
    })();

    const hideOverlayImmediate = () => {
      frozenMain.classList.remove('has-frozen-lake');
      frozenOverlay.hidden = true;
      frozenCloseBtn.hidden = true;
    };

    if (isHiddenSaved) {
      hideOverlayImmediate();
    } else {
      const ctx = frozenCanvas.getContext('2d');
      const prefersReduced =
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let width = 0;
      let height = 0;
      let dpr = 1;
      let rafId = 0;
      let stopped = false;

      // Deterministic seed helper so cracks stay crisp and consistent
      let seed = 4219;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      let snowMotes = [];
      let glints = [];
      let crackPaths = [];
      let dendritePaths = [];

      const buildDendrite = (cx, cy, angle, len, depth) => {
        const ex = cx + Math.cos(angle) * len;
        const ey = cy + Math.sin(angle) * len;
        dendritePaths.push({ x1: cx, y1: cy, x2: ex, y2: ey, depth });
        if (depth > 0 && len > 5) {
          const midX = cx + Math.cos(angle) * (len * 0.58);
          const midY = cy + Math.sin(angle) * (len * 0.58);
          buildDendrite(midX, midY, angle - 0.62, len * 0.48, depth - 1);
          buildDendrite(midX, midY, angle + 0.62, len * 0.48, depth - 1);
        }
      };

      const buildCrack = (x, y, angle, segments, stepLen, branchesLeft) => {
        const pts = [{ x, y }];
        let cx = x;
        let cy = y;
        let a = angle;
        for (let i = 0; i < segments; i++) {
          const len = stepLen * (0.65 + rand() * 0.7);
          a += (rand() - 0.5) * 0.52;
          cx += Math.cos(a) * len;
          cy += Math.sin(a) * len;
          pts.push({ x: cx, y: cy });
          if (branchesLeft > 0 && i > 0 && i < segments - 1 && rand() < 0.38) {
            const side = rand() < 0.5 ? -1 : 1;
            buildCrack(
              cx,
              cy,
              a + side * (0.45 + rand() * 0.45),
              Math.max(2, segments - i - 1),
              stepLen * 0.68,
              branchesLeft - 1
            );
          }
        }
        crackPaths.push({ pts, depth: branchesLeft });
      };

      const rebuildSceneGeometry = () => {
        seed = 4219;
        crackPaths = [];
        dendritePaths = [];

        const edgeScale = Math.min(1, Math.max(0.45, width / 580));
        const holeX = Math.min(Math.max(106, width * 0.2), 146);
        const holeY = height - 22;

        // Corner & edge hairline ice cracks (kept near edges so center controls stay clear)
        buildCrack(0, height * 0.14, 0.3, 4, 15 * edgeScale, 1);
        buildCrack(0, height - 18, -0.2, 3, 18 * edgeScale, 1);
        buildCrack(width * 0.74, 0, Math.PI * 0.56, 3, 14 * edgeScale, 1);
        buildCrack(width, height * 0.16, Math.PI * 0.88, 4, 16 * edgeScale, 1);
        buildCrack(width, height * 0.74, Math.PI * 1.12, 4, 16 * edgeScale, 1);
        buildCrack(width * 0.58, height, -Math.PI * 0.62, 3, 14 * edgeScale, 1);

        // Radial cracks around the ice-fishing hole
        buildCrack(holeX + 12, holeY - 6, -0.32, 3, 14 * edgeScale, 1);
        buildCrack(holeX - 10, holeY - 8, -2.55, 2, 12 * edgeScale, 0);
        buildCrack(holeX + 14, holeY + 5, 0.25, 3, 13 * edgeScale, 0);

        // Corner fern-like frost dendrites
        buildDendrite(width - 2, 2, Math.PI * 0.78, 30 * edgeScale, 2);
        buildDendrite(width - 2, 2, Math.PI * 0.6, 20 * edgeScale, 2);
        buildDendrite(width - 2, 2, Math.PI * 0.94, 22 * edgeScale, 2);
        buildDendrite(width - 2, height - 2, -Math.PI * 0.76, 28 * edgeScale, 2);
        buildDendrite(width - 2, height - 2, -Math.PI * 0.58, 18 * edgeScale, 1);
        buildDendrite(2, height - 2, -Math.PI * 0.24, 22 * edgeScale, 2);
        buildDendrite(2, 2, Math.PI * 0.25, 20 * edgeScale, 1);

        snowMotes = Array.from({ length: 28 }, () => ({
          x: rand() * width,
          y: rand() * height,
          r: 0.7 + rand() * 1.4,
          vx: -0.08 - rand() * 0.14,
          vy: 0.12 + rand() * 0.24,
          alpha: 0.18 + rand() * 0.42,
        }));

        glints = Array.from({ length: 16 }, () => {
          const onEdge = rand() < 0.75;
          return {
            x: onEdge
              ? (rand() < 0.5 ? rand() * 48 : width - rand() * 52)
              : rand() * width,
            y: onEdge ? rand() * height : height - rand() * 46,
            phase: rand() * Math.PI * 2,
            speed: 0.015 + rand() * 0.025,
            size: 1 + rand() * 1.4,
          };
        });
      };

      const resizeCanvas = () => {
        const rect = frozenOverlay.getBoundingClientRect();
        width = Math.max(1, Math.round(rect.width));
        height = Math.max(1, Math.round(rect.height));
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        frozenCanvas.width = Math.round(width * dpr);
        frozenCanvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        rebuildSceneGeometry();
      };

      const px = (x, y, w, h, color, p) => {
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(x * p), Math.round(y * p), Math.ceil(w * p), Math.ceil(h * p));
      };

      const drawPixelScene = (t) => {
        const p = width < 420 ? 1.7 : 2;
        const holeX = Math.min(Math.max(108, width * 0.2), 146);
        const holeY = height - 22;

        // Frozen rim shelf along the bottom edge
        const shelfGrad = ctx.createLinearGradient(0, height - 48, 0, height);
        shelfGrad.addColorStop(0, 'rgba(130, 205, 250, 0)');
        shelfGrad.addColorStop(1, 'rgba(145, 218, 255, 0.2)');
        ctx.fillStyle = shelfGrad;
        ctx.fillRect(0, height - 48, width, 48);

        // Ice-fishing hole warm/cyan glow + ripple
        const holeGlow = ctx.createRadialGradient(holeX, holeY, 2, holeX, holeY, 26);
        holeGlow.addColorStop(0, 'rgba(120, 224, 255, 0.42)');
        holeGlow.addColorStop(0.55, 'rgba(72, 175, 232, 0.16)');
        holeGlow.addColorStop(1, 'rgba(72, 175, 232, 0)');
        ctx.fillStyle = holeGlow;
        ctx.beginPath();
        ctx.ellipse(holeX, holeY, 26, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        // Dark ice hole with crisp bright rim
        ctx.fillStyle = '#061522';
        ctx.beginPath();
        ctx.ellipse(holeX, holeY, 13, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(195, 240, 255, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(holeX, holeY, 13.5, 7, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle water ripple
        const ripple = (t * 0.014) % 1;
        ctx.strokeStyle = `rgba(170, 235, 255, ${(1 - ripple) * 0.5})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.ellipse(holeX, holeY, 3 + ripple * 8, 1.5 + ripple * 4, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Pixel-art origin near the left edge of the ice hole
        const ox = holeX - 58;
        const oy = height - 42;
        const bob = Math.sin(t * 0.004) > 0.25 ? 1 : 0;

        // Warm golden lantern pool on the ice beneath companion bot
        const lampX = ox + 17 * p;
        const lampY = oy + 11 * p;
        const lampPulse = 0.9 + Math.sin(t * 0.005) * 0.1;
        const warmGlow = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, 32 * lampPulse);
        warmGlow.addColorStop(0, 'rgba(255, 218, 130, 0.42)');
        warmGlow.addColorStop(0.45, 'rgba(255, 178, 72, 0.14)');
        warmGlow.addColorStop(1, 'rgba(255, 178, 72, 0)');
        ctx.fillStyle = warmGlow;
        ctx.beginPath();
        ctx.ellipse(lampX, lampY + 4, 34, 15, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(ox, oy);

        // Little wooden crate / tackle box
        px(1, 10, 5, 4, '#6e4f35', p);
        px(1, 10, 5, 1, '#9b734e', p);
        px(2, 11, 3, 2, '#b9936c', p);

        // Soft reflection under bot & angler
        ctx.globalAlpha = 0.22;
        px(9, 15, 7, 3, '#c8d6df', p);
        px(19, 15, 5, 3, '#725d4c', p);
        ctx.globalAlpha = 1;

        // Cozy pixel companion bot (warm cream chassis + glowing visor)
        px(10, 4, 5, 1, '#d8d2c6', p);
        px(9, 5, 7, 7, '#ece6da', p);
        px(9, 12, 7, 2, '#b6b0a4', p);
        px(10, 6, 5, 2, '#1d2d3a', p); // visor
        px(11, 6, 1, 1, '#7ce8ff', p); // eye left
        px(13, 6, 1, 1, '#7ce8ff', p); // eye right
        px(12, 2, 1, 2, '#9fa8b0', p); // antenna
        px(12, 1, 1, 1, '#ffcf6b', p); // antenna glow tip
        px(15, 8, 2, 3, '#ffcf6b', p); // little warm side lantern
        px(16, 9, 1, 1, '#fff6cf', p);

        // Pixel-art ice-fisher (beanie, warm parka, sitting by the hole)
        px(19, 4 + bob * 0.2, 4, 2, '#c86030', p); // orange beanie
        px(20, 3 + bob * 0.2, 2, 1, '#e87e42', p);
        px(20, 6, 3, 2, '#f0c4a0', p); // face
        px(18, 8, 6, 5, '#596b78', p); // jacket
        px(19, 8, 4, 2, '#d9cfc0', p); // scarf/fur trim
        px(23, 9, 2, 1, '#f0c4a0', p); // hand holding rod
        px(19, 13, 2, 2, '#28313a', p); // boot
        px(22, 13, 3, 1, '#28313a', p); // extended boot

        ctx.restore();

        // Fishing rod & bobbing line into the hole
        const rodStartX = ox + 24.5 * p;
        const rodStartY = oy + 9.2 * p;
        const tipX = holeX - 1;
        const tipY = holeY - 19 + bob;
        ctx.strokeStyle = '#9aa8b4';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(rodStartX, rodStartY);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(215, 242, 255, 0.72)';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(holeX, holeY + bob * 0.8);
        ctx.stroke();

        // Tiny glowing red/white bobber
        const by = holeY - 1 + bob * 0.9;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(holeX - 1.5), Math.round(by - 2), 3, 2);
        ctx.fillStyle = '#ff5a5f';
        ctx.fillRect(Math.round(holeX - 1.5), Math.round(by), 3, 2);
      };

      const render = (t) => {
        if (stopped) return;
        ctx.clearRect(0, 0, width, height);

        // Dendrite corner frost crystals
        ctx.lineCap = 'round';
        dendritePaths.forEach((seg) => {
          ctx.strokeStyle =
            seg.depth === 2
              ? 'rgba(215, 244, 255, 0.34)'
              : seg.depth === 1
                ? 'rgba(195, 236, 255, 0.24)'
                : 'rgba(180, 228, 255, 0.16)';
          ctx.lineWidth = seg.depth === 2 ? 1.1 : 0.75;
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();
        });

        // Etched hairline ice cracks
        crackPaths.forEach((crack) => {
          ctx.strokeStyle = 'rgba(8, 32, 52, 0.32)';
          ctx.lineWidth = crack.depth > 0 ? 1.6 : 1;
          ctx.beginPath();
          crack.pts.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y + 0.7);
            else ctx.lineTo(pt.x, pt.y + 0.7);
          });
          ctx.stroke();

          ctx.strokeStyle = crack.depth > 0 ? 'rgba(220, 246, 255, 0.56)' : 'rgba(195, 235, 255, 0.36)';
          ctx.lineWidth = crack.depth > 0 ? 0.95 : 0.65;
          ctx.beginPath();
          crack.pts.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.stroke();
        });

        // Charming pixel-art ice-fishing scene along the bottom rim
        drawPixelScene(t);

        // Specular frost glints
        glints.forEach((g) => {
          const twinkle = 0.2 + 0.8 * Math.max(0, Math.sin(t * g.speed * 0.06 + g.phase));
          ctx.fillStyle = `rgba(225, 248, 255, ${twinkle * 0.65})`;
          ctx.beginPath();
          ctx.arc(g.x, g.y, g.size * 0.55, 0, Math.PI * 2);
          ctx.fill();
        });

        // Gentle drifting snow motes
        snowMotes.forEach((m) => {
          if (!prefersReduced) {
            m.x += m.vx;
            m.y += m.vy;
            if (m.y > height + 4) {
              m.y = -4;
              m.x = Math.random() * width;
            }
            if (m.x < -4) {
              m.x = width + 4;
            }
          }
          ctx.fillStyle = `rgba(224, 246, 255, ${m.alpha})`;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        });

        if (!prefersReduced) {
          rafId = window.requestAnimationFrame(render);
        }
      };

      const onResize = () => {
        if (stopped) return;
        resizeCanvas();
        if (prefersReduced) {
          render(0);
        }
      };

      resizeCanvas();
      render(0);

      let resizeObserver = null;
      if (typeof window.ResizeObserver === 'function') {
        resizeObserver = new ResizeObserver(onResize);
        resizeObserver.observe(frozenOverlay);
      } else {
        window.addEventListener('resize', onResize);
      }

      frozenCloseBtn.addEventListener('click', () => {
        stopped = true;
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (resizeObserver) {
          resizeObserver.disconnect();
        } else {
          window.removeEventListener('resize', onResize);
        }
        try {
          window.localStorage.setItem(STORAGE_KEY, '1');
        } catch {
          // Ignore storage errors
        }
        frozenOverlay.classList.add('is-hiding');
        frozenCloseBtn.style.opacity = '0';
        frozenMain.classList.remove('has-frozen-lake');
        window.setTimeout(() => {
          frozenOverlay.hidden = true;
          frozenCloseBtn.hidden = true;
        }, 280);
      });
    }
  }
});