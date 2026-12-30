const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const oku = ad => fs.readFileSync(path.join(__dirname, '..', ad), 'utf8');
const veri = ad => JSON.parse(oku(ad).match(/<script id="help-content-data" type="application\/json">(.*?)<\/script>/s)[1]);
const SAYFALAR = ['yardim.html', 'en/yardim.html'];

// Sayfa betiğini küçük bir DOM karşılığında çalıştırır; verilen adresle açılan soruyu döndürür.
function acilan(sayfa, hash) {
  const ogeler = {};
  let kaydirilan = null;
  class Oge {
    constructor() { this.style = {}; this.dataset = {}; this.nitelik = {}; this.cocuklar = []; this.classList = { add() {}, remove() {}, toggle() {} }; }
    set id(v) { this._id = v; ogeler[v] = this; }
    get id() { return this._id; }
    appendChild(c) { this.cocuklar.push(c); return c; }
    setAttribute(a, v) { this.nitelik[a] = v; }
    hasAttribute(a) { return a in this.nitelik; }
    removeAttribute(a) { delete this.nitelik[a]; }
    addEventListener() {}
    querySelector() { return new Oge(); }
    querySelectorAll() { return []; }
    scrollIntoView() { kaydirilan = this.id; }
  }
  const html = oku(sayfa);
  const veriOge = new Oge();
  veriOge.textContent = JSON.stringify(veri(sayfa));
  ogeler['help-content-data'] = veriOge;
  const betik = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  vm.runInNewContext(betik, {
    document: { getElementById: id => ogeler[id] ?? (id.includes('__') ? null : (ogeler[id] = new Oge())), createElement: () => new Oge(), createTextNode: () => new Oge(), querySelector: () => new Oge(), querySelectorAll: () => [], addEventListener() {} },
    window: { addEventListener() {} }, location: { hash }, requestAnimationFrame() {}, console, setTimeout() {}, fetch() {},
  });
  const acik = Object.values(ogeler).filter(o => o.hasAttribute('open')).map(o => o.id);
  return { acik, kaydirilan };
}

test('Türkçe ve İngilizce Yardım aynı kategori, soru ve eski bağlantıları taşır', () => {
  const iskelet = ad => veri(ad).categories.map(c => [c.id, c.questions.map(q => [q.id, q.oncekiKimlikler ?? []])]);
  assert.deepEqual(iskelet('en/yardim.html'), iskelet('yardim.html'));
  for (const c of veri('en/yardim.html').categories) for (const q of c.questions) assert.ok(q.question && q.answer, q.id);
});

test('birleştirilen soruların eski bağlantıları iki dilde yeni soruyu açar', () => {
  for (const sayfa of SAYFALAR) {
    for (const [eski, yeni] of [
      ['hesap-guvenlik/hg-biyometrik', 'hesap-guvenlik__hg-pin'],
      ['hayattayim/ht-yanit-vermezsem', 'hayattayim__ht-nasil-calisir'],
      ['hayattayim/ht-guvenilir-kisi-devreye', 'hayattayim__ht-nasil-calisir'],
      ['benden-sonra/bs-hemen-mi', 'benden-sonra__bs-ne-zaman'],
      ['teslimatlar/teslimat-nedir', 'teslimatlar__teslimat-ne-zaman-baslar'],
      ['hesap-dogrulamalari/hd-nfc-sonra-ne-oluyor', 'hesap-dogrulamalari__hd-nfc-saklama'],
      ['hesap-dogrulamalari/hd-birden-fazla-yontem', 'hesap-dogrulamalari__hd-neden-dogrulama'],
      ['mesajlar/mesaj-silme', 'mesajlar__mesaj-silme'],
    ]) assert.deepEqual(acilan(sayfa, `#${eski}`), { acik: [yeni], kaydirilan: yeni }, `${sayfa} ${eski}`);
  }
});

test('görünmeyen sorunun bağlantısı kendi kategorisini açar', () => {
  for (const sayfa of SAYFALAR) {
    assert.deepEqual(acilan(sayfa, '#hesap-dogrulamalari/olmayan-soru'), { acik: [], kaydirilan: 'hesap-dogrulamalari' });
  }
});
