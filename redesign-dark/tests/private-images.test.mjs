import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import * as firestore from 'firebase/firestore';
import * as storageSdk from 'firebase/storage';
import { loadTypeScript } from './load-typescript.mjs';

// Runs the real save helpers against loopback emulators with a demo project only.
const projectId = 'demo-portfolio-rules';
const [storageAddress, firestoreAddress] = [process.env.FIREBASE_STORAGE_EMULATOR_HOST, process.env.FIRESTORE_EMULATOR_HOST];
for (const address of [storageAddress, firestoreAddress]) {
  assert.match(address ?? '', /^(127\.0\.0\.1|localhost):\d+$/, 'Run with Firebase emulators:exec and --project demo-portfolio-rules');
}
const mockUserToken = { sub: 'KtZLKuzl56QzPLiFVRVfovWVapz2' };
const app = initializeApp({ projectId, apiKey: 'emulator-only', storageBucket: `${projectId}.appspot.com` }, 'private-images');
const db = firestore.getFirestore(app);
const storage = storageSdk.getStorage(app);
firestore.connectFirestoreEmulator(db, ...firestoreAddress.split(':').map((part, index) => index ? Number(part) : part), { mockUserToken });
storageSdk.connectStorageEmulator(storage, ...storageAddress.split(':').map((part, index) => index ? Number(part) : part), { mockUserToken });
let corrupt = false;
const operations = loadTypeScript(new URL('../src/utils/firebaseAdmin.ts', import.meta.url), {
  './firebase': { app, db },
  'firebase/firestore': firestore,
  // The Node SDK has no getBlob; bytes exercise the same copy path.
  'firebase/storage': { ...storageSdk, getBlob: async target => {
    const bytes = new Uint8Array(await storageSdk.getBytes(target));
    return corrupt ? bytes.slice(1) : bytes;
  } },
});
const { findStorageImages } = loadTypeScript(new URL('../src/utils/storageImages.ts', import.meta.url));
const read = async id => (await firestore.getDoc(firestore.doc(db, 'portfolioProjects', id))).data();
const paths = data => findStorageImages(JSON.stringify(data)).map(image => image.path);
const exists = path => storageSdk.getMetadata(storageSdk.ref(storage, path)).then(() => true, () => false);
const png = name => new File([new Uint8Array([1, 2, 3, 4])], name, { type: 'image/png' });
const bytes = new Uint8Array([9, 8, 7]);
const putPublic = async path => {
  const target = storageSdk.ref(storage, path);
  await storageSdk.uploadBytes(target, bytes, { contentType: 'image/png' });
  return storageSdk.getDownloadURL(target);
};
after(async () => { await firestore.terminate(db); await deleteApp(app); });

test('switching visibility moves every image reference and keeps content identical', async () => {
  const cover = await putPublic('images/portfolio/p/1_cover (1).png');
  const body = await putPublic('images/blog/temp-1/content_2_본문.png');
  const external = 'https://example.com/keep.png';
  const { id, leftoverPublicPaths } = await operations.createPortfolioProject({ title: 'T', isPrivate: false,
    description: `Text\n\n![a](${body})\n\n![b](${external})`, imageUrl: cover, galleryImages: [{ url: cover, alt: 'g' }] });
  assert.equal(leftoverPublicPaths.length, 0);
  assert.equal((await read(id)).imageUrl, cover);

  const hidden = await operations.updatePortfolioProject(id, { isPrivate: true });
  let saved = await read(id);
  assert.ok(paths(saved).length === 3 && paths(saved).every(path => path.startsWith(`private/portfolio/${id}/`)));
  assert.ok(!JSON.stringify(saved).includes('token='));
  assert.ok(saved.description.includes(external));
  assert.deepEqual(hidden.leftoverPublicPaths.sort(), ['images/blog/temp-1/content_2_본문.png', 'images/portfolio/p/1_cover (1).png']);
  assert.ok(await exists('images/portfolio/p/1_cover (1).png'), 'originals are never deleted by saving');
  assert.deepEqual(new Uint8Array(await storageSdk.getBytes(storageSdk.ref(storage, paths(saved)[0]))), bytes);

  const { id: other } = await operations.createPortfolioProject({ title: 'Other', description: 'x', imageUrl: cover, isPrivate: false });
  assert.deepEqual(await operations.findUnusedPublicImages(hidden.leftoverPublicPaths), ['images/blog/temp-1/content_2_본문.png']);
  await operations.deletePublicImages(['images/blog/temp-1/content_2_본문.png']);
  assert.ok(!await exists('images/blog/temp-1/content_2_본문.png'));
  assert.equal((await read(other)).imageUrl, cover);

  const shown = await operations.updatePortfolioProject(id, { isPrivate: false });
  saved = await read(id);
  assert.ok(paths(saved).every(path => path.startsWith(`images/portfolio/${id}/`)));
  assert.equal(shown.leftoverPublicPaths.length, 0);
  assert.equal((await fetch(saved.imageUrl)).status, 200);
});

test('private uploads never enter the public folder or store a token', async () => {
  const [attached] = await operations.uploadBlogContentImages([png('body.png')], 'temp-9', true);
  const { id } = await operations.createPortfolioProject({ title: 'P', isPrivate: true, description: `![x](${attached})` }, png('cover.png'));
  await operations.updatePortfolioProject(id, { title: 'Renamed' }, png('next.png'));
  const saved = await read(id);
  assert.equal(paths(saved).length, 2);
  assert.ok(paths(saved).every(path => path.startsWith('private/')));
  assert.ok(!JSON.stringify(saved).includes('token='));
});

test('a copy that differs from its source stops the save and is removed', async () => {
  const cover = await putPublic('images/portfolio/q/3_cover.png');
  const { id } = await operations.createPortfolioProject({ title: 'Q', description: 'x', imageUrl: cover, isPrivate: false });
  corrupt = true;
  await assert.rejects(operations.updatePortfolioProject(id, { isPrivate: true }), /원본과 다릅니다/);
  corrupt = false;
  const saved = await read(id);
  assert.equal(saved.isPrivate, false);
  assert.equal(saved.imageUrl, cover);
  assert.ok(!await exists(`private/portfolio/${id}/3_cover.png`));
});
