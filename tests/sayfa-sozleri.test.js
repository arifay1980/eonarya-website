const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// T8 SORUN-10, T21 SORUN-04/05/10/11: sayfaların kullanıcıya verdiği sözler gerçek davranışla aynı kalır.
const oku = ad => fs.readFileSync(path.join(__dirname, '..', ad), 'utf8');

function hataMetni(sayfa, kod) {
  const html = oku(sayfa);
  const bas = html.indexOf('  const HATALAR = {');
  const govde = html.slice(bas, html.indexOf('};', bas) + 2);
  const islev = html.slice(html.indexOf('  function gosterHata('));
  const ogeler = {};
  vm.runInNewContext(`${govde}\n${islev.slice(0, islev.indexOf('\n  }') + 4)}\ngosterHata(${JSON.stringify(kod)});`, {
    document: { getElementById: id => (ogeler[id] ??= {}) },
    goster: () => {},
  });
  return ogeler.hataMesaj.textContent;
}

test('gruptan çıkarılan kişi iki onay sayfasında da aynı nedeni görür', () => {
  for (const sayfa of ['onay.html', 'onay-hatirlatma.html']) {
    assert.equal(hataMetni(sayfa, 'gruptan_cikarildi'), 'Bu bağlantı artık geçerli değildir.');
  }
});

test('geçici sunucu hatası yeniden denenebilir diye yazılır', () => {
  for (const sayfa of ['mesaj.html', 'bilgi.html']) assert.match(hataMetni(sayfa, 'kayit_hatasi'), /tekrar deneyin/);
});

test('sonuç ekranları kapatamayacağı bir düğme göstermez', () => {
  for (const sayfa of ['onay.html', 'onay-hatirlatma.html', 'tercihler.html']) {
    const html = oku(sayfa);
    assert.doesNotMatch(html, /window\.close|Ekranı Kapat|[kK]apatBtn/, sayfa);
    assert.match(html, /Bu sayfayı kapatabilirsiniz\./, sayfa);
  }
});

test('mesaj almayı durdurmanın bütün sonucu işlemden önce yazılır', () => {
  const html = oku('tercihler.html');
  const onay = html.slice(html.indexOf('id="optOutOnay"'), html.indexOf('id="optOutBtn"'));
  assert.match(onay, /Hayattayım doğrulama talepleri de buna dahildir/);
  assert.match(onay, /geri alınamaz/);
});

test('ana sayfa Android takvimi ve hatırlatma tarihi sözü vermez', () => {
  for (const sayfa of ['index.html', 'en/index.html']) {
    const html = oku(sayfa);
    assert.doesNotMatch(html, /Google (Takvim|Calendar)/, sayfa);
    assert.doesNotMatch(html, /seçtiğin tarihte özelleştirilebilir|on the date you choose/, sayfa);
  }
});

test('onay sayfaları ada ek getirmez, bağlantının öncekiyle aynı olduğunu söylemez (B35)', () => {
  for (const sayfa of ['onay.html', 'onay-hatirlatma.html']) {
    const html = oku(sayfa);
    assert.doesNotMatch(html, /<\/strong>['’]/, sayfa);
    assert.doesNotMatch(html, /gönderilen bağlantıyla aynı/, sayfa);
  }
});

test('iletişim güncelleme sonucundan tercihlere dönülür; jeton adrese yazılmaz (A8)', () => {
  const html = oku('tercihler.html');
  const sonuc = html.slice(html.indexOf('id="iletisimTesekkur"'), html.indexOf('id="confirmOnay"'));
  assert.match(sonuc, /<a href="#" class="geri-link" id="iletisimSonucGeriLink">‹ Mesaj Tercihlerine Dön<\/a>/);
  const satir = html.split('\n').find(s => s.includes("getElementById('iletisimSonucGeriLink')"));
  let ekran; let engellendi = false; let isle;
  vm.runInNewContext(satir, {
    document: { getElementById: () => ({ addEventListener: (_, f) => { isle = f; } }) },
    goster: id => { ekran = id; },
  });
  isle({ preventDefault: () => { engellendi = true; } });
  assert.equal(ekran, 'hub');
  assert.equal(engellendi, true);
});
