const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// T8 SORUN-10, T21 SORUN-04/05/10/11: sayfaların kullanıcıya verdiği sözler gerçek davranışla aynı kalır.
const oku = ad => fs.readFileSync(path.join(__dirname, '..', ad), 'utf8');

function hataEkrani(sayfa, kod) {
  const html = oku(sayfa);
  const bas = html.indexOf('  const HATALAR = {');
  const govde = html.slice(bas, html.indexOf('  function goster(', bas));
  const islev = html.slice(html.indexOf('  function gosterHata('));
  const ogeler = {};
  vm.runInNewContext(`${govde}\n${islev.slice(0, islev.indexOf('\n  }') + 4)}\ngosterHata(${JSON.stringify(kod)});`, {
    document: { getElementById: id => (ogeler[id] ??= { style: {} }) },
    goster: () => {},
  });
  return ogeler;
}
const hataMetni = (sayfa, kod) => hataEkrani(sayfa, kod).hataMesaj.textContent;

test('yanıtına gerek kalmayan kişi neden açıklanmadan talebin sona erdiğini görür (B1/H11)', () => {
  for (const sayfa of ['onay.html', 'onay-hatirlatma.html']) {
    assert.match(oku(sayfa), /<h1 id="hataBaslik" style="display:none">Doğrulama talebi sona erdi<\/h1>/);
    for (const kod of ['yanlis_adim', 'tur_uyusmuyor', 'gruptan_cikarildi', 'protokol_bulunamadi']) {
      const e = hataEkrani(sayfa, kod);
      assert.equal(e.hataBaslik.style.display, '');
      assert.equal(e.hataMesaj.textContent, 'Bu doğrulama talebini yanıtlamanıza artık gerek yoktur. Sizden beklenen herhangi bir işlem bulunmamaktadır.');
    }
    const oyVeren = hataEkrani(sayfa, 'kullanilmis_link');
    assert.equal(oyVeren.hataBaslik.style.display, 'none');
    assert.match(oyVeren.hataMesaj.textContent, /zaten kaydedilmiştir/);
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

test('alıcı teyidi: ad sorulur, "Ben değilim" mesajı açmaz ve sunucuya istek atmaz, geri dönülebilir', async () => {
  const html = oku('mesaj.html');
  const betik = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  for (const [ad, soru] of [['Ayşe Y.', 'Bu mesaj Ayşe Y. için bırakıldı. Siz misiniz?'], ['', 'Bu mesaj size mi bırakıldı?']]) {
    const ogeler = {};
    const istekler = [];
    const oge = id => (ogeler[id] ??= { style: {}, focus() {}, replaceChildren() {}, addEventListener(_, f) { this.tikla = f; } });
    vm.runInNewContext(betik, {
      URLSearchParams, encodeURIComponent,
      document: { getElementById: oge, createTextNode: x => x, createElement: () => ({ append() {} }) },
      window: {
        location: { search: '' },
        EonaryaPrivate: {
          captureSensitiveParams: () => ({ token: 'a b' }),
          readWithToken: async (_, g) => { istekler.push(g); return { json: async () => ({ ok: true, sender_name: 'G', recipient_name: ad }) }; },
        },
      },
    });
    await new Promise(setImmediate);
    const gorunen = () => ['karsilama', 'degilim', 'icerik', 'hata'].filter(id => ogeler[id].style.display === '');
    assert.equal(ogeler.teyitMetin.textContent, soru);
    assert.deepEqual(gorunen(), ['karsilama']);
    ogeler.degilimBtn.tikla();
    assert.deepEqual(gorunen(), ['degilim']);
    assert.equal(ogeler.degilimTercih.href, 'tercihler.html#token=a%20b');
    assert.equal(istekler.length, 1);
    ogeler.geriBtn.tikla();
    assert.deepEqual(gorunen(), ['karsilama']);
    await ogeler.acBtn.tikla();
    assert.deepEqual(gorunen(), ['icerik']);
    assert.equal(istekler[1].ac, '1');
  }
});

// Tarama 21 (31.12.2026)
test('kendine mesajda durdurma sözü verilmez; eski sunucu yanıtında bağlantı durur', () => {
  const html = oku('mesaj.html').replace(/\r\n/g, '\n');
  const bas = html.indexOf('  function footerLinkleriDoldur(data) {');
  const islev = html.slice(bas, html.indexOf('\n  }', bas) + 4);
  const ciz = (veri) => {
    const ogeler = {};
    vm.runInNewContext(islev + '\nfooterLinkleriDoldur(' + JSON.stringify(veri) + ');', {
      token: 'tkn', document: { getElementById: id => (ogeler[id] ??= { style: {} }) },
    });
    return [ogeler.footerOptOut.innerHTML.includes('tercihler.html#token=tkn'), ogeler.degilimTercihMetni.style.display];
  };
  assert.deepEqual(ciz({ mesaj_tercihi_uygun: false }), [false, 'none']);
  assert.deepEqual(ciz({ mesaj_tercihi_uygun: true }), [true, '']);
  assert.deepEqual(ciz({}), [true, '']);
  assert.match(hataMetni('tercihler.html', 'kendine_mesaj'), /kendiniz için hazırladığınız/);
});

test('adres değişikliği yalnız tekrar eden mesajlar için söz verir', () => {
  const html = oku('tercihler.html');
  assert.doesNotMatch(html, /Bundan sonraki teslimatlar/);
  assert.match(html, /tekrar eden mesajlar yeni adresinize gönderilecek/);
});
