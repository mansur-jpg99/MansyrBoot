import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import { requireAdminAuth, type AuthRequest } from './src/middleware/auth.ts';
import { maskSecret, WhatsAppConfigStore } from './src/lib/whatsapp-store.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GRAPH_API_VERSION = process.env.WHATSAPP_API_VERSION || 'v21.0';
const MAX_WEBHOOK_BUFFER = 100;
const whatsappStore = new WhatsAppConfigStore(__dirname);

interface BufferedWebhookMessage {
  id: string;
  externalMessageId: string;
  senderPhone: string;
  senderName: string;
  body: string;
  chatType: 'private' | 'group';
  commandUsed: string;
  replyStatus: 'received' | 'replied' | 'ignored' | 'failed';
  replyBody: string | null;
  receivedAt: string;
}

interface RuntimeBotFeature {
  command: string;
  enabled: boolean;
  accessScope: 'all' | 'private' | 'group' | 'owner';
  responseTemplate: string;
}

interface RuntimeBotConfig {
  botName: string;
  prefix: string;
  ownerPhone: string;
  autoReplyEnabled: boolean;
  welcomeMessage: string;
  unknownCommandMessage: string;
  maintenanceMode: boolean;
  features: RuntimeBotFeature[];
}

const webhookBuffer: BufferedWebhookMessage[] = [];

let runtimeBotConfig: RuntimeBotConfig = {
  botName: 'MANSYR BOT',
  prefix: '.',
  ownerPhone: '',
  autoReplyEnabled: false,
  welcomeMessage: 'Halo, terima kasih telah menghubungi layanan WhatsApp kami.',
  unknownCommandMessage: 'Perintah tidak dikenali. Ketik .menu untuk melihat daftar perintah.',
  maintenanceMode: false,
  features: [],
};

interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

function buildWhatsAppStatusPayload(req?: Request) {
  const effective = whatsappStore.getEffectiveConfig();
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  const appUrl = (process.env.APP_URL || '').trim();
  const host = req?.get('x-forwarded-host') || req?.get('host') || `localhost:${PORT}`;
  const proto = req?.get('x-forwarded-proto') || req?.protocol || 'https';
  const baseUrl = appUrl ? appUrl.replace(/\/$/, '') : `${proto}://${host}`;

  const isWhatsAppConfigured = Boolean(effective.accessToken && effective.phoneNumberId);
  const isWebhookConfigured = Boolean(effective.verifyToken);
  const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

  return {
    configured: effective.connectionState !== 'incomplete',
    connectionState: effective.connectionState,
    status: effective.connectionState === 'connected' ? 'ready' : effective.connectionState,
    apiVersion: GRAPH_API_VERSION,
    webhookUrl: `${baseUrl}/api/webhook/whatsapp`,
    checks: {
      hasAccessToken: Boolean(effective.accessToken),
      hasPhoneNumberId: Boolean(effective.phoneNumberId),
      hasWabaId: Boolean(effective.wabaId),
      hasVerifyToken: isWebhookConfigured,
      hasAppSecret: Boolean(effective.appSecret),
      hasSupabase: isSupabaseConfigured,
      canCallMetaApi: isWhatsAppConfigured,
    },
    phoneNumberId: effective.phoneNumberId || null,
    wabaId: effective.wabaId || null,
    maskedAccessToken: maskSecret(effective.accessToken),
    maskedPhoneNumberId: effective.phoneNumberId
      ? `${effective.phoneNumberId.slice(0, 4)}••••${effective.phoneNumberId.slice(-3)}`
      : null,
    maskedWabaId: effective.wabaId
      ? `${effective.wabaId.slice(0, 4)}••••${effective.wabaId.slice(-3)}`
      : null,
    displayPhoneNumber: effective.displayPhoneNumber,
    verifiedName: effective.verifiedName,
    qualityRating: effective.qualityRating,
    lastCheckedAt: effective.lastCheckedAt,
    lastError: effective.lastError,
    updatedAt: effective.updatedAt,
    sources: effective.sources,
  };
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyMetaSignature(rawBody: Buffer | undefined, signatureHeader: string | undefined, appSecret: string): boolean {
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return safeCompareStrings(expected, signatureHeader);
}

async function sendMetaWhatsAppMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  text: string,
  replyToMessageId?: string,
) {
  const endpoint = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`;
  const payload: Record<string, unknown> = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: {
      preview_url: false,
      body: text,
    },
  };

  if (replyToMessageId && replyToMessageId.trim()) {
    payload.context = { message_id: replyToMessageId.trim() };
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    const errObj = data.error as { message?: string } | undefined;
    throw new Error(errObj?.message || `Meta Graph API merespons status ${response.status}`);
  }
  return data;
}

async function mirrorMessageToSupabase(entry: {
  external_message_id: string;
  direction: string;
  chat_type: string;
  sender_phone: string;
  sender_name: string;
  body: string;
  command_used: string;
  reply_status: string;
}) {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !supabaseKey) return;

  try {
    const parsedUrl = new URL(supabaseUrl);
    if (parsedUrl.protocol !== 'https:') return;

    await fetch(`${parsedUrl.origin}/rest/v1/whatsapp_messages`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(entry),
    });
  } catch (err) {
    console.error('Sinkronisasi opsional Supabase gagal:', err);
  }
}

function sanitizeFirebaseEnv(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^["']|["'],?;?$/g, '').trim();
}

function isPlaceholderValue(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    !value ||
    lower.includes('your_') ||
    lower.includes('my_') ||
    lower.includes('placeholder') ||
    lower.includes('example') ||
    lower === 'undefined' ||
    lower === 'null'
  );
}

function getRuntimeFirebaseWebConfig() {
  const apiKey = sanitizeFirebaseEnv(
    process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY,
  );
  const authDomain = sanitizeFirebaseEnv(
    process.env.VITE_FIREBASE_AUTH_DOMAIN || process.env.FIREBASE_AUTH_DOMAIN,
  );
  const projectId = sanitizeFirebaseEnv(
    process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
  );
  const storageBucket = sanitizeFirebaseEnv(
    process.env.VITE_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET,
  );
  const messagingSenderId = sanitizeFirebaseEnv(
    process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || process.env.FIREBASE_MESSAGING_SENDER_ID,
  );
  const appId = sanitizeFirebaseEnv(
    process.env.VITE_FIREBASE_APP_ID || process.env.FIREBASE_APP_ID,
  );
  const firestoreDatabaseId = sanitizeFirebaseEnv(
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || process.env.FIREBASE_FIRESTORE_DATABASE_ID,
  );

  const missingKeys: string[] = [];
  const invalidReasons: string[] = [];

  if (isPlaceholderValue(apiKey)) {
    missingKeys.push('VITE_FIREBASE_API_KEY');
  } else if (!/^AIza[0-9A-Za-z_-]{20,}$/.test(apiKey)) {
    invalidReasons.push(
      'Format VITE_FIREBASE_API_KEY tidak valid (API Key Web Firebase harus diawali "AIza" tanpa tanda kutip, spasi, atau koma).',
    );
  }

  if (isPlaceholderValue(authDomain)) {
    missingKeys.push('VITE_FIREBASE_AUTH_DOMAIN');
  } else if (!authDomain.includes('.')) {
    invalidReasons.push('Format VITE_FIREBASE_AUTH_DOMAIN tidak valid (contoh: mnsyr-boot.firebaseapp.com).');
  }

  if (isPlaceholderValue(projectId)) {
    missingKeys.push('VITE_FIREBASE_PROJECT_ID');
  } else if (!/^[a-z0-9-]+$/.test(projectId)) {
    invalidReasons.push(
      'Format VITE_FIREBASE_PROJECT_ID tidak valid (harus huruf kecil/angka/tanda hubung, contoh: mnsyr-boot).',
    );
  }

  if (isPlaceholderValue(appId)) {
    missingKeys.push('VITE_FIREBASE_APP_ID');
  } else if (!appId.includes(':web:')) {
    invalidReasons.push('Format VITE_FIREBASE_APP_ID tidak valid (contoh: 1:1234567890:web:abcdef).');
  }

  const configured = missingKeys.length === 0 && invalidReasons.length === 0;

  return {
    configured,
    missingKeys,
    invalidReasons,
    config: configured
      ? {
          apiKey,
          authDomain,
          projectId,
          storageBucket,
          messagingSenderId,
          appId,
          firestoreDatabaseId,
        }
      : null,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf;
      },
    }),
  );

  // Runtime Firebase Web Config (public browser config, read live from process.env)
  app.get('/api/firebase-config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getRuntimeFirebaseWebConfig());
  });

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'MANSYR BOT Gateway', timestamp: new Date().toISOString() });
  });

  // Official Meta WhatsApp Cloud API Webhook Verification (GET)
  app.get('/api/webhook/whatsapp', (req: Request, res: Response) => {
    const { verifyToken } = whatsappStore.getEffectiveConfig();
    if (!verifyToken) {
      res.status(503).json({
        error: 'Verify Token WhatsApp belum dikonfigurasi pada server.',
      });
      return;
    }

    const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
    const token = typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
    const challenge = typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';

    if (mode === 'subscribe' && token && safeCompareStrings(token, verifyToken)) {
      res.status(200).send(challenge);
      return;
    }

    res.status(403).json({ error: 'Verifikasi token webhook Meta gagal.' });
  });

  // Official Meta WhatsApp Cloud API Webhook Receiver (POST)
  app.post('/api/webhook/whatsapp', async (req: RequestWithRawBody, res: Response) => {
    const waConfig = whatsappStore.getEffectiveConfig();
    if (waConfig.appSecret) {
      const signature = req.header('x-hub-signature-256');
      if (!verifyMetaSignature(req.rawBody, signature, waConfig.appSecret)) {
        res.status(401).json({ error: 'Tanda tangan X-Hub-Signature-256 tidak valid.' });
        return;
      }
    }

    const payload = req.body as {
      object?: string;
      entry?: Array<{
        changes?: Array<{
          value?: {
            metadata?: { phone_number_id?: string };
            contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
            messages?: Array<{
              id?: string;
              from?: string;
              type?: string;
              text?: { body?: string };
              context?: { id?: string };
            }>;
          };
        }>;
      }>;
    };

    if (payload?.object !== 'whatsapp_business_account') {
      res.status(404).json({ error: 'Event objek tidak didukung.' });
      return;
    }

    const accessToken = waConfig.accessToken;
    const defaultPhoneNumberId = waConfig.phoneNumberId;

    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value;
        if (!value?.messages?.length) continue;

        const phoneNumberId = value.metadata?.phone_number_id || defaultPhoneNumberId;
        const contactsMap = new Map<string, string>();
        for (const c of value.contacts || []) {
          if (c.wa_id && c.profile?.name) {
            contactsMap.set(c.wa_id, c.profile.name);
          }
        }

        for (const msg of value.messages) {
          const senderPhone = (msg.from || '').slice(0, 32);
          const senderName = (contactsMap.get(senderPhone) || senderPhone || 'Pengguna WhatsApp').slice(0, 80);
          const bodyText = (msg.text?.body || `[Pesan tipe ${msg.type || 'non-teks'}]`).slice(0, 2000);
          const externalMessageId = (msg.id || crypto.randomUUID()).slice(0, 128);
          const chatType: 'private' | 'group' = senderPhone.includes('@g.us') ? 'group' : 'private';

          let commandUsed = '';
          let replyBody: string | null = null;
          let replyStatus: 'received' | 'replied' | 'ignored' | 'failed' = 'received';

          const prefix = runtimeBotConfig.prefix || '.';
          const trimmed = bodyText.trim();

          if (!runtimeBotConfig.maintenanceMode && trimmed.startsWith(prefix)) {
            const rawCmd = trimmed.slice(prefix.length).split(/\s+/)[0]?.toLowerCase() || '';
            commandUsed = rawCmd.slice(0, 64);

            const matched = runtimeBotConfig.features.find(
              (f) => f.enabled && f.command.toLowerCase() === rawCmd,
            );

            if (matched) {
              const scopeAllowed =
                matched.accessScope === 'all' ||
                (matched.accessScope === 'private' && chatType === 'private') ||
                (matched.accessScope === 'group' && chatType === 'group') ||
                (matched.accessScope === 'owner' && senderPhone === runtimeBotConfig.ownerPhone);

              if (scopeAllowed && matched.responseTemplate) {
                replyBody = matched.responseTemplate
                  .replaceAll('{botName}', runtimeBotConfig.botName)
                  .replaceAll('{sender}', senderName);
              } else {
                replyStatus = 'ignored';
              }
            } else if (runtimeBotConfig.autoReplyEnabled && runtimeBotConfig.unknownCommandMessage) {
              replyBody = runtimeBotConfig.unknownCommandMessage;
            }
          } else if (!runtimeBotConfig.maintenanceMode && runtimeBotConfig.autoReplyEnabled && runtimeBotConfig.welcomeMessage) {
            replyBody = runtimeBotConfig.welcomeMessage;
          }

          if (replyBody && accessToken && phoneNumberId && senderPhone) {
            try {
              await sendMetaWhatsAppMessage(phoneNumberId, accessToken, senderPhone, replyBody);
              replyStatus = 'replied';
            } catch (err) {
              console.error('Gagal mengirim balasan otomatis WhatsApp:', err);
              replyStatus = 'failed';
            }
          }

          const record: BufferedWebhookMessage = {
            id: crypto.randomUUID(),
            externalMessageId,
            senderPhone,
            senderName,
            body: bodyText,
            chatType,
            commandUsed,
            replyStatus,
            replyBody,
            receivedAt: new Date().toISOString(),
          };

          webhookBuffer.unshift(record);
          if (webhookBuffer.length > MAX_WEBHOOK_BUFFER) {
            webhookBuffer.length = MAX_WEBHOOK_BUFFER;
          }

          await mirrorMessageToSupabase({
            external_message_id: externalMessageId,
            direction: 'incoming',
            chat_type: chatType,
            sender_phone: senderPhone,
            sender_name: senderName,
            body: bodyText,
            command_used: commandUsed,
            reply_status: replyStatus,
          });
        }
      }
    }

    res.status(200).send('EVENT_RECEIVED');
  });

  // Protected: WhatsApp Gateway & Backend Status
  app.get('/api/whatsapp/status', requireAdminAuth, (req: AuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildWhatsAppStatusPayload(req));
  });

  // Protected: Save Meta WhatsApp Cloud API Credentials Securely on Backend
  app.post('/api/whatsapp/config', requireAdminAuth, (req: AuthRequest, res: Response) => {
    const body = req.body as {
      accessToken?: unknown;
      phoneNumberId?: unknown;
      wabaId?: unknown;
      verifyToken?: unknown;
      appSecret?: unknown;
    } | undefined;

    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Payload konfigurasi tidak valid.' });
      return;
    }

    const phoneNumberId = typeof body.phoneNumberId === 'string' ? body.phoneNumberId.trim() : '';
    const wabaId = typeof body.wabaId === 'string' ? body.wabaId.trim() : '';
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    const verifyToken = typeof body.verifyToken === 'string' ? body.verifyToken.trim() : '';
    const appSecret = typeof body.appSecret === 'string' ? body.appSecret.trim() : '';

    if (phoneNumberId && !/^[0-9]{5,32}$/.test(phoneNumberId)) {
      res.status(400).json({ error: 'Phone Number ID harus berupa angka 5-32 digit dari dashboard Meta.' });
      return;
    }

    if (wabaId && !/^[0-9]{5,32}$/.test(wabaId)) {
      res.status(400).json({ error: 'WhatsApp Business Account ID (WABA ID) harus berupa angka 5-32 digit.' });
      return;
    }

    if (accessToken && accessToken.length < 16) {
      res.status(400).json({ error: 'WhatsApp Access Token terlalu pendek. Pastikan menyalin token lengkap dari Meta.' });
      return;
    }

    if (verifyToken && verifyToken.length < 4) {
      res.status(400).json({ error: 'Verify Token minimal 4 karakter.' });
      return;
    }

    whatsappStore.saveCredentials({
      accessToken,
      phoneNumberId,
      wabaId,
      verifyToken,
      appSecret,
    });

    const payload = buildWhatsAppStatusPayload(req);
    res.json({
      ok: true,
      ...payload,
    });
  });

  // Protected: Disconnect Active WhatsApp Gateway Session State
  app.post('/api/whatsapp/disconnect', requireAdminAuth, (req: AuthRequest, res: Response) => {
    whatsappStore.disconnect();
    res.json({
      ok: true,
      ...buildWhatsAppStatusPayload(req),
    });
  });

  // Protected: Clear Saved Credentials on Backend Store
  app.post('/api/whatsapp/reset-config', requireAdminAuth, (req: AuthRequest, res: Response) => {
    whatsappStore.clearStoredConfig();
    res.json({
      ok: true,
      ...buildWhatsAppStatusPayload(req),
    });
  });

  // Protected: Test Real Meta WhatsApp Cloud API Connection
  app.post('/api/whatsapp/test-connection', requireAdminAuth, async (req: AuthRequest, res: Response) => {
    const waConfig = whatsappStore.getEffectiveConfig();
    const requestedPhoneNumberId =
      typeof req.body?.phoneNumberId === 'string' ? req.body.phoneNumberId.trim() : '';

    const accessToken = waConfig.accessToken;
    const phoneNumberId = requestedPhoneNumberId || waConfig.phoneNumberId;

    if (!accessToken) {
      const msg = 'WhatsApp Access Token belum diisi. Simpan konfigurasi Access Token terlebih dahulu.';
      whatsappStore.recordConnectionFailure(msg);
      res.status(400).json({
        ...buildWhatsAppStatusPayload(req),
        error: msg,
      });
      return;
    }

    if (!phoneNumberId || !/^[0-9]{5,32}$/.test(phoneNumberId)) {
      const msg = 'Phone Number ID WhatsApp Cloud API tidak valid atau belum diisi.';
      whatsappStore.recordConnectionFailure(msg);
      res.status(400).json({
        ...buildWhatsAppStatusPayload(req),
        error: msg,
      });
      return;
    }

    try {
      const endpoint = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(phoneNumberId)}?fields=verified_name,display_phone_number,quality_rating`;
      const metaRes = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const data = (await metaRes.json()) as {
        id?: string;
        verified_name?: string;
        display_phone_number?: string;
        quality_rating?: string;
        error?: { message?: string };
      };

      if (!metaRes.ok) {
        const errMsg = data.error?.message || `Gagal terhubung ke Meta Graph API (HTTP ${metaRes.status}).`;
        whatsappStore.recordConnectionFailure(errMsg);
        res.status(502).json({
          ...buildWhatsAppStatusPayload(req),
          error: errMsg,
        });
        return;
      }

      const verifiedPhoneId = data.id || phoneNumberId;
      whatsappStore.recordConnectionSuccess({
        phoneNumberId: verifiedPhoneId,
        displayPhoneNumber: data.display_phone_number || null,
        verifiedName: data.verified_name || null,
        qualityRating: data.quality_rating || null,
      });

      const statusPayload = buildWhatsAppStatusPayload(req);
      res.json({
        ok: true,
        ...statusPayload,
        phoneNumberId: verifiedPhoneId,
        verifiedName: data.verified_name || null,
        displayPhoneNumber: data.display_phone_number || null,
        qualityRating: data.quality_rating || null,
        warning:
          statusPayload.connectionState === 'incomplete'
            ? 'Koneksi ke Meta Graph API berhasil, namun Verify Token Webhook belum diisi. Isi Verify Token agar status lengkap.'
            : null,
      });
    } catch (error) {
      console.error('Error saat menguji koneksi Meta Graph API:', error);
      const errMsg = 'Tidak dapat menjangkau server Meta Graph API.';
      whatsappStore.recordConnectionFailure(errMsg);
      res.status(502).json({
        ...buildWhatsAppStatusPayload(req),
        error: errMsg,
      });
    }
  });

  // Protected: Send or Reply to WhatsApp Message via Official Meta Cloud API
  const handleWhatsAppReplyOrSend = async (req: AuthRequest, res: Response) => {
    const waConfig = whatsappStore.getEffectiveConfig();
    const accessToken = waConfig.accessToken;

    const to = typeof req.body?.to === 'string' ? req.body.to.replace(/[^0-9]/g, '') : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const replyToMessageId =
      typeof req.body?.replyToMessageId === 'string' ? req.body.replyToMessageId.trim().slice(0, 128) : '';
    const requestedPhoneNumberId =
      typeof req.body?.phoneNumberId === 'string' ? req.body.phoneNumberId.trim() : '';
    const phoneNumberId = requestedPhoneNumberId || waConfig.phoneNumberId;

    if (!accessToken || !phoneNumberId) {
      res.status(400).json({
        configured: false,
        error: 'Konfigurasi WhatsApp Access Token dan Phone Number ID belum disimpan di backend.',
      });
      return;
    }

    if (!/^[0-9]{8,16}$/.test(to)) {
      res.status(400).json({ error: 'Nomor tujuan harus berupa angka internasional valid (contoh: 6281234567890).' });
      return;
    }

    if (!message || message.length > 2000) {
      res.status(400).json({ error: 'Isi pesan wajib diisi (maksimal 2000 karakter).' });
      return;
    }

    try {
      const result = await sendMetaWhatsAppMessage(
        phoneNumberId,
        accessToken,
        to,
        message,
        replyToMessageId || undefined,
      );
      const messages = result.messages as Array<{ id?: string }> | undefined;
      const externalMessageId = messages?.[0]?.id || crypto.randomUUID();

      res.json({
        ok: true,
        externalMessageId,
      });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Gagal mengirim pesan melalui Meta Cloud API.',
      });
    }
  };

  app.post('/api/whatsapp/send', requireAdminAuth, handleWhatsAppReplyOrSend);
  app.post('/api/whatsapp/reply', requireAdminAuth, handleWhatsAppReplyOrSend);

  // Protected: Read & Drain Incoming Webhook Buffer
  app.get('/api/whatsapp/webhook-events', requireAdminAuth, (req: AuthRequest, res: Response) => {
    const clear = req.query.clear === 'true';
    const events = [...webhookBuffer];
    if (clear) {
      webhookBuffer.length = 0;
    }
    res.json({ events });
  });

  // Protected: Sync Bot Config & Features into Runtime Engine
  app.post('/api/bot/sync-runtime', requireAdminAuth, (req: AuthRequest, res: Response) => {
    const body = req.body as Partial<RuntimeBotConfig> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Payload konfigurasi tidak valid.' });
      return;
    }

    runtimeBotConfig = {
      botName: typeof body.botName === 'string' && body.botName.trim() ? body.botName.trim().slice(0, 80) : 'MANSYR BOT',
      prefix: typeof body.prefix === 'string' && body.prefix.trim() ? body.prefix.trim().slice(0, 5) : '.',
      ownerPhone: typeof body.ownerPhone === 'string' ? body.ownerPhone.replace(/[^0-9]/g, '').slice(0, 24) : '',
      autoReplyEnabled: Boolean(body.autoReplyEnabled),
      welcomeMessage: typeof body.welcomeMessage === 'string' ? body.welcomeMessage.slice(0, 1000) : '',
      unknownCommandMessage: typeof body.unknownCommandMessage === 'string' ? body.unknownCommandMessage.slice(0, 1000) : '',
      maintenanceMode: Boolean(body.maintenanceMode),
      features: Array.isArray(body.features)
        ? body.features
            .filter((f): f is RuntimeBotFeature => Boolean(f && typeof f.command === 'string'))
            .slice(0, 100)
            .map((f) => ({
              command: f.command.slice(0, 40),
              enabled: Boolean(f.enabled),
              accessScope: ['all', 'private', 'group', 'owner'].includes(f.accessScope) ? f.accessScope : 'all',
              responseTemplate: typeof f.responseTemplate === 'string' ? f.responseTemplate.slice(0, 1500) : '',
            }))
        : [],
    };

    res.json({ ok: true, syncedFeatures: runtimeBotConfig.features.length });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MANSYR BOT server aktif pada http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server MANSYR BOT:', err);
  process.exit(1);
});
