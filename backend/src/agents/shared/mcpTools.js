import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { loadMcpTools } from "@langchain/mcp-adapters";
import { createFhubMcpServer } from "../../mcp/server.js";

/**
 * Connects an agent run to the Fhub MCP server in-process and returns the MCP
 * tools as LangChain tools. The agent sees exactly what an external MCP client
 * (Claude Desktop, Cursor...) sees, scoped to the same user.
 * Write tools are never given to the LLM here: trades go through the portfolio
 * graph's human-approval step instead.
 */
export async function connectFhubTools({ userId = null, gateway } = {}) {
  const server = createFhubMcpServer({ userId, scopes: ["read"], gateway });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "fhub-agent", version: "1.0.0" });
  await client.connect(clientTransport);
  const tools = await loadMcpTools("fhub", client, { throwOnLoadError: true, prefixToolNameWithServerName: false });
  return {
    tools,
    byName: new Map(tools.map((t) => [t.name, t])),
    async close() {
      await client.close();
      await server.close();
    },
  };
}
