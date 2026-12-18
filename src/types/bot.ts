import type { Timestamp } from 'firebase/firestore';

export type NavSection =
  | 'dashboard'
  | 'connections'
  | 'config'
  | 'features'
  | 'messages'
  | 'statistics'
  | 'settings'
  | 'auth';

export type ConnectionStatus = 'not_configured' | 'connected' | 'disconnected' | 'error';

export type FeatureAccessScope = 'all' | 'private' | 'group' | 'owner';

export type MessageDirection = 'incoming' | 'outgoing';

export type ChatType = 'private' | 'group';

export type ReplyStatus = 'received' | 'replied' | 'ignored' | 'failed';

export interface BotConfig {
  id?: string;
  ownerUid: string;
  botName: string;
  prefix: string;
  ownerName: string;
  ownerPhone: string;
  autoReplyEnabled: boolean;
  welcomeMessage: string;
  offHoursMessage: string;
  unknownCommandMessage: string;
  replyDelayMs: number;
  maintenanceMode: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WhatsAppConnection {
  id: string;
  ownerUid: string;
  label: string;
  phoneNumber: string;
  phoneNumberId: string;
  wabaId: string;
  status: ConnectionStatus;
  statusNote: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BotFeature {
  id: string;
  ownerUid: string;
  command: string;
  name: string;
  description: string;
  category: string;
  enabled: boolean;
  accessScope: FeatureAccessScope;
  responseTemplate: string;
  usageCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MessageLog {
  id: string;
  ownerUid: string;
  connectionId: string;
  direction: MessageDirection;
  chatType: ChatType;
  senderPhone: string;
  senderName: string;
  body: string;
  commandUsed: string;
  replyStatus: ReplyStatus;
  externalMessageId: string;
  createdAt?: Timestamp;
}

export interface AdminProfile {
  ownerUid: string;
  displayName: string;
  email: string;
  roleLabel: string;
  timezone: string;
  notificationsEnabled: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type GatewayConnectionState = 'connected' | 'disconnected' | 'incomplete';

export interface WhatsAppGatewayStatus {
  configured: boolean;
  connectionState: GatewayConnectionState;
  status: 'ready' | 'connected' | 'disconnected' | 'incomplete' | 'not_configured';
  apiVersion: string;
  webhookUrl: string;
  checks: {
    hasAccessToken: boolean;
    hasPhoneNumberId: boolean;
    hasWabaId: boolean;
    hasVerifyToken: boolean;
    hasAppSecret: boolean;
    hasSupabase: boolean;
    canCallMetaApi?: boolean;
  };
  phoneNumberId: string | null;
  wabaId: string | null;
  maskedAccessToken: string | null;
  maskedPhoneNumberId: string | null;
  maskedWabaId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
  warning?: string | null;
}

