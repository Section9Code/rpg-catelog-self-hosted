import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DriveReader, parseFolderId, serviceAccountEmail, type DriveClient, type DriveFile } from '../src/sources/drive.js';
import { LocalReader, resolveLocalPath } from '../src/sources/local.js';
import {
  HostKeyMismatchError,
  SftpReader,
  fingerprintOf,
  normalizeFingerprint,
  type SftpLike,
} from '../src/sources/sftp.js';
import { validateSourceInput } from '../src/services/source-repository.js';
import type { SftpSettings } from '../src/sources/types.js';

let tmp: string;

beforeAll(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'rpg-sources-'));
});

afterAll(async () => {
  await rm(tmp, { recursive: true, force: true });
});

describe('LocalReader', () => {
  it('refuses paths outside the allowed root', () => {
    expect(resolveLocalPath('/library-local', 'books')).toBe('/library-local/books');
    expect(resolveLocalPath('/library-local', '/books')).toBe('/library-local/books');
    expect(() => resolveLocalPath('/library-local', '../data')).toThrow(/must be inside/);
  });

  it('lists files in subfolders, skips hidden ones and copies a file', async () => {
    const root = path.join(tmp, 'local');
    await mkdir(path.join(root, 'shelf/maps'), { recursive: true });
    await mkdir(path.join(root, '.hidden'), { recursive: true });
    await writeFile(path.join(root, 'shelf/book.pdf'), 'pdf');
    await writeFile(path.join(root, 'shelf/maps/cave.png'), 'png');
    await writeFile(path.join(root, '.hidden/secret.pdf'), 'x');
    await writeFile(path.join(root, '.DS_Store'), 'x');
    const reader = new LocalReader(tmp, 'local');
    const files = await reader.list();
    expect(files.map((f) => [f.key, f.folder, f.name, f.size]).sort()).toEqual([
      ['shelf/book.pdf', 'shelf', 'book.pdf', 3],
      ['shelf/maps/cave.png', 'shelf/maps', 'cave.png', 3],
    ]);
    const dest = path.join(tmp, 'copy.pdf');
    await reader.download(files.find((f) => f.name === 'book.pdf')!, dest);
    expect(await readFile(dest, 'utf8')).toBe('pdf');
    await expect(reader.download({ ...files[0]!, key: '../../etc/passwd' }, dest)).rejects.toThrow(/must be inside/);
  });
});

describe('Drive', () => {
  it('reads a folder id from a link or the id itself', () => {
    expect(parseFolderId('https://drive.google.com/drive/folders/1AbCdEfGhIjK_lm-no?usp=sharing')).toBe('1AbCdEfGhIjK_lm-no');
    expect(parseFolderId('https://drive.google.com/open?id=1AbCdEfGhIjK')).toBe('1AbCdEfGhIjK');
    expect(parseFolderId(' 1AbCdEfGhIjK ')).toBe('1AbCdEfGhIjK');
    expect(() => parseFolderId('not a link')).toThrow(/not a Drive folder/);
  });

  it('reads the service account email from its key file', async () => {
    const key = path.join(tmp, 'sa.json');
    await writeFile(key, JSON.stringify({ client_email: 'catalog@project.iam.gserviceaccount.com' }));
    expect(await serviceAccountEmail(key)).toBe('catalog@project.iam.gserviceaccount.com');
    expect(await serviceAccountEmail(path.join(tmp, 'none.json'))).toBeNull();
  });

  it('walks subfolders across pages, skips Google Docs and survives a folder loop', async () => {
    const folder = 'application/vnd.google-apps.folder';
    const tree: Record<string, DriveFile[][]> = {
      rootFolder01: [
        [{ id: 'f1', name: 'Tomb.pdf', mimeType: 'application/pdf', size: '100', md5Checksum: 'abc', modifiedTime: '2026-01-01T00:00:00Z' }],
        [
          { id: 'sub', name: 'Maps', mimeType: folder },
          { id: 'doc', name: 'Notes', mimeType: 'application/vnd.google-apps.document' },
        ],
      ],
      sub: [[{ id: 'f2', name: 'cave.png', mimeType: 'image/png', size: '5' }, { id: 'rootFolder01', name: 'Loop', mimeType: folder }]],
    };
    const client: DriveClient = {
      listChildren: async (id, token) => {
        const pages = tree[id] ?? [[]];
        const index = token ? Number(token) : 0;
        return { files: pages[index] ?? [], nextPageToken: index + 1 < pages.length ? String(index + 1) : null };
      },
      download: async (id) => Readable.from([Buffer.from(`content of ${id}`)]),
    };
    const reader = new DriveReader(client, 'https://drive.google.com/drive/folders/rootFolder01');
    const files = await reader.list();
    expect(files).toEqual([
      { key: 'f1', folder: '', name: 'Tomb.pdf', size: 100, md5: 'abc', modified_time: '2026-01-01T00:00:00Z' },
      { key: 'f2', folder: 'Maps', name: 'cave.png', size: 5, modified_time: new Date(0).toISOString() },
    ]);
    const dest = path.join(tmp, 'drive.bin');
    await reader.download(files[0]!, dest);
    expect(await readFile(dest, 'utf8')).toBe('content of f1');
  });
});

describe('SFTP', () => {
  const hostKey = Buffer.from('a host key');
  const settings: SftpSettings = { host: 'nas.local', port: 22, username: 'reader', path: '/rpg/', host_fingerprint: fingerprintOf(hostKey) };

  /** A fake SFTP server holding a small tree, which checks the host key like ssh2 does. */
  function fakeServer(key = hostKey) {
    const calls: string[] = [];
    const client: SftpLike = {
      connect: async (options) => {
        const verifier = options.hostVerifier as unknown as (k: Buffer) => boolean;
        if (!verifier(key)) throw new Error('Host denied (verification failed)');
        return {};
      },
      list: async (remote) => {
        calls.push(`list ${remote}`);
        if (remote === '/rpg') {
          return [
            { type: '-', name: 'book.pdf', size: 10, modifyTime: 0 },
            { type: 'd', name: 'maps', size: 0, modifyTime: 0 },
            { type: '-', name: '.secret', size: 1, modifyTime: 0 },
            { type: 'l', name: 'link', size: 1, modifyTime: 0 },
          ];
        }
        return [{ type: '-', name: 'cave.png', size: 3, modifyTime: 1_700_000_000_000 }];
      },
      fastGet: async (remote, local) => {
        calls.push(`get ${remote}`);
        await writeFile(local, 'x');
        return local;
      },
      end: async () => {
        calls.push('end');
      },
    };
    return { client, calls };
  }

  it('formats and normalises fingerprints the OpenSSH way', () => {
    expect(fingerprintOf(hostKey)).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    const bare = fingerprintOf(hostKey).slice(7);
    expect(normalizeFingerprint(` ${bare}= `)).toBe(fingerprintOf(hostKey));
    expect(normalizeFingerprint(`sha256:${bare}`)).toBe(fingerprintOf(hostKey));
  });

  it('lists the folder after checking the host key, and downloads inside it only', async () => {
    const keyFile = path.join(tmp, 'sftp_key');
    await writeFile(keyFile, 'PRIVATE');
    const { client, calls } = fakeServer();
    const reader = new SftpReader(settings, keyFile, client);
    const files = await reader.list();
    expect(files.map((f) => f.key)).toEqual(['book.pdf', 'maps/cave.png']);
    expect(files[1]).toMatchObject({ folder: 'maps', modified_time: '2023-11-14T22:13:20.000Z' });
    await reader.download(files[1]!, path.join(tmp, 'cave.png'));
    await expect(reader.download({ ...files[0]!, key: '../etc/passwd' }, path.join(tmp, 'x'))).rejects.toThrow(/outside/);
    await reader.close();
    expect(calls).toEqual(['list /rpg', 'list /rpg/maps', 'get /rpg/maps/cave.png', 'end']);
    expect(reader.seenFingerprint).toBe(settings.host_fingerprint);
  });

  it('refuses a changed host key, and needs a fingerprint except for a test', async () => {
    const keyFile = path.join(tmp, 'sftp_key');
    await writeFile(keyFile, 'PRIVATE');
    const other = fakeServer(Buffer.from('another key'));
    await expect(new SftpReader(settings, keyFile, other.client).list()).rejects.toBeInstanceOf(HostKeyMismatchError);
    const unset = { ...settings, host_fingerprint: '' };
    await expect(new SftpReader(unset, keyFile, fakeServer().client).list()).rejects.toThrow(/Set the host key fingerprint/);
    const testing = new SftpReader(unset, keyFile, fakeServer().client, false);
    await testing.list();
    expect(testing.seenFingerprint).toBe(fingerprintOf(hostKey));
    await expect(new SftpReader(settings, path.join(tmp, 'missing_key'), fakeServer().client).list()).rejects.toThrow(/No SFTP private key/);
  });
});

describe('validateSourceInput', () => {
  it('keeps only the settings of the type, with defaults', () => {
    expect(validateSourceInput({ type: 'sftp', name: ' NAS ', settings: { host: 'nas.local', username: 'u', extra: 1 } })).toEqual({
      type: 'sftp',
      name: 'NAS',
      enabled: true,
      settings: { host: 'nas.local', port: 22, username: 'u', path: '/', host_fingerprint: '' },
    });
    expect(validateSourceInput({ type: 'drive', name: 'Drive', enabled: false, settings: { folder: 'abc' } })).toMatchObject({
      enabled: false,
      settings: { folder: 'abc' },
    });
  });

  it('rejects bad input', () => {
    expect(() => validateSourceInput({ type: 'ftp', name: 'x' })).toThrow(/type must be/);
    expect(() => validateSourceInput({ type: 'local', name: '' })).toThrow(/Name is required/);
    expect(() => validateSourceInput({ type: 'sftp', name: 'x', settings: { host: 'a b', username: 'u' } })).toThrow(/Host/);
    expect(() => validateSourceInput({ type: 'sftp', name: 'x', settings: { host: 'h', username: 'u', port: 70000 } })).toThrow(/Port/);
  });
});
