// CP Screens connector for Claude (MCP over stdio). Claude Desktop or Claude
// Code starts this process; it edits the library folder that the app watches.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { LibraryStore } from '../core/store';
import { makeTools } from './tools';

async function main() {
  const store = new LibraryStore(process.argv[2] || undefined);
  const server = new McpServer(
    { name: 'cp-screens', version: '0.1.0' },
    {
      instructions:
        'CP Screens is the church presentation app. Use these tools to build and edit services (order of worship), songs (ChordPro lyrics and chords), and presentations (sermons, announcements). ' +
        'Changes are saved to the library and marked for review in the app; they never change what is on screen, and services that are on air are locked. ' +
        'Typical flow: list_planning_center_plans -> import_planning_center_plan -> get_service -> fix problems (missing songs, section order, keys) -> add sermon slides with create_presentation and add_service_items.',
    },
  );
  for (const t of makeTools(store)) {
    server.registerTool(t.name, { description: t.description, inputSchema: t.input }, async (args: unknown) => {
      try {
        const result = await t.run(args ?? {});
        return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
      } catch (e) {
        return { isError: true, content: [{ type: 'text' as const, text: (e as Error).message }] };
      }
    });
  }
  await server.connect(new StdioServerTransport());
}

void main();
