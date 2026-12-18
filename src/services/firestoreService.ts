import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  OperationType,
  db,
  handleFirestoreError,
  missingFirebaseConfigKeys,
} from '../lib/firebase';
import type {
  AdminProfile,
  BotConfig,
  BotFeature,
  ConnectionStatus,
  FeatureAccessScope,
  MessageLog,
  WhatsAppConnection,
} from '../types/bot';

function requireDb(): Firestore {
  if (!db) {
    throw new Error(
      `Konfigurasi Firebase belum lengkap. Variabel yang belum diisi: ${missingFirebaseConfigKeys.join(', ')}.`,
    );
  }
  return db;
}

export const DEFAULT_BOT_CONFIG: Omit<BotConfig, 'ownerUid' | 'createdAt' | 'updatedAt'> = {
  botName: 'MANSYR BOT',
  prefix: '.',
  ownerName: 'Admin MANSYR',
  ownerPhone: '6281234567890',
  autoReplyEnabled: true,
  welcomeMessage: 'Halo! Terima kasih telah menghubungi MANSYR BOT. Ketik .menu untuk melihat daftar layanan.',
  offHoursMessage: 'Saat ini admin sedang di luar jam operasional. Pesan Anda tetap kami catat.',
  unknownCommandMessage: 'Perintah tidak dikenali. Ketik .menu untuk melihat daftar perintah yang tersedia.',
  replyDelayMs: 500,
  maintenanceMode: false,
};

export const STARTER_FEATURES: Array<Omit<BotFeature, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>> = [
  {
    command: 'menu',
    name: 'Menu Utama Bot',
    description: 'Menampilkan daftar perintah dan informasi layanan yang tersedia.',
    category: 'Umum',
    enabled: true,
    accessScope: 'all',
    responseTemplate: 'Halo {sender}, selamat datang di {botName}. Perintah tersedia: .menu, .info, .status, .owner',
    usageCount: 0,
  },
  {
    command: 'ping',
    name: 'Cek Respons Gateway',
    description: 'Menguji kecepatan respons layanan WhatsApp Gateway.',
    category: 'Sistem',
    enabled: true,
    accessScope: 'all',
    responseTemplate: '{botName} aktif dan merespons normal.',
    usageCount: 0,
  },
  {
    command: 'info',
    name: 'Informasi Layanan',
    description: 'Memberikan keterangan singkat tentang fungsi dan jam operasional bot.',
    category: 'Umum',
    enabled: true,
    accessScope: 'private',
    responseTemplate: 'Ini adalah layanan resmi {botName} berbasis Meta WhatsApp Cloud API.',
    usageCount: 0,
  },
  {
    command: 'groupinfo',
    name: 'Info Grup WhatsApp',
    description: 'Menampilkan status aktivasi bot di dalam percakapan grup.',
    category: 'Grup',
    enabled: true,
    accessScope: 'group',
    responseTemplate: '{botName} siap melayani perintah di grup ini.',
    usageCount: 0,
  },
  {
    command: 'owner',
    name: 'Kontak Pengelola',
    description: 'Mengirimkan informasi kontak owner atau administrator utama bot.',
    category: 'Admin',
    enabled: true,
    accessScope: 'all',
    responseTemplate: 'Silakan hubungi administrator melalui panel resmi {botName}.',
    usageCount: 0,
  },
];

const sanitizeId = (val: string) => val.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);

export async function getBotConfig(): Promise<BotConfig | null> {
  const path = 'botConfigs/primary';
  try {
    const snap = await getDoc(doc(requireDb(), 'botConfigs', 'primary'));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as BotConfig) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveBotConfig(
  uid: string,
  input: Omit<BotConfig, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = 'botConfigs/primary';
  const docRef = doc(requireDb(), 'botConfigs', 'primary');
  try {
    const existing = await getDoc(docRef);
    const payload = {
      botName: input.botName.trim().slice(0, 80) || 'MANSYR BOT',
      prefix: input.prefix.trim().slice(0, 5) || '.',
      ownerName: input.ownerName.trim().slice(0, 80) || 'Admin',
      ownerPhone: input.ownerPhone.replace(/[^0-9+]/g, '').slice(0, 24) || '6280000000',
      autoReplyEnabled: Boolean(input.autoReplyEnabled),
      welcomeMessage: input.welcomeMessage.slice(0, 1000),
      offHoursMessage: input.offHoursMessage.slice(0, 1000),
      unknownCommandMessage: input.unknownCommandMessage.slice(0, 1000),
      replyDelayMs: Math.min(30000, Math.max(0, Number(input.replyDelayMs) || 0)),
      maintenanceMode: Boolean(input.maintenanceMode),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(docRef, {
        ...payload,
        ownerUid: sanitizeId(uid),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listWhatsAppConnections(): Promise<WhatsAppConnection[]> {
  const path = 'whatsappConnections';
  try {
    const q = query(collection(requireDb(), path), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WhatsAppConnection, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createWhatsAppConnection(
  uid: string,
  input: {
    label: string;
    phoneNumber: string;
    phoneNumberId: string;
    wabaId: string;
    status: ConnectionStatus;
    statusNote: string;
  },
): Promise<string> {
  const path = 'whatsappConnections';
  try {
    const ref = await addDoc(collection(requireDb(), path), {
      ownerUid: sanitizeId(uid),
      label: input.label.trim().slice(0, 80),
      phoneNumber: input.phoneNumber.trim().slice(0, 24),
      phoneNumberId: input.phoneNumberId.trim().slice(0, 64),
      wabaId: input.wabaId.trim().slice(0, 64),
      status: input.status,
      statusNote: input.statusNote.trim().slice(0, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWhatsAppConnectionStatus(
  connectionId: string,
  status: ConnectionStatus,
  statusNote: string,
): Promise<void> {
  const path = `whatsappConnections/${connectionId}`;
  try {
    await updateDoc(doc(requireDb(), 'whatsappConnections', connectionId), {
      status,
      statusNote: statusNote.slice(0, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWhatsAppConnection(connectionId: string): Promise<void> {
  const path = `whatsappConnections/${connectionId}`;
  try {
    await deleteDoc(doc(requireDb(), 'whatsappConnections', connectionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listBotFeatures(): Promise<BotFeature[]> {
  const path = 'botFeatures';
  try {
    const q = query(collection(requireDb(), path), orderBy('command', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BotFeature, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function seedStarterFeatures(uid: string): Promise<void> {
  const path = 'botFeatures';
  try {
    const firestore = requireDb();
    const batch = writeBatch(firestore);
    for (const feat of STARTER_FEATURES) {
      const ref = doc(firestore, path, feat.command);
      batch.set(ref, {
        ...feat,
        ownerUid: sanitizeId(uid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveBotFeature(
  uid: string,
  input: {
    id?: string;
    command: string;
    name: string;
    description: string;
    category: string;
    enabled: boolean;
    accessScope: FeatureAccessScope;
    responseTemplate: string;
    usageCount?: number;
  },
): Promise<void> {
  const cleanCmd = input.command.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  if (!cleanCmd) {
    throw new Error('Nama perintah hanya boleh berisi huruf, angka, garis bawah, atau tanda hubung.');
  }

  const docId = input.id ? sanitizeId(input.id) : cleanCmd;
  const path = `botFeatures/${docId}`;
  const ref = doc(requireDb(), 'botFeatures', docId);

  try {
    const existing = await getDoc(ref);
    const payload = {
      command: cleanCmd,
      name: input.name.trim().slice(0, 80),
      description: input.description.trim().slice(0, 300),
      category: input.category.trim().slice(0, 40) || 'Umum',
      enabled: Boolean(input.enabled),
      accessScope: input.accessScope,
      responseTemplate: input.responseTemplate.slice(0, 1500),
      usageCount: Math.max(0, Number(input.usageCount ?? 0)),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        ownerUid: sanitizeId(uid),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleBotFeature(
  featureId: string,
  enabled: boolean,
  accessScope?: FeatureAccessScope,
): Promise<void> {
  const path = `botFeatures/${featureId}`;
  try {
    const patch: Record<string, unknown> = {
      enabled,
      updatedAt: serverTimestamp(),
    };
    if (accessScope) {
      patch.accessScope = accessScope;
    }
    await updateDoc(doc(requireDb(), 'botFeatures', featureId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBotFeature(featureId: string): Promise<void> {
  const path = `botFeatures/${featureId}`;
  try {
    await deleteDoc(doc(requireDb(), 'botFeatures', featureId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listMessages(maxItems = 100): Promise<MessageLog[]> {
  const path = 'messages';
  try {
    const q = query(collection(requireDb(), path), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MessageLog, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createMessageLog(
  uid: string,
  input: Omit<MessageLog, 'id' | 'ownerUid' | 'createdAt'>,
): Promise<string> {
  const path = 'messages';
  try {
    const ref = await addDoc(collection(requireDb(), path), {
      ownerUid: sanitizeId(uid),
      connectionId: sanitizeId(input.connectionId || 'primary'),
      direction: input.direction,
      chatType: input.chatType,
      senderPhone: input.senderPhone.trim().slice(0, 32) || 'unknown',
      senderName: input.senderName.trim().slice(0, 80) || 'Pengguna',
      body: input.body.trim().slice(0, 2000) || '-',
      commandUsed: input.commandUsed.trim().slice(0, 64),
      replyStatus: input.replyStatus,
      externalMessageId: input.externalMessageId.trim().slice(0, 128),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getOrInitAdminProfile(uid: string, email: string, displayName: string): Promise<AdminProfile> {
  const cleanUid = sanitizeId(uid);
  const path = `adminProfiles/${cleanUid}`;
  const ref = doc(requireDb(), 'adminProfiles', cleanUid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as AdminProfile;
    }
    const profile = {
      ownerUid: cleanUid,
      displayName: (displayName || email.split('@')[0] || 'Administrator').slice(0, 100),
      email: email.slice(0, 200),
      roleLabel: 'Administrator Utama',
      timezone: 'Asia/Jakarta (WIB)',
      notificationsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile as unknown as AdminProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateAdminProfile(
  uid: string,
  patch: Pick<AdminProfile, 'displayName' | 'roleLabel' | 'timezone' | 'notificationsEnabled'>,
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const path = `adminProfiles/${cleanUid}`;
  try {
    await updateDoc(doc(requireDb(), 'adminProfiles', cleanUid), {
      displayName: patch.displayName.trim().slice(0, 100) || 'Administrator',
      roleLabel: patch.roleLabel.trim().slice(0, 60) || 'Administrator Utama',
      timezone: patch.timezone.trim().slice(0, 60) || 'Asia/Jakarta (WIB)',
      notificationsEnabled: Boolean(patch.notificationsEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
