import { useCallback, useEffect, useState } from 'react';
import { getBlob, ref } from 'firebase/storage';
import { storage } from '../../../utils/firebaseAdmin';
import { findStorageImages, isPrivateImagePath } from '../../../utils/storageImages';

// 비공개 이미지는 주소만으로 열리지 않으므로 관리자 권한으로 내려받아 화면용 blob 주소로 바꾼다. 저장 값은 바꾸지 않는다.
const usePrivateImages = (text: string) => {
  const [loaded, setLoaded] = useState<Record<string, string>>({});
  const images = findStorageImages(text).filter(image => isPrivateImagePath(image.path));
  const urls = [...new Set(images.map(image => image.url))].join('\n');

  useEffect(() => {
    if (!urls) return;
    let active = true;
    const created: string[] = [];

    for (const { url, path } of findStorageImages(urls)) {
      getBlob(ref(storage, path)).then((blob) => {
        if (!active) return;
        const blobUrl = URL.createObjectURL(blob);
        created.push(blobUrl);
        setLoaded(previous => ({ ...previous, [url]: blobUrl }));
      }).catch(error => console.error('비공개 이미지 조회 오류:', error));
    }

    return () => {
      active = false;
      created.forEach(blobUrl => URL.revokeObjectURL(blobUrl));
      setLoaded({});
    };
  }, [urls]);

  return useCallback((value: string) => Object.entries(loaded)
    .reduce((result, [url, blobUrl]) => result.split(url).join(blobUrl), value), [loaded]);
};

export default usePrivateImages;
