import { routePartykitRequest } from 'partyserver';
import type { Connection, ConnectionContext } from 'partyserver';
import { YServer } from 'y-partyserver';
import * as Y from 'yjs';
import { jwtVerify } from 'jose';
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from 'y-prosemirror';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'

type Env = {
  Main: DurableObjectNamespace<JournalServer>;
  APP_API_BASE_URL: string;
  INTERNAL_API_SECRET: string;
  BETTER_AUTH_SECRET: string;
};

export class JournalServer extends YServer<Env> {
  static options = { hibernate: true };

  static callbackOptions = {
    debounceWait: 2000,
    debounceMaxWait: 10000,
  };

  private hasUnsavedChanges = false;

  private ensureYDocTable(): void {
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS ydoc_state (id INTEGER PRIMARY KEY CHECK (id = 1), data BLOB NOT NULL)',
    );
  }

  private loadYDocState(): Uint8Array | null {
    this.ensureYDocTable();
    const rows = this.ctx.storage.sql
      .exec<{ data: ArrayBuffer }>('SELECT data FROM ydoc_state WHERE id = 1')
      .toArray();
    if (rows.length === 0 || !rows[0].data) {
      return null;
    }
    return new Uint8Array(rows[0].data);
  }

  private persistYDocState(doc: Y.Doc = this.document): void {
    this.ensureYDocTable();
    const state = Y.encodeStateAsUpdate(doc);
    this.ctx.storage.sql.exec(
      'INSERT INTO ydoc_state (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
      state,
    );
  }

  override async onStart(): Promise<void> {
    await super.onStart();
    this.document.on('update', () => {
      this.hasUnsavedChanges = true;
      this.persistYDocState();
    });
  }

  async onLoad(): Promise<Y.Doc | void> {
    const storedState = this.loadYDocState();
    if (storedState && storedState.byteLength > 0) {
      Y.applyUpdate(this.document, storedState);
      return;
    }

    const docId = this.name;
    const userId = await this.ctx.storage.get<string>('userId');
    console.log(`Loading document for room: ${docId} for user: ${userId}`);

    const query = userId
      ? `entry=${docId}&userId=${userId}`
      : `entry=${docId}`;
    const entry = await fetch(
      `${this.env.APP_API_BASE_URL}/entries/fetch?${query}`,
      {
        headers: {
          Authorization: 'Bearer ' + this.env.INTERNAL_API_SECRET,
        },
      },
    );
    if (!entry.ok) {
      return;
    }
    const data = (await entry.json()) as {
      content?: string;
      title?: string;
    };
    if (!data?.content && !data?.title) {
      return;
    }

    const schema = getSchema([StarterKit, Image, TaskList, TaskItem]);
    const ydoc = data.content
      ? prosemirrorJSONToYDoc(schema, JSON.parse(data.content), 'default')
      : new Y.Doc();

    if (data.title) {
      ydoc.getText('title').insert(0, data.title);
    }

    this.persistYDocState(ydoc);
    return ydoc;
  }

  async onSave(): Promise<void> {
    const docId = this.name;
    const userId = await this.ctx.storage.get<string>('userId');

    const json = yDocToProsemirrorJSON(this.document, 'default');
    const title = this.document.getText('title').toString();

    console.log(
      'Updated content (JSON summary):',
      JSON.stringify(json).substring(0, 100) + '...',
    );
    console.log('Updated title:', title);

    this.hasUnsavedChanges = false;
    const entry = await fetch(this.env.APP_API_BASE_URL + '/entries/update', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + this.env.INTERNAL_API_SECRET,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        entry_id: parseInt(docId),
        title: title,
        content: JSON.stringify(json),
        userId: userId ?? '',
      }),
    });
    if (!entry.ok) {
      this.hasUnsavedChanges = true;
      console.error('Failed to update entry');
    }
  }

  override async onClose(
    connection: Connection,
    code: number,
    reason: string,
    wasClean: boolean,
  ): Promise<void> {
    await super.onClose(connection, code, reason, wasClean);
    const remaining = Array.from(this.getConnections()).filter(
      (c) => c.id !== connection.id,
    );
    if (remaining.length === 0 && this.hasUnsavedChanges) {
      await this.onSave();
    }
  }

  async onConnect(
    connection: Connection,
    ctx: ConnectionContext,
  ): Promise<void> {
    console.log(
      `Connected:
      id: ${connection.id}
      room: ${this.name}
      url: ${new URL(ctx.request.url).pathname}`,
    );

    const userId = ctx.request.headers.get('x-user-id');
    if (userId) {
      const existing = await this.ctx.storage.get<string>('userId');
      if (!existing) {
        await this.ctx.storage.put('userId', userId);
      }
    }
    console.log(`User ID: ${userId}`);

    return super.onConnect(connection, ctx);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return (
      (await routePartykitRequest(request, env, {
        onBeforeConnect: async (req) => {
          try {
            const url = new URL(req.url);
            const token = url.searchParams.get('token');

            if (!token) {
              return new Response('Unauthorized: Missing token', {
                status: 401,
              });
            }

            if (!env.BETTER_AUTH_SECRET) {
              throw new Error('BETTER_AUTH_SECRET is not defined');
            }

            const secret = new TextEncoder().encode(env.BETTER_AUTH_SECRET);
            const { payload } = await jwtVerify(token, secret);

            req.headers.set('x-user-id', payload.userId as string);
            console.log('Authenticated user:', payload.userId);
            return req;
          } catch (e) {
            console.error('Authentication failed', e);
            return new Response('Unauthorized: Invalid token', { status: 401 });
          }
        },
      })) || new Response('Not Found', { status: 404 })
    );
  },
} satisfies ExportedHandler<Env>;
