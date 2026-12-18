import dotenv from 'dotenv';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

dotenv.config();

function sanitizeEnvValue(val: string | undefined): string {
  if (!val) return '';
  return val.trim().replace(/^["']|["'],?;?$/g, '').trim();
}

export function getConfiguredServerProjectId(): string | null {
  const raw =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    '';
  const cleaned = sanitizeEnvValue(raw);
  return cleaned || null;
}

export function getAdminAuth(): Auth | null {
  const projectId = getConfiguredServerProjectId();
  if (!projectId) {
    return null;
  }

  const adminApp = getApps().length
    ? getApp()
    : initializeApp({
        projectId,
      });

  return getAuth(adminApp);
}
