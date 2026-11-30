/*
 * Licensed to the Apache Software Foundation (ASF) under one or more
 * contributor license agreements.  See the NOTICE file distributed with
 * this work for additional information regarding copyright ownership.
 * The ASF licenses this file to You under the Apache License, Version 2.0
 * (the "License"); you may not use this file except in compliance with
 * the License.  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync(resolve('../shell/src/main/resources/html/js/index.js'), 'utf8');
const challenge = 'A'.repeat(43);

const loadClient = (fragment = `noteId=n1&paragraphId=p1&challenge=${challenge}`, embedded = true) => {
  const postMessage = vi.fn();
  const listeners = new Map<string, (event: unknown) => void>();
  const sockets: Array<{ send: ReturnType<typeof vi.fn> }> = [];
  const terminal = {
    onTerminalReady: () => {},
    io: { push: () => ({}), println: vi.fn() },
    decorate: vi.fn(),
    installKeyboard: vi.fn(),
    getPrefs: () => ({ set: vi.fn() })
  };
  const host = {
    parent: {} as unknown,
    onload: () => {},
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener)
  };
  host.parent = embedded ? { postMessage } : host;
  class Socket {
    static OPEN = 1;
    send = vi.fn();
    constructor() {
      sockets.push(this);
    }
  }
  runInNewContext(source, {
    window: host,
    location: { hash: `#${fragment}`, host: 'terminal.example' },
    document: { querySelector: () => ({}) },
    URLSearchParams,
    WebSocket: Socket,
    lib: { init: (callback: () => void) => callback(), Storage: { Memory: class {} } },
    hterm: {
      Terminal: class {
        constructor() {
          return terminal;
        }
      }
    }
  });
  host.onload();
  const respond = (overrides = {}, sender = host.parent) =>
    listeners.get('message')!({
      source: sender,
      data: {
        type: 'ZEPPELIN_TERMINAL_AUTH_RESPONSE',
        noteId: 'n1',
        paragraphId: 'p1',
        challenge,
        proof: 'B'.repeat(43),
        ...overrides
      }
    });
  return { postMessage, terminal, sockets, respond };
};

describe('terminal client authorization handshake', () => {
  it('requests authorization after terminal initialization and connects only after the parent responds', () => {
    const client = loadClient();
    expect(client.postMessage).not.toHaveBeenCalled();
    expect(client.sockets).toHaveLength(0);
    client.terminal.onTerminalReady();
    expect(client.postMessage).toHaveBeenCalledExactlyOnceWith(
      { type: 'ZEPPELIN_TERMINAL_AUTH_REQUEST', noteId: 'n1', paragraphId: 'p1', challenge },
      '*'
    );
    expect(client.sockets).toHaveLength(0);
    client.respond();
    expect(client.sockets).toHaveLength(1);
    client.respond();
    expect(client.sockets).toHaveLength(1);
  });

  it('ignores responses from other windows or for another execution', () => {
    const client = loadClient();
    client.terminal.onTerminalReady();
    client.respond({}, {});
    client.respond({ challenge: 'C'.repeat(43) });
    client.respond({ noteId: 'another-note' });
    client.respond({ paragraphId: 'another-paragraph' });
    expect(client.sockets).toHaveLength(0);
    client.respond();
    expect(client.sockets).toHaveLength(1);
  });

  it('does not request authorization outside a notebook iframe', () => {
    const client = loadClient(undefined, false);
    client.terminal.onTerminalReady();
    expect(client.postMessage).not.toHaveBeenCalled();
    expect(client.sockets).toHaveLength(0);
  });

  it('does not request authorization with an invalid challenge', () => {
    const client = loadClient('noteId=n1&paragraphId=p1&challenge=invalid');
    client.terminal.onTerminalReady();
    expect(client.postMessage).not.toHaveBeenCalled();
    expect(client.sockets).toHaveLength(0);
  });
});
