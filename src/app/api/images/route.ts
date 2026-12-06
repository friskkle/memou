import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/src/lib/auth';
import { files } from '@/src/lib/files-client';
import { uploadImage } from '@/src/lib/images';

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  console.log("Inserting image for user: ", session.user.id);

  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Missing file' }, { status: 400 });
    }

    const result = await uploadImage(file);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Upload failed';
    const status = message.startsWith('Unsupported') || message.includes('maximum size') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const key = request.nextUrl.searchParams.get('key');
  if (!key || key.includes('..')) {
    return NextResponse.json({ error: 'Invalid image key' }, { status: 400 });
  }

  try {
    const presignedUrl = await files.url(key);
    return NextResponse.redirect(presignedUrl, 307);
  } catch {
    return NextResponse.json({ error: 'Image not found' }, { status: 404 });
  }
}
