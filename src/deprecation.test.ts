// src/deprecation.test.ts
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { HOSTED_MCP_URL, SETUP_GUIDE_URL } from './deprecation';
import { createServer } from './server';

type TextItem = { type: string; text?: string };

function texts(result: unknown): string[] {
  const content = (result as { content?: TextItem[] }).content ?? [];
  return content.filter((c) => c.type === 'text').map((c) => c.text ?? '');
}

function mentionsHostedServer(result: unknown): boolean {
  return texts(result).some((t) => t.includes(HOSTED_MCP_URL));
}

describe('deprecation notice', () => {
  let dir: string;
  let client: Client;
  let server: ReturnType<typeof createServer>;

  beforeEach(async () => {
    // A config path with no file: every tool runs logged out and makes no network call.
    dir = mkdtempSync(path.join(os.tmpdir(), 'pe-mcp-deprecation-'));
    process.env.PE_MCP_CONFIG_PATH = path.join(dir, 'mcp.json');

    server = createServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test-client', version: '0.0.0' });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
    delete process.env.PE_MCP_CONFIG_PATH;
    rmSync(dir, { recursive: true, force: true });
  });

  it('tells the client in the server instructions to switch to the hosted server', () => {
    const instructions = client.getInstructions() ?? '';
    expect(instructions).toContain(HOSTED_MCP_URL);
    expect(instructions).toContain(SETUP_GUIDE_URL);
    expect(instructions).toMatch(/deprecated/i);
  });

  it('adds the notice to the first tool result of a session only', async () => {
    const first = await client.callTool({ name: 'pushengage_list_sites', arguments: {} });
    const second = await client.callTool({ name: 'pushengage_list_sites', arguments: {} });

    expect(mentionsHostedServer(first)).toBe(true);
    expect(mentionsHostedServer(second)).toBe(false);
  });

  it('keeps the tool result itself as the first content item', async () => {
    const result = await client.callTool({ name: 'pushengage_auth_status', arguments: {} });
    const [firstText] = texts(result);

    // Clients and tests parse content[0] as the tool's JSON payload, so the notice must come after it.
    expect(JSON.parse(firstText)).toMatchObject({ authenticated: false });
  });

  it('always reports the deprecation from pushengage_auth_status, once per result', async () => {
    for (let i = 0; i < 2; i++) {
      const result = await client.callTool({ name: 'pushengage_auth_status', arguments: {} });
      const notices = texts(result).filter((t) => t.startsWith('Notice:'));

      expect(notices).toHaveLength(1);
      expect(result.structuredContent).toMatchObject({
        deprecated: true,
        replacement_url: HOSTED_MCP_URL,
        setup_guide_url: SETUP_GUIDE_URL,
      });
    }
  });
});
