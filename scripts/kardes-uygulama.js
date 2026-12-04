'use strict';

// Kardeş Eonarya uygulama deposunun yolu ve platformdan bağımsız metin karşılaştırması için tek sahip.
// Yol yalnız EONARYA_APP_ROOT ile değiştirilir; varsayılan bu deponun kardeşi olan '../Eonarya' klasörüdür.

const fs = require('node:fs');
const path = require('node:path');

const VARSAYILAN_UYGULAMA_KOKU = path.resolve(__dirname, '..', '..', 'Eonarya');

function uygulamaKoku() {
  if (process.env.EONARYA_APP_REPO && !process.env.EONARYA_APP_ROOT) {
    throw new Error('EONARYA_APP_REPO artık kullanılmıyor; aynı yolu EONARYA_APP_ROOT ile verin.');
  }
  return path.resolve(process.env.EONARYA_APP_ROOT || VARSAYILAN_UYGULAMA_KOKU);
}

// Kaynak okuyan betikler için: depo yoksa ham modül hatası yerine ne yapılacağını söyleyen hata verir.
function uygulamaKokuZorunlu() {
  const kok = uygulamaKoku();
  if (!fs.existsSync(path.join(kok, 'package.json'))) {
    throw new Error(
      `Eonarya uygulama deposu bulunamadı: ${kok}. ` +
      "Depoyu bu klasörün kardeşi olarak '../Eonarya' altına alın veya EONARYA_APP_ROOT ile tam yolunu verin.",
    );
  }
  return kok;
}

// Windows'ta core.autocrlf=true ile alınan kopyalar CRLF taşır; Git ve üretilen çıktılar LF'dir.
// Karşılaştırma ve kaynak özeti satır sonundan bağımsız olmalıdır.
function satirSonuLf(deger) {
  if (Buffer.isBuffer(deger)) return Buffer.from(deger.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
  return String(deger).replace(/\r\n/g, '\n');
}

module.exports = { VARSAYILAN_UYGULAMA_KOKU, uygulamaKoku, uygulamaKokuZorunlu, satirSonuLf };
