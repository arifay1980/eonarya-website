const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// URL-TOKEN-PARCA-20261210 / URL-TOKEN-GOVDE-20261210 — token'lı sayfaların ortak yakalama ve okuma sözleşmesi.
// Gerçek assets/private-shell.js çalıştırılır; tarayıcı nesneleri yalnız gereken kadar taklittir.
const kok = path.join(__dirname, '..');
const kabuk = fs.readFileSync(path.join(kok, 'assets', 'private-shell.js'), 'utf8');
const SAYFALAR = ['mesaj', 'bilgi', 'onay', 'onay-hatirlatma', 'tercihler'];

function tarayici(adres, oncekiDurum = null) {
  const gecmis = { state: oncekiDurum, cagrilar: [] };
  const fetchCagrilari = [];
  const window = {
    location: { href: adres },
    history: {
      get state() { return gecmis.state; },
      replaceState(durum, _baslik, url) { gecmis.state = durum; gecmis.cagrilar.push(url); },
    },
    fetch: async (url, secenek) => { fetchCagrilari.push({ url, secenek }); return { ok: true }; },
    EONARYA_EXPERIENCE: {},
  };
  const document = { querySelectorAll: () => [], body: {} };
  vm.runInNewContext(kabuk, {
    window, document, URL, URLSearchParams, JSON,
    Element: class {},
    MutationObserver: class { observe() {} },
  });
  return { api: window.EonaryaPrivate, gecmis, fetchCagrilari };
}

const ADLAR = ['token', 'ot', 'confirm'];

test('yeni bağlantı: parçadaki token okunur ve adres çubuğundan silinir', () => {
  const t = tarayici('https://eonarya.com/onay#token=onayTok&ot=gorTok');
  const d = t.api.captureSensitiveParams(ADLAR);
  assert.equal(d.token, 'onayTok');
  assert.equal(d.ot, 'gorTok');
  assert.equal(d.confirm, '');
  assert.deepEqual(t.gecmis.cagrilar, ['/onay']);
});

test('eski bağlantı: sorgudaki token okunmaya devam eder ve silinir', () => {
  const t = tarayici('https://eonarya.com/tercihler?confirm=old&token=eskiTok&utm=x');
  const d = t.api.captureSensitiveParams(ADLAR);
  assert.equal(d.token, 'eskiTok');
  assert.equal(d.confirm, 'old');
  assert.deepEqual(t.gecmis.cagrilar, ['/tercihler?utm=x']);
});

test('iki biçim birlikteyse parça önceliklidir, ikisi de adresten silinir', () => {
  const t = tarayici('https://eonarya.com/mesaj?token=sorguTok#token=parcaTok');
  assert.equal(t.api.captureSensitiveParams(ADLAR).token, 'parcaTok');
  assert.deepEqual(t.gecmis.cagrilar, ['/mesaj']);
});

test('düz çapa korunur, token yoksa adres değişmez', () => {
  const t = tarayici('https://eonarya.com/mesaj#bolum');
  const d = t.api.captureSensitiveParams(ADLAR);
  assert.equal(d.token, '');
  assert.deepEqual(t.gecmis.cagrilar, []);
});

test('sayfa yenilenince token sekme geçmiş durumundan okunur', () => {
  const ilk = tarayici('https://eonarya.com/bilgi#token=bilgiTok');
  ilk.api.captureSensitiveParams(ADLAR);
  const yenile = tarayici('https://eonarya.com/bilgi', ilk.gecmis.state);
  assert.equal(yenile.api.captureSensitiveParams(ADLAR).token, 'bilgiTok');
});

test('okuma isteği token\'ı adres satırına değil POST gövdesine yazar', async () => {
  const t = tarayici('https://eonarya.com/mesaj');
  await t.api.readWithToken('https://ornek.invalid/functions/v1/get-message', { token: 'tk', ac: '1' });
  assert.equal(t.fetchCagrilari.length, 1);
  const { url, secenek } = t.fetchCagrilari[0];
  assert.equal(url, 'https://ornek.invalid/functions/v1/get-message');
  assert.equal(secenek.method, 'POST');
  assert.equal(secenek.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(secenek.body), { eylem: 'oku', token: 'tk', ac: '1' });
});

for (const sayfa of SAYFALAR) {
  test(`${sayfa}.html: token sorgu dizesine yazılmaz, ortak okuma kullanılır`, () => {
    const html = fs.readFileSync(path.join(kok, `${sayfa}.html`), 'utf8');
    assert.doesNotMatch(html, /fetch\([^)]*['"]\?(?:token|confirm)=/, 'Edge okuması ?token= ile yapılmamalı');
    assert.doesNotMatch(html, /\.html\?token=/, 'Sayfalar arası bağlantı token\'ı sorguda taşımamalı');
    assert.match(html, /EonaryaPrivate\.readWithToken\(/);
    assert.match(html, /<script src="\/assets\/private-shell\.js\?v=\d{8}"><\/script>/, 'Kabuk betiği önbellek anahtarlı yüklenmeli');
  });
}
