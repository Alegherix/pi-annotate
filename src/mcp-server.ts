#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { SocketClient } from "./socket-client.js";
import { formatResult } from "./formatter.js";

const server = new McpServer(
  { name: "pi-annotate-cc", version: "0.1.0" },
  { capabilities: { tools: {} } }
);

const client = new SocketClient();

server.registerTool(
  "annotate",
  {
    description:
      "Open visual annotation mode in the browser so the user can click/select elements and add comments. " +
      "Only use when the user explicitly asks to annotate, visually point something out, or show UI issues. " +
      "Returns structured annotations with CSS selectors, box model, a11y info, and screenshot paths. " +
      "If no URL is provided, uses the current active browser tab.",
    inputSchema: {
      url: z
        .string()
        .optional()
        .describe("URL to annotate. If omitted, uses the current browser tab."),
      timeout: z
        .number()
        .optional()
        .describe("Max seconds to wait for annotations. Default 300."),
    },
  },
  async ({ url, timeout }) => {
    const timeoutSec = typeof timeout === "number" ? timeout : 300;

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

    const result = await client.annotate(url, timeoutSec);
    const text = await formatResult(result);
    return { content: [{ type: "text", text }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
