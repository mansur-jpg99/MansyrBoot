# Security Specification — MANSYR BOT

## 1. Data Invariants
1. Seluruh koleksi operasional (`botConfigs`, `whatsappConnections`, `botFeatures`, `messages`, `admins`) hanya dapat diakses oleh administrator terverifikasi (`email_verified == true` dan terdaftar di bootstrap admin atau `/admins/{uid}`).
2. Dokumen `/adminProfiles/{userId}` mengisolasi PII (`email`, `displayName`) agar hanya dapat dibaca dan diubah oleh pemilik akun (`request.auth.uid == userId`) atau super admin.
3. Setiap dokumen memiliki validasi `ownerUid == request.auth.uid` saat pembuatan dan menjaga `ownerUid` serta `createdAt` tetap imutabel saat pembaruan.
4. Setiap string memiliki batas `.size()` eksplisit untuk mencegah resource exhaustion, dan seluruh ID path divalidasi dengan `isValidId()`.
5. Seluruh timestamp (`createdAt`, `updatedAt`) wajib menggunakan `request.time` (server timestamp).

## 2. Dirty Dozen Payloads (Harus Menghasilkan PERMISSION_DENIED)
1. Unauthenticated read/write pada `/botConfigs/primary`.
2. Email admin spoofing dengan `email_verified: false` pada token auth.
3. Shadow update menyisipkan field liar `isSuperAdmin: true` pada `/botConfigs/primary`.
4. Mengubah `ownerUid` menjadi UID pengguna lain saat update `/botFeatures/{featureId}`.
5. Path ID poisoning dengan document ID > 128 karakter atau karakter ilegal (`../admin`) pada `/whatsappConnections/{id}`.
6. Memalsukan `createdAt` dengan timestamp masa lalu pada pembuatan `/messages/{messageId}`.
7. Membaca `/adminProfiles/{otherUid}` oleh pengguna biasa non-admin yang bukan pemilik dokumen.
8. Menambahkan diri sendiri ke `/admins/{myUid}` tanpa izin admin yang sah (privilege escalation).
9. Mengirim `command` dengan panjang > 40 karakter atau karakter spasi pada `/botFeatures/{id}`.
10. Mengirim `status` di luar enum (`"hacked"`) pada `/whatsappConnections/{id}`.
11. Mengirim `replyDelayMs` bernilai negatif atau > 30000 pada `/botConfigs/{id}`.
12. Mengirim `body` kosong atau > 2000 karakter pada `/messages/{id}`.
