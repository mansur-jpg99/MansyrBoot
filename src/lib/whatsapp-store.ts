import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type GatewayConnectionState = 'connected' | 'disconnected' | 'incomplete';

export interface StoredWhatsAppSecrets {
  accessToken: string;
  phoneNumberId: string;
  wabaId: string;
  verifyToken: string;
  appSecret: string;
  isConnected: boolean;
  verifiedPhoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
}

export interface EffectiveWhatsAppConfig {
  accessToken: string;
  phoneNumberId: string;
  wabaId: string;
  verifyToken: string;
  appSecret: string;
  connectionState: GatewayConnectionState;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
  sources: {
    accessToken: 'backend_store' | 'env' | 'none';
    phoneNumberId: 'backend_store' | 'env' | 'none';
    wabaId: 'backend_store' | 'env' | 'none';
    verifyToken: 'backend_store' | 'env' | 'none';
    appSecret: 'backend_store' | 'env' | 'none';
  };
}

interface EncryptedEnvelope {
  v: 1;
  iv: string;
  tag: string;
  data: string;
}

const DEFAULT_STORED: StoredWhatsAppSecrets = {
  accessToken: '',
  phoneNumberId: '',
  wabaId: '',
  verifyToken: '',
  appSecret: '',
  isConnected: false,
  verifiedPhoneNumberId: '',
  displayPhoneNumber: null,
  verifiedName: null,
  qualityRating: null,
  lastCheckedAt: null,
  lastError: null,
  updatedAt: null,
};

function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isMaskedPlaceholder(value: string): boolean {
  return value.includes('••••') || value.includes('****');
}

export class WhatsAppConfigStore {
  private readonly storeDir: string;
  private readonly configFile: string;
  private readonly keyFile: string;

  constructor(baseDir: string) {
    this.storeDir = path.resolve(baseDir, '.mansyr-server');
    this.configFile = path.join(this.storeDir, 'whatsapp-gateway.enc.json');
    this.keyFile = path.join(this.storeDir, '.master.key');
  }

  private ensureStoreDir(): void {
    if (!fs.existsSync(this.storeDir)) {
      fs.mkdirSync(this.storeDir, { recursive: true, mode: 0o700 });
    }
  }

  private getEncryptionKey(): Buffer {
    const envSecret = cleanString(process.env.WHATSAPP_CONFIG_ENCRYPTION_KEY);
    if (envSecret) {
      return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
    }

    this.ensureStoreDir();
    if (fs.existsSync(this.keyFile)) {
      const hex = fs.readFileSync(this.keyFile, 'utf8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        return Buffer.from(hex, 'hex');
      }
    }

    const generated = crypto.randomBytes(32);
    fs.writeFileSync(this.keyFile, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
    return generated;
  }

  private readStored(): StoredWhatsAppSecrets {
    try {
      if (!fs.existsSync(this.configFile)) {
        return { ...DEFAULT_STORED };
      }

      const raw = fs.readFileSync(this.configFile, 'utf8');
      const envelope = JSON.parse(raw) as EncryptedEnvelope;
      if (!envelope || envelope.v !== 1 || !envelope.iv || !envelope.tag || !envelope.data) {
        return { ...DEFAULT_STORED };
      }

      const key = this.getEncryptionKey();
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(envelope.iv, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(envelope.data, 'base64')),
        decipher.final(),
      ]).toString('utf8');

      const parsed = JSON.parse(decrypted) as Partial<StoredWhatsAppSecrets>;
      return {
        ...DEFAULT_STORED,
        ...parsed,
      };
    } catch (err) {
      console.error('Gagal membaca konfigurasi WhatsApp terenkripsi:', err);
      return { ...DEFAULT_STORED };
    }
  }

  private writeStored(next: StoredWhatsAppSecrets): void {
    this.ensureStoreDir();
    const key = this.getEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = JSON.stringify(next);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    const envelope: EncryptedEnvelope = {
      v: 1,
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      data: encrypted.toString('base64'),
    };

    fs.writeFileSync(this.configFile, JSON.stringify(envelope, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  getEffectiveConfig(): EffectiveWhatsAppConfig {
    const stored = this.readStored();
    const envToken = cleanString(process.env.WHATSAPP_ACCESS_TOKEN);
    const envPhoneId = cleanString(process.env.WHATSAPP_PHONE_NUMBER_ID);
    const envWabaId = cleanString(process.env.WHATSAPP_WABA_ID);
    const envVerify = cleanString(process.env.WHATSAPP_VERIFY_TOKEN);
    const envSecret = cleanString(process.env.WHATSAPP_APP_SECRET);

    const accessToken = stored.accessToken || envToken;
    const phoneNumberId = stored.phoneNumberId || envPhoneId;
    const wabaId = stored.wabaId || envWabaId;
    const verifyToken = stored.verifyToken || envVerify;
    const appSecret = stored.appSecret || envSecret;

    const hasRequired = Boolean(accessToken && phoneNumberId && verifyToken);

    let connectionState: GatewayConnectionState = 'incomplete';
    if (!hasRequired) {
      connectionState = 'incomplete';
    } else if (stored.isConnected && stored.verifiedPhoneNumberId === phoneNumberId) {
      connectionState = 'connected';
    } else {
      connectionState = 'disconnected';
    }

    return {
      accessToken,
      phoneNumberId,
      wabaId,
      verifyToken,
      appSecret,
      connectionState,
      displayPhoneNumber: connectionState === 'connected' ? stored.displayPhoneNumber : null,
      verifiedName: connectionState === 'connected' ? stored.verifiedName : null,
      qualityRating: connectionState === 'connected' ? stored.qualityRating : null,
      lastCheckedAt: stored.lastCheckedAt,
      lastError: stored.lastError,
      updatedAt: stored.updatedAt,
      sources: {
        accessToken: stored.accessToken ? 'backend_store' : envToken ? 'env' : 'none',
        phoneNumberId: stored.phoneNumberId ? 'backend_store' : envPhoneId ? 'env' : 'none',
        wabaId: stored.wabaId ? 'backend_store' : envWabaId ? 'env' : 'none',
        verifyToken: stored.verifyToken ? 'backend_store' : envVerify ? 'env' : 'none',
        appSecret: stored.appSecret ? 'backend_store' : envSecret ? 'env' : 'none',
      },
    };
  }

  saveCredentials(input: {
    accessToken?: string;
    phoneNumberId?: string;
    wabaId?: string;
    verifyToken?: string;
    appSecret?: string;
  }): EffectiveWhatsAppConfig {
    const prev = this.readStored();
    const nextTokenInput = cleanString(input.accessToken);
    const nextVerifyInput = cleanString(input.verifyToken);
    const nextSecretInput = cleanString(input.appSecret);
    const nextPhoneId = cleanString(input.phoneNumberId);
    const nextWabaId = cleanString(input.wabaId);

    const nextAccessToken =
      nextTokenInput && !isMaskedPlaceholder(nextTokenInput) ? nextTokenInput : prev.accessToken;
    const nextVerifyToken =
      nextVerifyInput && !isMaskedPlaceholder(nextVerifyInput) ? nextVerifyInput : prev.verifyToken;
    const nextAppSecret =
      nextSecretInput && !isMaskedPlaceholder(nextSecretInput) ? nextSecretInput : prev.appSecret;

    const credentialsChanged =
      nextAccessToken !== prev.accessToken ||
      nextPhoneId !== prev.phoneNumberId ||
      nextWabaId !== prev.wabaId ||
      nextVerifyToken !== prev.verifyToken ||
      nextAppSecret !== prev.appSecret;

    const nextStored: StoredWhatsAppSecrets = {
      accessToken: nextAccessToken,
      phoneNumberId: nextPhoneId,
      wabaId: nextWabaId,
      verifyToken: nextVerifyToken,
      appSecret: nextAppSecret,
      // Jangan pernah menandai terhubung sebelum tes koneksi ke Meta berhasil
      isConnected: credentialsChanged ? false : prev.isConnected,
      verifiedPhoneNumberId: credentialsChanged ? '' : prev.verifiedPhoneNumberId,
      displayPhoneNumber: credentialsChanged ? null : prev.displayPhoneNumber,
      verifiedName: credentialsChanged ? null : prev.verifiedName,
      qualityRating: credentialsChanged ? null : prev.qualityRating,
      lastCheckedAt: credentialsChanged ? null : prev.lastCheckedAt,
      lastError: credentialsChanged ? null : prev.lastError,
      updatedAt: new Date().toISOString(),
    };

    this.writeStored(nextStored);
    return this.getEffectiveConfig();
  }

  recordConnectionSuccess(result: {
    phoneNumberId: string;
    displayPhoneNumber: string | null;
    verifiedName: string | null;
    qualityRating: string | null;
  }): EffectiveWhatsAppConfig {
    const prev = this.readStored();
    const nextStored: StoredWhatsAppSecrets = {
      ...prev,
      isConnected: true,
      verifiedPhoneNumberId: result.phoneNumberId,
      displayPhoneNumber: result.displayPhoneNumber,
      verifiedName: result.verifiedName,
      qualityRating: result.qualityRating,
      lastCheckedAt: new Date().toISOString(),
      lastError: null,
    };
    this.writeStored(nextStored);
    return this.getEffectiveConfig();
  }

  recordConnectionFailure(errorMessage: string): EffectiveWhatsAppConfig {
    const prev = this.readStored();
    const nextStored: StoredWhatsAppSecrets = {
      ...prev,
      isConnected: false,
      verifiedPhoneNumberId: '',
      displayPhoneNumber: null,
      verifiedName: null,
      qualityRating: null,
      lastCheckedAt: new Date().toISOString(),
      lastError: errorMessage,
    };
    this.writeStored(nextStored);
    return this.getEffectiveConfig();
  }

  disconnect(): EffectiveWhatsAppConfig {
    const prev = this.readStored();
    const nextStored: StoredWhatsAppSecrets = {
      ...prev,
      isConnected: false,
      verifiedPhoneNumberId: '',
      displayPhoneNumber: null,
      verifiedName: null,
      qualityRating: null,
      lastCheckedAt: new Date().toISOString(),
      lastError: null,
    };
    this.writeStored(nextStored);
    return this.getEffectiveConfig();
  }

  clearStoredConfig(): EffectiveWhatsAppConfig {
    this.writeStored({ ...DEFAULT_STORED, updatedAt: new Date().toISOString() });
    return this.getEffectiveConfig();
  }
}

export function maskSecret(secret: string): string | null {
  if (!secret) return null;
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}
