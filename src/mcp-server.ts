#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { SocketClient } from "./socket-client.js";
import { formatResult } from "./formatter.js";

const server = new Server(
  { name: "pi-annotate-cc", version: "0.1.0" },
  { capabilities: { tools: {} } }
);

const client = new SocketClient();

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "annotate",
      description:
        "Open visual annotation mode in the browser so the user can click/select elements and add comments. " +
        "Only use when the user explicitly asks to annotate, visually point something out, or show UI issues. " +
        "Returns structured annotations with CSS selectors, box model, a11y info, and screenshot paths. " +
        "If no URL is provided, uses the current active browser tab.",
      inputSchema: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "URL to annotate. If omitted, uses the current browser tab.",
          },
          timeout: {
            type: "number",
            description: "Max seconds to wait for annotations. Default 300.",
          },
        },
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (req.params.name !== "annotate") {
    throw new Error(`Unknown tool: ${req.params.name}`);
  }
  const args = (req.params.arguments ?? {}) as { url?: string; timeout?: number };
  const timeout = typeof args.timeout === "number" ? args.timeout : 300;

  try {
    await client.connect();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      content: [
        {
          type: "text",
          text: `Browser extension not connected. Click the Pi Annotate icon in the browser to wake the service worker, then retry. (${msg})`,
        },
      ],
      isError: true,
    };
  }

  const result = await client.annotate(args.url, timeout);
  const text = await formatResult(result);
  return { content: [{ type: "text", text }] };
});

const transport = new StdioServerTransport();
await server.connect(transport);
