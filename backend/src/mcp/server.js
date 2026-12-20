import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/server";
import { buildTools } from "./tools.js";
import { getMarketGateway } from "../modules/market/index.js";
import { getPortfolioSnapshot } from "../modules/portfolio/portfolio.service.js";
import { logger } from "../lib/logger.js";

const json = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

/**
 * One MCP server instance per caller. The caller's identity (userId) and scopes
 * are fixed here, at connection time; tools never accept a userId argument.
 * @param {{ userId?: string|null, scopes?: string[], gateway?: object }} [ctx]
 */
export function createFhubMcpServer({ userId = null, scopes = [], gateway = getMarketGateway() } = {}) {
  const server = new McpServer(
    { name: "fhub", version: "1.0.0" },
    { instructions: "Fhub market data, backtesting, risk analytics, SEC filings search and (for signed-in users) a paper-trading portfolio. Numbers come from tools; cite the provenance.source field." }
  );

  for (const tool of buildTools({ gateway, userId, scopes })) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: z.object(tool.inputSchema),
        annotations: {
          readOnlyHint: tool.access !== "write",
          destructiveHint: tool.access === "write",
          openWorldHint: tool.access === "public",
        },
      },
      async (args) => {
        try {
          return json(await tool.handler(args ?? {}));
        } catch (err) {
          logger.debug("mcp tool failed", { tool: tool.name, err: err.message });
          // Tool errors go back to the model as results it can react to.
          return { isError: true, content: [{ type: "text", text: `Error: ${err.reasons?.join("; ") || err.message}` }] };
        }
      }
    );
  }

  if (userId) {
    server.registerResource(
      "portfolio",
      "fhub://portfolio",
      { title: "My paper portfolio", description: "Current paper-trading positions", mimeType: "application/json" },
      async (uri) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(await getPortfolioSnapshot(userId, gateway)) }] })
    );
  }

  server.registerPrompt(
    "analyze-stock",
    { title: "Analyze a stock", description: "Grounded one-page analysis of a ticker", argsSchema: z.object({ symbol: z.string().describe("Ticker, e.g. AAPL") }) },
    ({ symbol }) => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Analyze ${symbol}. Use get_quote, get_fundamentals, get_price_history (last 12 months) and search_news. ` +
            `Report return, volatility and max drawdown from the tools, cite the data source for each number, and do not give buy/sell advice.`,
        },
      }],
    })
  );

  return server;
}
