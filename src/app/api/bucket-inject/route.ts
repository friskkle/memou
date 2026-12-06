'use server';
import { NextResponse } from 'next/server';
import { files } from '@/src/lib/files-client';

export async function GET(){
    await files.upload('hello.txt', 'Hello from Neon Object Storage!', {
    contentType: 'text/plain',
    });

    console.log('Uploaded!');

    return NextResponse.json({message: 'Uploaded successfully!'}, {status: 200})
}
