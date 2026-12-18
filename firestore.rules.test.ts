/**
 * Phase 0 Payload-First Security Test Cases for MANSYR BOT Firestore Rules.
 * Verifies Identity, Integrity, and State invariants across all collections.
 */

export const dirtyDozenPayloads = [
  { name: 'Unauthenticated read botConfigs', path: 'botConfigs/primary', op: 'get', auth: null, expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email spoofing admin', path: 'botConfigs/primary', op: 'get', auth: { uid: 'spoof', email: 'arielmansur813@gmail.com', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field on botConfigs create', path: 'botConfigs/primary', op: 'create', payload: { isSuperAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Owner hijack on botFeatures update', path: 'botFeatures/menu', op: 'update', payload: { ownerUid: 'attacker_uid' }, expected: 'PERMISSION_DENIED' },
  { name: 'Path ID poisoning > 128 chars', path: `whatsappConnections/${'a'.repeat(130)}`, op: 'create', payload: {}, expected: 'PERMISSION_DENIED' },
  { name: 'Client forged createdAt timestamp', path: 'messages/msg_1', op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read on adminProfiles', path: 'adminProfiles/victim_uid', op: 'get', auth: { uid: 'other_uid', email: 'other@example.com', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Self-privilege escalation on admins', path: 'admins/attacker_uid', op: 'create', auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Invalid command regex on botFeatures', path: 'botFeatures/bad_cmd', op: 'create', payload: { command: 'bad command!' }, expected: 'PERMISSION_DENIED' },
  { name: 'Invalid status enum on whatsappConnections', path: 'whatsappConnections/conn_1', op: 'create', payload: { status: 'hacked' }, expected: 'PERMISSION_DENIED' },
  { name: 'Negative replyDelayMs on botConfigs', path: 'botConfigs/primary', op: 'update', payload: { replyDelayMs: -100 }, expected: 'PERMISSION_DENIED' },
  { name: 'Oversized message body > 2000 chars', path: 'messages/msg_2', op: 'create', payload: { body: 'x'.repeat(2005) }, expected: 'PERMISSION_DENIED' },
];
