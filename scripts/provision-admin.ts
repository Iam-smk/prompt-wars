/**
 * Secure Admin Provisioning Script for PROMPT WARS
 *
 * Uses Firebase Admin SDK (serviceAccountKey.json) to:
 * 1. Create or look up an Auth user by email
 * 2. Set custom claims { role: 'admin', admin: true }
 * 3. Create/update /users/{uid} with role: 'admin'
 *
 * Usage:
 *   set FIREBASE_SERVICE_ACCOUNT_PATH=./serviceAccountKey.json
 *   npx tsx scripts/provision-admin.ts --email admin@college.edu --password "StrongPassword123!" --name "Chief Organizer"
 */

import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--') && i + 1 < argv.length) {
      args[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = args.email;
  const password = args.password;
  const displayName = args.name || 'PROMPT WARS Admin';

  if (!email) {
    console.error('Error: --email is required.');
    process.exit(1);
  }

  const keyPath = path.resolve(
    process.cwd(),
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './serviceAccountKey.json'
  );

  if (!fs.existsSync(keyPath)) {
    console.error(
      `Service account key not found at ${keyPath}.\n` +
        'Download it from Firebase Console > Project Settings > Service Accounts and NEVER commit it to Git.'
    );
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  const app = initializeApp({ credential: cert(serviceAccount) });
  const auth = getAuth(app);
  const db = getFirestore(app);

  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(email);
    console.log(`Found existing user: ${userRecord.uid} (${email})`);
  } catch {
    if (!password || password.length < 8) {
      console.error('User does not exist yet. Provide --password (min 8 chars) to create it.');
      process.exit(1);
    }
    userRecord = await auth.createUser({
      email,
      password,
      displayName,
      emailVerified: true,
    });
    console.log(`Created new admin user: ${userRecord.uid} (${email})`);
  }

  await auth.setCustomUserClaims(userRecord.uid, {
    role: 'admin',
    admin: true,
  });

  await db.collection('users').doc(userRecord.uid).set(
    {
      uid: userRecord.uid,
      email,
      displayName,
      role: 'admin',
      disabled: false,
      updatedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await db.collection('auditLogs').add({
    action: 'ADMIN_PROVISIONED',
    actorUid: 'cli-admin-sdk',
    actorEmail: 'system-cli',
    targetType: 'user',
    targetId: userRecord.uid,
    details: `Provisioned admin privileges for ${email}`,
    timestamp: FieldValue.serverTimestamp(),
  });

  console.log(`Successfully granted admin role & custom claims to ${email} (${userRecord.uid}).`);
}

main().catch((err) => {
  console.error('Failed to provision admin:', err);
  process.exit(1);
});
