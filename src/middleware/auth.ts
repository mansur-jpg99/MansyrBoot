import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getAdminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const requireAdminAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    res.status(503).json({
      error:
        'Konfigurasi Firebase Project ID di server belum tersedia (VITE_FIREBASE_PROJECT_ID / FIREBASE_PROJECT_ID).',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Akses ditolak: token autentikasi tidak ditemukan.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Akses ditolak: token autentikasi kosong.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    next();
  } catch (error) {
    console.error('Verifikasi token admin gagal:', error);
    res.status(401).json({ error: 'Sesi tidak valid atau telah kedaluwarsa. Silakan login ulang.' });
  }
};
