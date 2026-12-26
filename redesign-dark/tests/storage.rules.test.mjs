import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getFirestore, setDoc, terminate } from 'firebase/firestore';
import {
  connectStorageEmulator, deleteObject, getBytes, getDownloadURL, getStorage, listAll, ref, uploadBytes,
} from 'firebase/storage';

// Require loopback emulators and a demo project; never send test writes to production.
const projectId = 'demo-portfolio-rules';
const [storageAddress, firestoreAddress] = [process.env.FIREBASE_STORAGE_EMULATOR_HOST, process.env.FIRESTORE_EMULATOR_HOST];
for (const address of [storageAddress, firestoreAddress]) {
  assert.match(address ?? '', /^(127\.0\.0\.1|localhost):\d+$/, 'Run with Firebase emulators:exec and --project demo-portfolio-rules');
}
const apps = [];
const bootstrapUid = 'KtZLKuzl56QzPLiFVRVfovWVapz2';

function client(name, uid, claims = {}) {
  const app = initializeApp({ projectId, apiKey: 'emulator-only', storageBucket: `${projectId}.appspot.com` }, name);
  const token = uid ? { mockUserToken: { sub: uid, ...claims } } : {};
  const storage = getStorage(app);
  storage.maxOperationRetryTime = storage.maxUploadRetryTime = 3000;
  const [host, port] = storageAddress.split(':');
  connectStorageEmulator(storage, host, Number(port), token);
  apps.push(app);
  return storage;
}

const admin = client('storage-admin', bootstrapUid);
const delegate = client('storage-delegate', 'registered-admin');
const member = client('storage-member', 'ordinary-user');
const visitor = client('storage-visitor');
const claimOnly = client('storage-claim', 'unregistered-admin', { admin: true });
const image = new Uint8Array([137, 80, 78, 71]);
const metadata = { contentType: 'image/png' };
const path = 'images/portfolio/project-id/image.png';
const denied = promise => assert.rejects(promise, { code: 'storage/unauthorized' });

before(async () => {
  const db = getFirestore(apps[0]);
  const [host, port] = firestoreAddress.split(':');
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: bootstrapUid } });
  await setDoc(doc(db, 'admins', 'registered-admin'), { role: 'admin' });
  await terminate(db);
  await uploadBytes(ref(admin, path), image, metadata);
});
after(() => Promise.all(apps.map(deleteApp)));

test('visitors can open an image but cannot list any image folder', async () => {
  assert.equal((await getBytes(ref(visitor, path))).byteLength, image.byteLength);
  assert.match(await getDownloadURL(ref(visitor, path)), /image\.png/);
  for (const folder of ['', 'images', 'images/portfolio', 'images/portfolio/project-id', 'images/blog']) {
    await denied(listAll(ref(visitor, folder)));
    await denied(listAll(ref(member, folder)));
  }
});

test('administrators keep upload, download URL, replace and delete', async () => {
  for (const [storage, name] of [[admin, 'a.png'], [delegate, 'b.png']]) {
    for (const folder of ['blog', 'portfolio']) {
      const target = ref(storage, `images/${folder}/id/${name}`);
      await uploadBytes(target, image, metadata);
      await uploadBytes(target, image, metadata);
      assert.ok(await getDownloadURL(target));
      await deleteObject(target);
    }
  }
});

test('visitors and ordinary accounts cannot write or delete images', async () => {
  for (const storage of [visitor, member, claimOnly]) {
    await denied(uploadBytes(ref(storage, 'images/portfolio/id/x.png'), image, metadata));
    await denied(uploadBytes(ref(storage, path), image, metadata));
    await denied(deleteObject(ref(storage, path)));
  }
});

test('private images are readable and writable by administrators only', async () => {
  const target = 'private/portfolio/project-id/secret.png';
  await uploadBytes(ref(admin, target), image, metadata);
  for (const storage of [admin, delegate]) {
    assert.equal((await getBytes(ref(storage, target))).byteLength, image.byteLength);
    await listAll(ref(storage, 'private/portfolio'));
  }
  for (const storage of [visitor, member, claimOnly]) {
    await denied(getBytes(ref(storage, target)));
    await denied(getDownloadURL(ref(storage, target)));
    await denied(listAll(ref(storage, 'private/portfolio/project-id')));
    await denied(uploadBytes(ref(storage, target), image, metadata));
    await denied(deleteObject(ref(storage, target)));
  }
  await deleteObject(ref(admin, target));
});

test('uploads accept images up to 10MB only', async () => {
  const target = ref(admin, 'images/portfolio/id/limit.png');
  await uploadBytes(target, new Uint8Array(6 * 1024 * 1024), metadata);
  await deleteObject(target);
  await denied(uploadBytes(target, new Uint8Array(10 * 1024 * 1024), metadata));
  await denied(uploadBytes(target, image, { contentType: 'text/html' }));
});
