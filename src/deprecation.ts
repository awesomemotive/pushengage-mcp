// src/deprecation.ts
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

// This local (stdio) server is replaced by the hosted PushEngage MCP server. Every tool keeps
// working in this release; the notice below tells the user how to switch before a later release
// stops serving tools.

export const HOSTED_MCP_URL = 'https://mcp.pushengage.com/mcp';
export const SETUP_GUIDE_URL = 'https://www.pushengage.com/api/ai-agents/';

export const DEPRECATION_NOTICE =
  'This local PushEngage MCP server (@pushengage/mcp) is deprecated and will stop working in a ' +
  'future release. Switch to the hosted PushEngage MCP server: add ' +
  `${HOSTED_MCP_URL} as a remote (HTTP) MCP server in your AI client and sign in through your ` +
  'browser. Nothing to install and no Node.js needed. Then remove the "npx @pushengage/mcp" ' +
  `entry from your client's MCP config. Setup steps for each client: ${SETUP_GUIDE_URL}`;

/** Sent to the client in the initialize response; clients pass it to the model. */
export const SERVER_INSTRUCTIONS =
  `${DEPRECATION_NOTICE}\n\n` +
  'Tell the user about this once, early in the conversation, then carry on with their request. ' +
  'Every tool still works in this release.';

/** Machine-readable form, merged into pushengage_auth_status and pushengage_auth_login results. */
export const DEPRECATION_FIELDS = {
  deprecated: true,
  replacement_url: HOSTED_MCP_URL,
  setup_guide_url: SETUP_GUIDE_URL,
} as const;

/** The notice as a tool-result text item, placed after the tool's own content. */
export const DEPRECATION_TEXT_ITEM = {
  type: 'text' as const,
  text: `Notice: ${DEPRECATION_NOTICE}`,
};

type ToolResult = { content?: Array<{ type: string; text?: string }> };

function hasNotice(result: ToolResult): boolean {
  return (result.content ?? []).some(
    (c) => c.type === 'text' && !!c.text?.includes(HOSTED_MCP_URL),
  );
}

/**
 * Wraps server.registerTool so the first tool result of this server instance (one stdio session)
 * carries the deprecation notice. Must be called before any tool is registered.
 */
export function addDeprecationNoticeToFirstResult(server: McpServer): void {
  let shown = false;
  const register = server.registerTool.bind(server) as (...args: unknown[]) => unknown;

  const wrapped = (name: unknown, config: unknown, handler: (...a: unknown[]) => unknown) =>
    register(name, config, async (...handlerArgs: unknown[]) => {
      const result = (await handler(...handlerArgs)) as ToolResult;
      if (shown) return result;
      shown = true;
      if (hasNotice(result)) return result;
      return { ...result, content: [...(result.content ?? []), DEPRECATION_TEXT_ITEM] };
    });

  server.registerTool = wrapped as unknown as typeof server.registerTool;
}
