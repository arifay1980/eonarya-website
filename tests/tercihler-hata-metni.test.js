const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// recipient-contact-update ret kodları → alıcı tercihleri sayfasında görünen metin.
const html = fs.readFileSync(path.join(__dirname, '..', 'tercihler.html'), 'utf8');
function kesit(bas, son) {
  const i = html.indexOf(bas);
  const j = html.indexOf(son, i);
  assert.ok(i >= 0 && j > i, `kesit bulunamadı: ${bas}`);
  return html.slice(i, j);
}
const kaynak = kesit('  const HATALAR = {', '  const TUM_EKRANLAR')
  + kesit('  function gosterHata(', '  let senderName')
  + kesit('  async function iletisimKaydet(', "  document.getElementById('optOutAcBtn')");

const GENEL = 'Bir hata oluştu.';
const SINIR = 'Kısa sürede çok fazla güncelleme talebi gönderildi. Lütfen daha sonra tekrar deneyin.';
const BEKLENEN = {
  token_eksik: 'Link eksik veya hatalı. Lütfen orijinal linki kullanın.',
  gecersiz_token: 'Bu link geçersiz.',
  kapsam_disi: 'Bu işlem yalnızca ölüm sonrası teslimatlar için geçerlidir.',
  dogrulama_tamamlanmamis: 'Bu işlem yalnızca doğrulama tamamlandıktan sonra kullanılabilir.',
  bilgi_eksik: 'E-posta adresinizi girmelisiniz.',
  gecersiz_email: 'Girdiğiniz e-posta adresi geçerli değil.',
  telefon_henuz_desteklenmiyor: 'Telefon numarasıyla güncelleme şu an desteklenmiyor — yalnızca e-posta kullanabilirsiniz.',
  dogrulanabilir_kanal_yok: 'İletişim bilgilerinizi güncellemek için doğrulanabilir kayıtlı bir e-postanız bulunmalıdır.',
  gecersiz_alici: 'Bu link bir alıcıya bağlı değil.',
  cok_fazla_talep: SINIR,
  kayit_hatasi: 'İşleminiz kaydedilemedi. Lütfen tekrar deneyin.',
  gecersiz_onay_tokeni: 'Bu onay linki geçersiz.',
  onay_suresi_gecti: 'Bu onay linkinin süresi geçti. Lütfen değişiklik talebini yeniden başlatın.',
  bilinmeyen_kod: GENEL,
};

function sayfa(yanit) {
  const ogeler = {};
  const ekranlar = [];
  const api = vm.runInNewContext(`${kaynak}\n({ iletisimKaydet, gosterHata })`, {
    document: { getElementById: id => (ogeler[id] ??= { style: {}, value: 'yeni@example.com', textContent: '' }) },
    fetch: async () => yanit(),
    goster: id => ekranlar.push(id),
    CONTACT_EDGE: 'https://ornek.invalid', token: 'tkn',
  });
  return { ...api, ogeler, ekranlar };
}

for (const [kod, metin] of Object.entries(BEKLENEN)) {
  test(`form ve hata ekranı: ${kod}`, async () => {
    const s = sayfa(() => ({ status: kod === 'cok_fazla_talep' ? 429 : 400, json: async () => ({ ok: false, hata: kod }) }));
    await s.iletisimKaydet({ preventDefault() {} });
    assert.equal(s.ogeler.formHata.textContent, metin);
    assert.equal(s.ogeler.formHata.style.display, 'block');
    assert.equal(s.ogeler.kaydetBtn.disabled, false);
    assert.deepEqual(s.ekranlar, []);
    s.gosterHata(kod);
    assert.equal(s.ogeler.hataMesaj.textContent, metin);
    assert.deepEqual(s.ekranlar, ['hata']);
  });
}

test('bağlantı hatası ve başarı yolu değişmez', async () => {
  const kopuk = sayfa(() => { throw new Error('ag'); });
  await kopuk.iletisimKaydet({ preventDefault() {} });
  assert.equal(kopuk.ogeler.formHata.textContent, 'Bağlantı hatası. Lütfen sayfayı yenileyin.');
  const iyi = sayfa(() => ({ json: async () => ({ ok: true }) }));
  await iyi.iletisimKaydet({ preventDefault() {} });
  assert.deepEqual(iyi.ekranlar, ['iletisimTesekkur']);
});
