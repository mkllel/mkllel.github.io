const STORAGE_IMAGE = /https?:\/\/[^/\s"]+\/v0\/b\/[^/\s"]+\/o\/([^\s?"<>]+)\?alt=media(?:&token=[\w-]+)?/g;

export interface StorageImage {
  url: string;
  path: string;
}

export const findStorageImages = (text: string): StorageImage[] =>
  [...text.matchAll(STORAGE_IMAGE)].map(([url, path]) => ({ url, path: decodeURIComponent(path) }));

export const isPrivateImagePath = (path: string) => path.startsWith('private/');

// 토큰이 없는 주소라 관리자 로그인 없이는 열리지 않는다. 비공개 이미지에는 getDownloadURL 결과를 저장하지 않는다.
export const getPrivateImageUrl = (bucket: string, path: string) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media`;
