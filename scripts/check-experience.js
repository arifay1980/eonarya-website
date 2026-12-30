#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const { uygulamaKokuZorunlu } = require('./kardes-uygulama');

let appRoot;
try {
  appRoot = uygulamaKokuZorunlu();
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exit(1);
}
const privatePages = ['mesaj.html', 'bilgi.html', 'onay.html', 'onay-hatirlatma.html', 'tercihler.html'];
const publicPages = ['index.html'];
const legalPages = ['gizlilik.html', 'kullanim-sartlari.html', 'aydinlatma.html', 'kvkk.html', 'ucuncu-kisi-aydinlatma.html', 'cerez-politikasi.html'];
const analyticsPages = [...publicPages, 'yardim.html', ...legalPages, 'blog/index.html'];
const edgeFunctions = ['get-message', 'get-approval-intro', 'approval-response', 'message-opt-out', 'recipient-contact-update'];

function read(base, file) {
  return fs.readFileSync(path.join(base, file), 'utf8');
}

function requireMatch(value, pattern, label) {
  if (!pattern.test(value)) throw new Error(label);
}

function requireText(value, expected, label) {
  if (!value.includes(expected)) throw new Error(label);
}

const content = JSON.parse(read(appRoot, 'supabase/functions/_shared/experience/content.json'));
const recipientContactUpdate = 'İletişim bilgilerinizi güncellemeniz, bu göndericiden gelecekte alacağınız tekrar eden mesajlarda yeni e-posta adresinizin kullanılmasını sağlar. Daha önce gönderilmeye başlanmış teslimatlar bu değişiklikten etkilenmez.';

if (content.DELIVERY_COPY.recipientContactUpdate !== recipientContactUpdate) {
  throw new Error('İletişim güncelleme kapsamı kilitli son metinden saptı');
}

for (const page of privatePages) {
  const html = read(root, page);
  requireMatch(html, /<meta name="robots" content="noindex, nofollow">/, `${page}: noindex eksik`);
  requireMatch(html, /<meta name="referrer" content="no-referrer">/, `${page}: no-referrer eksik`);
  requireMatch(html, /assets\/private-shell\.css/, `${page}: private shell CSS eksik`);
  requireMatch(html, /assets\/private-shell\.js/, `${page}: private shell JS eksik`);
  requireMatch(html, /generated\/experience-content\.js/, `${page}: content registry eksik`);
  requireMatch(html, /captureSensitiveParams\(\['token', 'ot', 'confirm'\]\)/, `${page}: güvenli query yakalama eksik`);
  requireMatch(html, /data-content-path="PRODUCT_COPY\.Eonarya\.recipient"/, `${page}: alıcı sayfası ürün metni bağı eksik`);
  if (html.includes('data-content-path="PRODUCT_COPY.Eonarya.short"')) throw new Error(`${page}: alıcı sayfası "sen" dilindeki tanımı kullanmamalı`);
  requireMatch(html, /data-support-link="help"/, `${page}: Yardım Merkezi bağı eksik`);
  requireMatch(html, /data-support-link="message"/, `${page}: destek mesajı bağı eksik`);
  if (page !== 'tercihler.html') {
    requireText(html, `data-support-href="message" href="${content.SUPPORT_COPY.messageHref}"`, `${page}: yanlış alıcı destek rotası bağı eksik`);
    requireText(html, `>${content.DELIVERY_COPY.wrongRecipientCta}</a>`, `${page}: yanlış alıcı CTA metni saptı`);
  }
  if (/new URLSearchParams\(window\.location\.search\)\.get\('(token|ot|confirm)'\)/.test(html)) {
    throw new Error(`${page}: hassas query doğrudan okunuyor`);
  }
}

for (const page of publicPages) {
  const html = read(root, page);
  requireMatch(html, /data-footer-variant="public"/, `${page}: public footer varyantı eksik`);
  requireMatch(html, /generated\/experience-content\.js/, `${page}: content registry eksik`);
}
for (const page of legalPages) {
  requireMatch(read(root, page), /data-footer-variant="legal"/, `${page}: legal footer varyantı eksik`);
}
requireMatch(read(root, 'yardim.html'), /data-footer-variant="support"/, 'yardim.html: support footer varyantı eksik');

for (const page of analyticsPages) {
  const html = read(root, page);
  requireMatch(html, /assets\/consent\.js/, `${page}: ortak consent JS eksik`);
  requireMatch(html, /assets\/consent\.css/, `${page}: ortak consent CSS eksik`);
  requireMatch(html, /data-cookie-settings/, `${page}: Çerez Ayarları bağlantısı eksik`);
  if (/googletagmanager\.com\/gtag\/js|gtag\(['"]config['"]/.test(html)) {
    throw new Error(`${page}: doğrudan veya ikinci GA4 yükleyicisi kaldı`);
  }
}

for (const page of privatePages) {
  const html = read(root, page);
  if (/assets\/consent\.(?:js|css)|data-cookie-settings|googletagmanager\.com\/gtag\/js/.test(html)) {
    throw new Error(`${page}: hassas sayfaya consent/Analytics entegrasyonu eklenmiş`);
  }
}

const preferences = read(root, 'tercihler.html');
requireText(preferences, 'data-content-path="DELIVERY_COPY.recipientContactUpdate"', 'tercihler.html: iletişim güncelleme registry bağı eksik');
requireText(preferences, 'const CONTACT_UPDATE_COPY = window.EONARYA_EXPERIENCE.DELIVERY_COPY.recipientContactUpdate;', 'tercihler.html: dinamik iletişim güncelleme registry bağı eksik');
requireText(preferences, recipientContactUpdate, 'tercihler.html: kilitli iletişim güncelleme metni eksik');

const messagePage = read(root, 'mesaj.html');
for (const removedGate of ['Bilgilendirmeyi okudum', 'id="okuduOnay"', 'onay-checkbox']) {
  if (messagePage.includes(removedGate)) throw new Error(`mesaj.html: kaldırılan aydınlatma kapısı kaldı: ${removedGate}`);
}
requireText(messagePage, 'id="acBtn" type="button">Evet, Mesajı Görüntüle</button>', 'mesaj.html: mesaj görüntüleme butonu koşulsuz değil');
requireText(messagePage, 'id="degilimBtn" type="button">Ben değilim</button>', 'mesaj.html: alıcı teyidinde "Ben değilim" seçeneği eksik');
requireText(messagePage, 'data-content-path="THIRD_PARTY_NOTICE.short"', 'mesaj.html: kısa üçüncü kişi katmanı eksik');
requireText(messagePage, 'href="/ucuncu-kisi-aydinlatma"', 'mesaj.html: doğrudan üçüncü kişi aydınlatma linki eksik');
if (/ucuncu-kisi-aydinlatma[^"'\s>]*\?(?:token|ot|confirm)=/.test(messagePage)) {
  throw new Error('mesaj.html: hukuki URL hassas token taşıyor');
}

const thirdPartyPage = read(root, 'ucuncu-kisi-aydinlatma.html');
requireText(thirdPartyPage, 'data-legal-canonical="UCUNCU_KISI_AYDINLATMA_METNI"', 'üçüncü kişi sayfası canonical üretim işareti eksik');
requireText(thirdPartyPage, 'Veri Sorumlusu: Arif Yıldırım', 'veri sorumlusu kimliği eksik');
requireText(thirdPartyPage, 'Web: eonarya.com', 'veri sorumlusu web bilgisi eksik');
if (thirdPartyPage.includes('Taslak') || thirdPartyPage.includes('[MEVCUT CANONICAL')) {
  throw new Error('kimlik blocker kapandıktan sonra taslak/yer tutucu izi kaldı');
}

const aydinlatmaPage = read(root, 'aydinlatma.html');
requireText(aydinlatmaPage, 'Veri Sorumlusu: Arif Yıldırım', 'genel aydınlatma veri sorumlusu kimliği eksik');
requireText(aydinlatmaPage, 'Web: eonarya.com', 'genel aydınlatma web bilgisi eksik');

const templatesSource = read(appRoot, 'supabase/functions/_shared/templates.ts');
for (const preservedWhy of [
  'CONTENT.WHY_RECEIVED.trustedPersonIntro',
  'CONTENT.WHY_RECEIVED.aliveApproval',
  'CONTENT.WHY_RECEIVED.approvalReminder',
  'CONTENT.WHY_RECEIVED.messageDelivery',
]) requireText(templatesSource, preservedWhy, `template role nedeni kayboldu: ${preservedWhy}`);
requireText(templatesSource, 'CONTENT.THIRD_PARTY_NOTICE.short', 'template ortak hukuki katmanı canonical değil');
requireText(templatesSource, '{{ucuncu_kisi_aydinlatma_url}}', 'template hukuki URL değişkeni eksik');

const processorSource = read(appRoot, 'supabase/functions/process-deliveries/index.ts');
requireText(processorSource, "const THIRD_PARTY_NOTICE_URL = 'https://www.eonarya.com/ucuncu-kisi-aydinlatma';", 'hukuki URL sabit ve tokensız değil');
requireText(processorSource, 'third_party_notice_version: THIRD_PARTY_NOTICE_VERSION', 'delivery snapshot hukuki sürüm kanıtı eksik');
requireText(processorSource, 'third_party_notice_presented: basarili', 'delivery snapshot sunum kanıtı gönderim sonucuna bağlı değil');

const home = read(root, 'index.html');
const hero = content.PRODUCT_COPY.Eonarya.web.title;
requireText(home, `aria-label="${hero}"`, 'Ana sayfa hero metni canonical kaynaktan saptı');
// Y-09 Karar 3: bağlamsal "senden sonra" modül adı gibi vurgulanmaz; resmî ad "Benden Sonra".
requireText(home, `>${hero}</h1>`, 'Ana sayfa hero görünür metni canonical kaynaktan saptı');
if (/<em>\s*senden sonra\s*<\/em>/i.test(home)) throw new Error('Ana sayfa hero: "senden sonra" ürün adı gibi vurgulanmamalı');
// Y-09 MD-121: ana sayfadaki her içerik bağlı statik metin canonical kaynakla birebir aynı olmalı.
for (const [, yol, metin] of home.matchAll(/data-content-path="([^"]+)"[^>]*>([^<]*)</g)) {
  const deger = yol.split('.').reduce((cur, k) => cur && cur[k], content);
  if (typeof deger !== 'string') throw new Error(`Ana sayfa: ${yol} canonical içerikte yok`);
  if (metin.trim() && metin !== deger) throw new Error(`Ana sayfa: ${yol} statik kopyası canonical kaynaktan saptı`);
}
// Y-09 Karar 2: tek destekleyici marka cümlesi SEO başlığı ve kapanışta kullanılır.
const DESTEK_VAADI = 'Bazı sözler doğru zamanı bekler';
requireText(home, `<title>Eonarya — ${DESTEK_VAADI}</title>`, 'SEO başlığı destekleyici marka cümlesinden saptı');
requireText(home, `<meta property="og:title" content="Eonarya — ${DESTEK_VAADI}">`, 'Open Graph başlığı destekleyici marka cümlesinden saptı');
requireText(home, `<meta name="twitter:title" content="Eonarya — ${DESTEK_VAADI}">`, 'Twitter başlığı destekleyici marka cümlesinden saptı');
requireText(home, '<h2 id="kapanis-baslik">Bazı sözler<br>doğru zamanı bekler.</h2>', 'Kapanış başlığı destekleyici marka cümlesinden saptı');
requireText(home, `content="${hero}"`, 'OG/Twitter açıklaması kilitli hero metninden saptı');
requireText(home, `"description":"${content.PRODUCT_COPY.Eonarya.short}"`, 'Schema açıklaması Eonarya.short kaynağından saptı');
requireText(home, content.PRODUCT_COPY.BendenSonra.web.body, 'Ana sayfa Benden Sonra web metni canonical kaynaktan saptı');
requireText(home, `data-support-link="message">${content.SUPPORT_COPY.messageLabel}</a>`, 'Ana sayfa destek etiketi canonical kaynaktan saptı');

const help = JSON.parse(read(root, 'generated/help-content.json'));
const helpAnswers = Object.fromEntries(help.categories.flatMap((category) => category.questions.map((question) => [question.id, question.answer])));
for (const [questionId, expected] of [
  ['mesaj-nedir', content.PRODUCT_COPY.Mesajlar.canonical],
  ['bs-nedir', content.PRODUCT_COPY.BendenSonra.canonical],
  ['ht-nedir', content.PRODUCT_COPY.Hayattayim.canonical],
  ['gk-nedir', content.PRODUCT_COPY.GuvenilirKisiler.canonical],
  ['plan-nedir', content.PRODUCT_COPY.Planlar.canonical],
]) {
  if (helpAnswers[questionId] !== expected) throw new Error(`Yardım cevabı canonical kaynaktan saptı: ${questionId}`);
}

for (const deprecated of [
  'İnsanların önemli gördükleri şeyleri zaman içinde takip eden',
  'insanların geleceğe bırakmak istedikleri mesajları',
  'yalnızca ölüm sonrası mesajları',
  'yalnızca Benden Sonra mesajları',
  'Bu değişiklik, bu göndericiden gelecekte yapılacak uygun teslimatlarda kullanılacak iletişim adresinizi günceller.',
  'ölüm sonrası mesaj',
  'Önem verdiğin şeyler, zamanı geldiğinde doğru kişiye ulaşsın.',
  'Zamanı geldiğinde ulaşsın',
  'Zamanı gelince ulaşsın',
  'ya da Senden Sonra',
  'Hayattayım yoklamaları',
  'İçeriği hazırla',
  'devamlılık',
  'DEVAMLILIK',
  'Kanalları sırayla kullanır',
  'İçeriğimi daha sonra',
  'Mesajını bugünden hazırla; kime ulaşacağını ve teslimat sırasını sen belirle.',
  'ilgili kişi olarak liste',
  'hayatta olmadığın doğrulandı',
]) {
  for (const page of [...privatePages, 'index.html', 'yardim.html']) {
    if (read(root, page).includes(deprecated)) throw new Error(`${page}: deprecated metin kaldı: ${deprecated}`);
  }
}

const privateShell = read(root, 'assets/private-shell.js');
requireMatch(privateShell, /history\.replaceState/, 'query cleanup replaceState eksik');
requireMatch(privateShell, /eonaryaPrivateParams/, 'refresh state koruması eksik');
requireMatch(privateShell, /setAttribute\('rel', 'noreferrer'\)/, 'dinamik noreferrer koruması eksik');
if (/localStorage|sessionStorage/.test(privateShell)) throw new Error('Hassas parametreler kalıcı storage kullanıyor');

// Gerçek browser API sözleşmesini küçük bir VM kabuğunda doğrula: ilk açılışta
// query temizlenir, token history.state'e alınır ve temiz URL ile yenileme
// simülasyonunda aynı token geri okunur.
const fakeLocation = { href: 'https://eonarya.com/mesaj.html?preview=1&token=test-token&ot=test-opt' };
const fakeHistory = {
  state: null,
  replaceState(state, _title, nextUrl) {
    this.state = state;
    fakeLocation.href = new URL(nextUrl, fakeLocation.href).href;
  },
};
const fakeDocument = { body: {}, querySelectorAll: () => [] };
const context = {
  URL,
  URLSearchParams,
  window: { location: fakeLocation, history: fakeHistory, EONARYA_EXPERIENCE: {} },
  document: fakeDocument,
  MutationObserver: class { observe() {} },
  Element: class {},
};
vm.runInNewContext(privateShell, context);
const firstCapture = context.window.EonaryaPrivate.captureSensitiveParams(['token', 'ot', 'confirm']);
if (fakeLocation.href !== 'https://eonarya.com/mesaj.html?preview=1') throw new Error('Query cleanup URL sonucu hatalı');
if (firstCapture.token !== 'test-token' || firstCapture.ot !== 'test-opt') throw new Error('İlk token yakalama başarısız');
const refreshCapture = context.window.EonaryaPrivate.captureSensitiveParams(['token', 'ot', 'confirm']);
if (refreshCapture.token !== 'test-token' || refreshCapture.ot !== 'test-opt') throw new Error('Cleanup sonrası refresh token koruması başarısız');

for (const fn of edgeFunctions) {
  const source = read(appRoot, `supabase/functions/${fn}/index.ts`);
  requireMatch(source, /'Cache-Control': 'no-store'/, `${fn}: no-store eksik`);
  for (const status of source.matchAll(/new Response\([\s\S]*?\{\s*status:\s*(\d+)[\s\S]*?\}\s*\)/g)) {
    if (!/headers:[\s\S]*corsHeaders|headers:\s*corsHeaders/.test(status[0])) {
      throw new Error(`${fn}: ${status[1]} yanıtında no-store/CORS header zinciri eksik`);
    }
  }
}

const templates = read(appRoot, 'supabase/functions/_shared/experience/emailShell.ts');
for (const url of [
  'https://www.eonarya.com/assets/email/header-logo.png',
  'https://www.eonarya.com/assets/email/footer-logo.png',
]) {
  if (!templates.includes(url)) throw new Error(`E-posta asset URL uyumluluğu bozuldu: ${url}`);
}

const manifest = JSON.parse(read(root, 'generated/experience-manifest.json'));
for (const expected of [
  'assets/brand/logo-dark.png',
  'assets/brand/logo-light.png',
  'assets/brand/symbol-dark.png',
  'assets/email/header-logo.png',
  'assets/email/footer-logo.png',
]) {
  if (!manifest.outputs[expected]) throw new Error(`Canonical logo manifest kaydı eksik: ${expected}`);
}

const design = JSON.parse(read(appRoot, 'supabase/functions/_shared/experience/design-tokens.json'));
const siteCss = read(root, 'assets/site.css').toLowerCase();
for (const name of ['night', 'paper', 'ink', 'soft', 'line', 'accent', 'accentDark', 'orbit', 'white', 'whiteSoft']) {
  const value = design.colors[name];
  if (!siteCss.includes(`--${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${String(value).toLowerCase()}`)) {
    throw new Error(`Ana site ile canonical renk tokenı drift etti: ${name}`);
  }
}

// UI çalışmasının kritik backend semantiğini sessizce değiştirmediğini doğrulayan
// davranış sözleşmeleri. Bunlar yalnız dosya varlığı değil, kullanıcıya dönen
// hata/erişim ve tek-kullanım kurallarının birlikte korunmasını sınar.
// Süre get-message içinde sabitlenmez: tek kaynak ortak erişim modülü,
// yeni teslimatlarda değişmez snapshot ve eski teslimatlarda fallback korunur.
const messageViewAccess = read(appRoot, 'shared/messageViewAccess.js');
for (const contract of [
  /export const MESAJ_ERISIM_FREE_GUN\s*=\s*7\b/,
  /export const MESAJ_ERISIM_PLUS_GUN\s*=\s*30\b/,
  /export function mesajErisimGunSayisi\(/,
  /export function snapshotErisimGununuCoz\(/,
  /export function mesajErisimSuresiDolduMu\(/,
]) requireMatch(messageViewAccess, contract, `ortak mesaj erişim süresi sözleşmesi eksik: ${contract}`);

const getMessage = read(appRoot, 'supabase/functions/get-message/index.ts');
for (const contract of [
  /from ['"]\.\.\/\.\.\/\.\.\/shared\/messageViewAccess\.js['"]/,
  /snapshotErisimGununuCoz\(snapshot\?\.view_access_days\)/,
  /sureGunu\s*=\s*mesajErisimGunSayisi\(gonderenProfil\?\.is_plus === true\)/,
  /mesajErisimSuresiDolduMu\(data\.attempted_at as string,\s*sureGunu\)/,
  /hata: 'erisim_suresi_doldu'/,
  /ac \? 'MESSAGE_OPENED' : 'PAGE_OPENED'/,
  /if \(ac\) \{[\s\S]*response\.message_body/,
]) requireMatch(getMessage, contract, `get-message davranış sözleşmesi eksik: ${contract}`);

const processDeliveries = read(appRoot, 'supabase/functions/process-deliveries/index.ts');
for (const contract of [
  /const viewAccessDays = snapshotErisimGununuCoz\(vars\.__view_access_days\)\s*\?\?\s*MESAJ_ERISIM_FREE_GUN;/,
  /view_access_days:\s*viewAccessDays,/,
  /base\.__view_access_days\s*=\s*String\(mesajErisimGunSayisi\(profilRec\?\.is_plus === true\)\)/,
]) requireMatch(processDeliveries, contract, `teslimat anı erişim snapshot sözleşmesi eksik: ${contract}`);

const approval = read(appRoot, 'supabase/functions/approval-response/index.ts');
for (const contract of [
  /used_at\)\s+return \{ ok: false, hata: \(link as any\)\.response_id \? 'kullanilmis_link' : 'yanlis_adim' \}/,
  /expires_at\)[\s\S]*hata: 'suresi_dolmus'/,
  /current_step !== 'onay_grubunda'/,
  /attempt_number !== \(protokol as any\)\.verification_attempt_count/,
  /\.update\(\{ used_at: simdi \}\)[\s\S]*\.is\('used_at', null\)/,
]) requireMatch(approval, contract, `approval single-use/state sözleşmesi eksik: ${contract}`);

const optOut = read(appRoot, 'supabase/functions/message-opt-out/index.ts');
for (const contract of [
  /recipient_type/,
  /message_opt_outs/,
  /await optOutSonuclariniTamamla\(/,
]) requireMatch(optOut, contract, `opt-out kapsam sözleşmesi eksik: ${contract}`);
// Eşik denetimi ortak tamamlayıcıdadır; iki halka birlikte aranır.
requireMatch(read(appRoot, 'supabase/functions/_shared/bekleyenSahipBildirimi.ts'), /await onayGrubuEsikKontrolu\(/, 'opt-out eşik denetimi eksik');

const contactUpdate = read(appRoot, 'supabase/functions/recipient-contact-update/index.ts');
for (const contract of [
  /confirm === 'old'/,
  /confirm === 'new'/,
  /req\.method === 'GET'/,
  /req\.method === 'POST'/,
]) requireMatch(contactUpdate, contract, `contact update doğrulama sözleşmesi eksik: ${contract}`);

console.log('✓ Web deneyim regression kontrolleri geçti');
