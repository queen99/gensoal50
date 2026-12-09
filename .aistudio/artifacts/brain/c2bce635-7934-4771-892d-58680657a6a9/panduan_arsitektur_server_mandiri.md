# Panduan Arsitektur Server Mandiri — KalamSoal

Dokumen ini merangkum daftar file, peran tiap komponen, serta penyesuaian teknis yang diperlukan apabila aplikasi **KalamSoal** dijalankan dan dimodifikasi pada hosting mandiri seperti **Vercel**, **HawkHost** (cPanel / Node.js / statis), maupun VPS.

---

## 1. Gambaran Arsitektur Saat Ini

Saat ini aplikasi berjalan sebagai satu kesatuan **Express + React SPA (Vite)**:

- **Backend & Server (`server.ts`)**
  - Saat pengembangan (`npm run dev`), `server.ts` menjalankan Vite middleware dan API Express pada port `3000`.
  - Saat produksi (`npm run build` lalu `npm run start`), `server.ts` melayani file statis hasil build dari folder `dist/` sekaligus endpoint API di bawah `/api/*`.
  - Endpoint utama yang tersedia:
    - `GET /api/health`
    - `GET /api/ai/models`
    - `POST /api/extract-pdf`
    - `POST /api/suggest-indicator`
    - `POST /api/suggest-stimulus`
    - `POST /api/generate-illustration`
    - `POST /api/generate-questions`
- **Frontend Generator (`src/components/AiQuestionGenerator.tsx`)**
  - Mengirim permintaan ke endpoint `/api/*` dengan header `Authorization: Bearer <Firebase ID Token>`.
  - Juga menyediakan mode **ChatGPT (Salin-Tempel)** yang tidak membutuhkan pemanggilan API server.
- **Autentikasi & Database (`src/lib/firebase.ts`, `src/lib/firestoreService.ts`, `firestore.rules`)**
  - Memakai Firebase Authentication (Google Sign-In) dan Cloud Firestore berdasarkan konfigurasi di `firebase-applet-config.json`.

---

## 2. Daftar File yang Perlu Dimodifikasi untuk Mode Multi-Pengguna di Server Mandiri

### A. Lapisan Backend (`server.ts` dan `package.json`)
1. **Verifikasi Token Sisi Server**
   - Saat ini `verifyFirebaseIdToken()` di `server.ts` melakukan validasi token melalui Identity Toolkit REST API.
   - Pada server mandiri, disarankan memasang **`firebase-admin`** di `package.json` untuk memverifikasi Firebase ID Token langsung di server dan mengakses Firestore dengan hak akses server.
2. **Penyimpanan Terenkripsi di Backend**
   - Gunakan modul enkripsi standar Node.js (misalnya AES-256-GCM lewat `node:crypto`) menggunakan *master key* yang hanya disimpan di environment variable server.
   - Buat endpoint backend terproteksi (wajib token Firebase) untuk menyimpan, memeriksa status aktif/nonaktif, dan menghapus konfigurasi pribadi milik `uid` pengguna terkait, tanpa pernah mengirim balik nilai rahasia mentah ke browser.
3. **Resolusi Kredensial per Pengguna (`uid`)**
   - Modifikasi `getAiClient()` dan `callOpenAiChatCompletion()` di `server.ts` agar memakai kredensial yang didekripsi untuk `verifiedUser.localId` (`uid`) dari permintaan yang masuk.
   - Modifikasi `GET /api/ai/models` (dan `GET /api/health`) agar membaca token pengguna sehingga status model yang tersedia mencerminkan kesiapan akun pengguna tersebut, bukan satu status global untuk semua pengguna.

### B. Lapisan Database & Aturan Keamanan (`firestore.rules`, `src/lib/firestoreService.ts`, `src/types.ts`)
1. **Aturan Firestore (`firestore.rules`)**
   - Koleksi `user_preferences/{uid}` yang ada saat ini hanya ditujukan untuk menyimpan nilai angka atau URL `http(s)://` dan masih dapat dibaca langsung oleh klien pemilik `uid` maupun Admin.
   - Untuk data sensitif pengguna pada server mandiri, pisahkan ke koleksi khusus yang ditutup penuh dari akses klien (`allow read, write: if false;`), sehingga hanya backend `server.ts` (melalui Firebase Admin SDK) yang dapat membaca dan menulis data terenkripsi tersebut.
2. **Tipe & Layanan Klien (`src/types.ts` & `src/lib/firestoreService.ts`)**
   - Perbarui tipe status konfigurasi AI per pengguna (hanya menyimpan flag ketersediaan dan waktu pembaruan terakhir).
   - Arahkan operasi simpan/hapus ke endpoint `/api/*` backend, bukan langsung ke Firestore dari browser.

### C. Lapisan Antarmuka Frontend (`src/components/UserSettingsPanel.tsx` & `src/components/AiQuestionGenerator.tsx`)
1. **`src/components/UserSettingsPanel.tsx`**
   - Hubungkan penyimpanan pengaturan pengguna ke endpoint backend dengan menyertakan token login Firebase (`Bearer`), dan tampilkan status apakah layanan sudah aktif atau belum.
2. **`src/components/AiQuestionGenerator.tsx`**
   - Sertakan header `Authorization: Bearer <token>` saat memanggil `/api/ai/models` agar pilihan model aktif mengikuti konfigurasi pengguna yang sedang login.
   - Berikan panduan jelas bila pengguna belum mengaktifkan model API dan arahkan ke tab **Pengaturan** atau mode **Salin-Tempel**.

---

## 3. Penyesuaian Khusus Berdasarkan Platform Hosting

### A. Hosting Serverless (Vercel)
`server.ts` saat ini menggunakan `app.listen(PORT)` sebagai proses Node.js permanen. Untuk Vercel:
1. **Format Serverless Functions**
   - Pecah rute `/api/*` menjadi Serverless Functions di folder `/api/` (atau ekspor handler Express tanpa memanggil `app.listen()`), lalu atur `vercel.json` untuk rewrite `/api/*` ke function dan fallback SPA ke `dist/index.html`.
2. **Batas Ukuran Request (~4,5 MB)**
   - Saat ini `server.ts` mengizinkan JSON hingga `15mb` dan PDF hingga `5 MB` dalam format base64 (yang membengkak ~33% saat dikirim sebagai teks). Pada Vercel, payload di atas ~4,5 MB akan gagal dengan status `413`.
   - Solusi: ekstrak teks PDF di browser sebelum dikirim, atau unggah berkas ke penyimpanan objek terlebih dahulu lalu kirim tautan/referensinya ke server.
3. **Batas Waktu Eksekusi (Timeout)**
   - Plan gratis Vercel memiliki batas durasi eksekusi fungsi sekitar 10 detik. Pembuatan banyak soal HOTS sekaligus atau pembuatan ilustrasi SVG bisa melebihi batas ini; pertimbangkan pembatasan jumlah soal per panggilan atau memakai backend Node.js permanen.

### B. Shared Hosting / cPanel (HawkHost dan Sejenisnya)
1. **Jika Tersedia Menu *Setup Node.js App* (CloudLinux / Passenger)**
   - Jalankan `npm run build` untuk menghasilkan folder `dist/`.
   - Compile/bundle `server.ts` menjadi satu berkas `.js` (misalnya menggunakan `esbuild` yang sudah ada di `package.json`) agar Passenger di cPanel tidak perlu menjalankan `tsx`.
   - Pilih runtime **Node.js 20 atau 22** di cPanel karena `unpdf` dan `AbortSignal.timeout()` membutuhkan versi Node.js modern.
   - Atur `NODE_ENV=production` dan seluruh environment variable melalui panel *Setup Node.js App* (variabel `PORT` akan ditangani otomatis oleh Passenger).
2. **Jika Hosting Hanya Mendukung File Statis / PHP (Tanpa Node.js)**
   - Unggah isi folder `dist/` hasil `npm run build` ke `public_html` dan tambahkan aturan `.htaccess` agar semua rute mengarah ke `index.html`.
   - Karena `server.ts` tidak dapat berjalan tanpa Node.js, letakkan backend `/api/*` di server terpisah (VPS, Cloud Run, Railway, atau Render), aktifkan **CORS** di `server.ts` untuk domain HawkHost Anda, lalu arahkan pemanggilan `/api/*` di frontend ke URL backend tersebut.

---

## 4. Checklist Wajib Setelah Pindah Domain (Firebase)

1. **Tambahkan Domain ke Authorized Domains**
   - Buka **Firebase Console → Authentication → Settings → Authorized domains**.
   - Daftarkan domain produksi baru Anda (misalnya domain `.vercel.app` atau domain HawkHost). Tanpa langkah ini, login Google (`signInWithPopup`) tidak akan diizinkan oleh Firebase.
2. **Deploy Ulang Aturan Firestore**
   - Pastikan `firestore.rules` terbaru sudah di-deploy ke project Firebase yang tercantum di `firebase-applet-config.json`.
3. **Pisahkan Environment Variables**
   - Simpan kunci enkripsi backend, kredensial Firebase Admin SDK, serta kunci fallback server hanya di pengaturan environment variables platform hosting—jangan pernah menyertakannya di repository Git maupun folder `dist/`.
