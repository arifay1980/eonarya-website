(function () {
  'use strict';

  const experience = window.EONARYA_EXPERIENCE || {};

  // URL-TOKEN-PARCA-20261210: yeni e-posta bağlantıları token'ı parça (`#token=…`) olarak taşır; parça sunucuya,
  // CDN erişim kaydına ve yönlendirmelere gitmez. Gönderilmiş eski bağlantılar sorgu (`?token=…`) biçimindedir
  // ve süreleri boyunca okunmaya devam eder. Aynı ad iki yerde varsa parça önceliklidir. Okunan değerler adres
  // çubuğundan silinir ve yalnız sekme geçmiş durumunda (history.state) tutulur; sayfa yenilense de çalışır.
  function captureSensitiveParams(names) {
    const url = new URL(window.location.href);
    // Yalnız `ad=değer` biçimli parça okunur; düz bağlantı çapası (`#bolum`) olduğu gibi kalır.
    const hashHam = url.hash.replace(/^#/, '');
    const parcaParametreli = hashHam.includes('=');
    const fragment = new URLSearchParams(parcaParametreli ? hashHam : '');
    const previous = (window.history.state && window.history.state.eonaryaPrivateParams) || {};
    const values = { ...previous };
    let changed = false;

    names.forEach((name) => {
      if (fragment.has(name)) {
        values[name] = fragment.get(name) || '';
        fragment.delete(name);
        url.searchParams.delete(name);
        changed = true;
      } else if (url.searchParams.has(name)) {
        values[name] = url.searchParams.get(name) || '';
        url.searchParams.delete(name);
        changed = true;
      } else if (!(name in values)) {
        values[name] = '';
      }
    });

    if (changed) {
      const kalanParca = parcaParametreli ? fragment.toString() : hashHam;
      const nextState = { ...(window.history.state || {}), eonaryaPrivateParams: values };
      window.history.replaceState(nextState, '', `${url.pathname}${url.search}${kalanParca ? '#' + kalanParca : ''}`);
    }
    return values;
  }

  // URL-TOKEN-GOVDE-20261210: token'lı okuma isteği adres satırına yazılmaz; Edge'e POST gövdesiyle gider
  // (Supabase Edge erişim logu sorgu dizesini saklar, gövdeyi saklamaz). Yanıt nesnesi fetch ile aynıdır.
  function readWithToken(endpoint, fields) {
    return window.fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eylem: 'oku', ...fields }),
    });
  }

  function hydrateSharedContent() {
    document.querySelectorAll('[data-content-path]').forEach((node) => {
      const path = (node.getAttribute('data-content-path') || '').split('.');
      const value = path.reduce((current, key) => current && current[key], experience);
      if (typeof value === 'string') node.textContent = value;
    });

    document.querySelectorAll('[data-support-link]').forEach((node) => {
      const kind = node.getAttribute('data-support-link');
      const labelKey = kind === 'message' ? 'messageLabel' : 'helpLabel';
      const hrefKey = kind === 'message' ? 'messageHref' : 'helpHref';
      const support = experience.SUPPORT_COPY || {};
      if (typeof support[labelKey] === 'string') node.textContent = support[labelKey];
      if (typeof support[hrefKey] === 'string') node.setAttribute('href', support[hrefKey]);
    });

    document.querySelectorAll('[data-support-href]').forEach((node) => {
      const kind = node.getAttribute('data-support-href');
      const hrefKey = kind === 'message' ? 'messageHref' : 'helpHref';
      const support = experience.SUPPORT_COPY || {};
      if (typeof support[hrefKey] === 'string') node.setAttribute('href', support[hrefKey]);
    });

    Object.values(experience.LEGAL_LINKS || {}).forEach(({ href, label }) => {
      if (typeof href !== 'string' || href.startsWith('{{')) return;
      document.querySelectorAll(`a[href="${href}"]`).forEach((link) => {
        link.textContent = label;
      });
    });

    document.querySelectorAll('a[href]').forEach((link) => {
      link.setAttribute('rel', 'noreferrer');
    });
  }

  const navigationGuard = new MutationObserver((records) => {
    records.forEach(({ addedNodes }) => {
      addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches('a[href]')) node.setAttribute('rel', 'noreferrer');
        node.querySelectorAll('a[href]').forEach((link) => link.setAttribute('rel', 'noreferrer'));
      });
    });
  });

  window.EonaryaPrivate = Object.freeze({ captureSensitiveParams, readWithToken });
  hydrateSharedContent();
  navigationGuard.observe(document.body, { childList: true, subtree: true });
})();
