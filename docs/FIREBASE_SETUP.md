# Firebase Setup Guide

## 1. Enable Required Services (Firebase Spark Free Plan)

In the [Firebase Console](https://console.firebase.google.com/) for project `prompt-wars-5043b`:

1. **Authentication**
   - Go to **Build → Authentication → Sign-in method**.
   - Enable **Email/Password**.
2. **Cloud Firestore**
   - Go to **Build → Firestore Database → Create database**.
   - Choose a region near your participants (e.g., `asia-south1` or `us-central1`).
   - Start in production mode, then deploy the repository's `firestore.rules` and `firestore.indexes.json`.

---

## 2. Deploy Security Rules & Composite Indexes

Using the Firebase CLI:

```bash
npm install -g firebase-tools
firebase login
firebase use prompt-wars-5043b
firebase deploy --only firestore:rules,firestore:indexes
```

Or copy the contents of `firestore.rules` directly into **Firestore Database → Rules** in the Firebase Console.

---

## 3. Provision Admin Accounts Securely

Admin roles are **never** self-assigned from the frontend. Provision admins using the Firebase Admin SDK script (`scripts/provision-admin.ts`):

1. In Firebase Console: **Project Settings → Service Accounts → Generate new private key**.
2. Save the downloaded file as `serviceAccountKey.json` in the project root (already ignored by `.gitignore`).
3. Run:

```bash
npx tsx scripts/provision-admin.ts --email organizer@college.edu --password "YourStrongPassword!" --name "Lead Judge"
```

This sets Firebase Auth custom claims (`{ role: "admin", admin: true }`) **and** writes `/users/{uid}` with `role: "admin"`, logging the action in `auditLogs`.

---

## 4. Initialize Default Rounds

Sign in as Admin and visit `/admin`. Click **Initialize Default Rounds** to create:

1. **Prompt Sprint** (Order 1)
2. **Reverse Prompt** (Order 2)
3. **Prompt Overload** (Order 3)

Each round receives an editable 5-criterion, 100-mark rubric (`Prompt Clarity`, `Creativity`, `Prompt Engineering Skills`, `Output Quality`, `Task Completion`).
