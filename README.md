# Piyasa Takip (iPhone 13 mini PWA)

Kripto paralar (USD - canlı Binance WebSocket), Amerikan Borsaları, Döviz (`USD/TL`, `EUR/TL`, `GBP/TL`, `CHF/TL`) ve Altın (`GR ALTIN`, `ATA LİRA`, `ÇEYREK`, `YARIM`, `TAM ALTIN`, `ONS ALTIN`, `GR GÜMÜŞ`) için anlık mobil piyasa takip uygulaması.

## GitHub + Vercel ile Ücretsiz Yayınlama (Mac/Wi-Fi Olmadan 4G/5G'de Kullanım)

1. GitHub'da yeni bir repo oluşturun (ör. `piyasa-takip`).
2. Bu klasörde aşağıdaki komutları çalıştırın:
   ```bash
   git remote add origin https://github.com/KULLANICI_ADINIZ/piyasa-takip.git
   git push -u origin main
   ```
3. [vercel.com](https://vercel.com) adresinde **Add New → Project** deyip `piyasa-takip` reposunu seçin.
4. Hiçbir ayar değiştirmeden **Deploy** butonuna tıklayın (Python Serverless API + `public/` statik PWA otomatik algılanır).
5. Verilen `https://piyasa-takip-xxx.vercel.app` adresini iPhone 13 mini'de **Safari** ile açıp **Paylaş → Ana Ekrana Ekle** diyerek uygulama olarak kullanın.

## Yerelde Çalıştırma
```bash
python3 server.py
```
