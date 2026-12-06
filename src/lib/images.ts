'use server';

import { getSession } from '@/src/lib/auth';
import { files } from '@/src/lib/files-client';

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function uploadImage(file: File): Promise<{ key: string; url: string }> {
  const session = await getSession();
  if (!session) {
    throw new Error('Unauthorized');
  }

  const ext = ALLOWED_MIME_TYPES[file.type];
  if (!ext) {
    throw new Error(`Unsupported image type: ${file.type}`);
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image exceeds maximum size of 10 MB');
  }

  const key = `${session.user.id}/${crypto.randomUUID()}.${ext}`;
  const buffer = await file.arrayBuffer();

  await files.upload(key, buffer, {
    contentType: file.type,
  });

  return {
    key,
    url: `/api/images?key=${encodeURIComponent(key)}`,
  };
}