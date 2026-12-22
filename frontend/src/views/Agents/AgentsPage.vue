<template>
  <div class="agents-page">
    <header class="agents-header">
      <h1>AI Agents</h1>
      <p class="subtitle">
        Research questions and paper-portfolio changes, planned and checked by LangGraph agents.
        Every number comes from a tool call, and no trade runs without your approval.
      </p>
      <p v-if="llm && !llm.available" class="notice warn">The AI service is not configured on the server.</p>
    </header>

    <nav class="tabs" role="tablist">
      <button v-for="t in tabs" :key="t.id" role="tab" :aria-selected="tab === t.id" :class="{ active: tab === t.id }" @click="tab = t.id">
        <i :class="t.icon"></i> {{ t.label }}
      </button>
    </nav>

    <!-- RESEARCH ---------------------------------------------------------------->
    <section v-show="tab === 'research'" class="panel">
      <form class="ask" @submit.prevent="runResearch">
        <textarea v-model="question" rows="3" maxlength="2000" placeholder="e.g. Compare NVDA and AMD: valuation, 1-year risk, and the main risk factors in their latest 10-K" :disabled="research.running"></textarea>
        <div class="ask-actions">
          <span class="examples">
            Try:
            <a href="#" v-for="ex in examples" :key="ex" @click.prevent="question = ex">{{ ex }}</a>
          </span>
          <button v-if="!research.running" type="submit" class="primary" :disabled="question.trim().length < 3">Run research</button>
          <button v-else type="button" class="secondary" @click="cancel">Stop</button>
        </div>
      </form>

      <div class="grid" v-if="research.events.length || research.result">
        <aside class="timeline">
          <h3>Agent steps</h3>
          <ol>
            <li v-for="(e, i) in research.events" :key="i" :class="['ev', e.kind]">
              <span class="dot"></span>
              <span class="label">{{ e.label }}</span>
              <span v-if="e.detail" class="detail">{{ e.detail }}</span>
            </li>
            <li v-if="research.running" class="ev running"><span class="dot pulse"></span><span class="label">Working…</span></li>
          </ol>
        </aside>

        <article class="answer" v-if="research.result">
          <div class="badges">
            <span v-if="research.result.verification?.ok" class="badge ok">
              <i class="fa-solid fa-circle-check"></i> Fact-checked: {{ research.result.verification.figuresChecked }} figures match tool data
            </span>
            <span v-else class="badge warn" :title="(research.result.verification?.unsupported || []).join(', ')">
              <i class="fa-solid fa-triangle-exclamation"></i> Some figures could not be matched to tool data
            </span>
            <span class="badge muted">{{ research.result.route === "deep" ? "Deep research" : "Quick answer" }}</span>
            <span class="badge muted" v-if="research.result.revisions">{{ research.result.revisions }} revision(s)</span>
          </div>
          <div class="answer-body" v-html="answerHtml" @click="onCiteClick"></div>
          <div class="evidence" v-if="research.result.evidence?.length">
            <h4>Sources</h4>
            <ol>
              <li v-for="ev in research.result.evidence" :key="ev.n" :id="`ev-${ev.n}`" :class="{ highlight: highlighted === ev.n }">
                <code>{{ ev.tool }}</code>
                <span class="args">{{ formatArgs(ev.args) }}</span>
                <span v-if="ev.source" class="src">{{ ev.source }}</span>
              </li>
            </ol>
          </div>
          <p class="disclaimer">Educational information, not financial advice.</p>
        </article>
      </div>
      <p v-if="research.error" class="notice error">{{ research.error }}</p>
    </section>

    <!-- PORTFOLIO --------------------------------------------------------------->
    <section v-show="tab === 'portfolio'" class="panel">
      <form class="ask" @submit.prevent="runPortfolio">
        <input v-model="instruction" maxlength="1000" placeholder="e.g. Reduce my concentration risk, or invest half my cash in a diversified way" :disabled="portfolio.running" />
        <div class="ask-actions">
          <span class="examples">Paper money only. Limits are enforced by the server.</span>
          <button type="submit" class="primary" :disabled="portfolio.running || instruction.trim().length < 3">Propose trades</button>
        </div>
      </form>

      <div class="grid" v-if="portfolio.events.length">
        <aside class="timeline">
          <h3>Agent steps</h3>
          <ol>
            <li v-for="(e, i) in portfolio.events" :key="i" :class="['ev', e.kind]">
              <span class="dot"></span><span class="label">{{ e.label }}</span>
              <span v-if="e.detail" class="detail">{{ e.detail }}</span>
            </li>
            <li v-if="portfolio.running" class="ev running"><span class="dot pulse"></span><span class="label">Working…</span></li>
          </ol>
        </aside>

        <article class="answer">
          <template v-if="portfolio.proposal">
            <h3>Proposal</h3>
            <div class="answer-body" v-html="renderAnswer(portfolio.proposal.summary)"></div>
            <table v-if="portfolio.proposal.plan" class="weights">
              <thead><tr><th>Symbol</th><th>Weight now</th><th>After plan</th><th>Target</th></tr></thead>
              <tbody>
                <tr v-for="sym in Object.keys(portfolio.proposal.plan.after)" :key="sym">
                  <td>{{ sym }}</td>
                  <td>{{ pct(portfolio.proposal.plan.before[sym]) }}</td>
                  <td>{{ pct(portfolio.proposal.plan.after[sym]) }}</td>
                  <td>{{ portfolio.proposal.targets?.[sym] != null ? pct(portfolio.proposal.targets[sym]) : "—" }}</td>
                </tr>
              </tbody>
            </table>
            <p v-if="portfolio.proposal.plan" class="limits">Orders computed in code from the target weights; cash after: {{ money(portfolio.proposal.plan.cashAfter) }}.</p>
          </template>

          <div v-if="portfolio.approval" class="approval">
            <h3><i class="fa-solid fa-user-check"></i> Your approval is needed</h3>
            <table>
              <thead><tr><th></th><th>Symbol</th><th>Side</th><th>Quantity</th><th>Est. price</th><th>Est. value</th><th>Reason</th></tr></thead>
              <tbody>
                <tr v-for="(o, i) in portfolio.edits" :key="i">
                  <td><input type="checkbox" v-model="o.include" :aria-label="`Include ${o.symbol}`" /></td>
                  <td>{{ o.symbol }}</td>
                  <td :class="o.side">{{ o.side }}</td>
                  <td><input type="number" min="0" step="any" v-model.number="o.quantity" class="qty" /></td>
                  <td>{{ money(o.estPrice) }}</td>
                  <td>{{ money(o.estPrice * o.quantity) }}</td>
                  <td class="reason">{{ o.reason }}</td>
                </tr>
              </tbody>
            </table>
            <div v-if="portfolio.approval.blocked?.length" class="blocked">
              <h4>Blocked by risk limits</h4>
              <ul>
                <li v-for="(b, i) in portfolio.approval.blocked" :key="i">
                  {{ b.order.side }} {{ b.order.quantity }} {{ b.order.symbol }}: {{ b.reasons.join("; ") }}
                </li>
              </ul>
            </div>
            <p class="limits">
              Limits: {{ money(portfolio.approval.limits.maxOrderValue) }} per order,
              {{ Math.round(portfolio.approval.limits.maxPositionPct * 100) }}% max position. Edited orders are checked again before they run.
            </p>
            <div class="ask-actions">
              <button class="secondary" :disabled="portfolio.deciding" @click="decide('reject')">Reject</button>
              <button class="primary" :disabled="portfolio.deciding || !selectedOrders.length" @click="decide('approve')">
                Approve {{ selectedOrders.length }} order(s)
              </button>
            </div>
          </div>

          <div v-if="portfolio.status && !portfolio.approval" class="result">
            <p class="badge" :class="portfolio.status === 'executed' ? 'ok' : 'muted'">Status: {{ statusText(portfolio.status) }}</p>
            <table v-if="portfolio.fills.length">
              <thead><tr><th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th><th>Result</th></tr></thead>
              <tbody>
                <tr v-for="(f, i) in portfolio.fills" :key="i">
                  <td>{{ f.symbol }}</td><td :class="f.side">{{ f.side }}</td><td>{{ f.quantity }}</td>
                  <td>{{ f.price ? money(f.price) : "—" }}</td>
                  <td>{{ f.status === "filled" ? `filled (${f.priceSource})` : f.error }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>
      </div>
      <p v-if="portfolio.error" class="notice error">{{ portfolio.error }}</p>
    </section>

    <!-- MCP ---------------------------------------------------------------------->
    <section v-show="tab === 'mcp'" class="panel">
      <h3>Use Fhub from Claude Desktop, Cursor or any MCP client</h3>
      <p>
        Fhub publishes its market data, backtesting, risk analytics, SEC filings search and your paper portfolio as
        <a href="https://modelcontextprotocol.io" target="_blank" rel="noopener">Model Context Protocol</a> tools.
        Create a personal access token, then add the server to your client.
      </p>
      <form class="token-form" @submit.prevent="createToken">
        <input v-model="tokenName" maxlength="60" placeholder="Token name, e.g. Claude Desktop" required />
        <label><input type="checkbox" v-model="tokenTrade" /> Allow paper trades (trade scope)</label>
        <button class="primary" type="submit">Create token</button>
      </form>
      <div v-if="newToken" class="new-token">
        <p><strong>Copy this token now. It will not be shown again.</strong></p>
        <code class="token">{{ newToken }}</code>
        <button class="secondary small" @click="copy(newToken)">Copy</button>
        <p>Claude Desktop config (<code>claude_desktop_config.json</code>):</p>
        <pre>{{ desktopConfig }}</pre>
      </div>
      <table v-if="tokens.length" class="tokens">
        <thead><tr><th>Name</th><th>Token</th><th>Scopes</th><th>Last used</th><th></th></tr></thead>
        <tbody>
          <tr v-for="t in tokens" :key="t._id">
            <td>{{ t.name }}</td><td><code>{{ t.prefix }}…</code></td><td>{{ t.scopes.join(", ") }}</td>
            <td>{{ t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleString() : "never" }}</td>
            <td><button class="secondary small" @click="revoke(t._id)">Revoke</button></td>
          </tr>
        </tbody>
      </table>
      <p v-if="mcpError" class="notice error">{{ mcpError }}</p>
    </section>

    <!-- AUDIT -------------------------------------------------------------------->
    <section v-show="tab === 'audit'" class="panel">
      <p class="subtitle">Every proposal, decision and fill made by the portfolio agent, newest first.</p>
      <table v-if="audit.length" class="tokens">
        <thead><tr><th>When</th><th>Event</th><th>Details</th><th>Run</th></tr></thead>
        <tbody>
          <tr v-for="e in audit" :key="e._id">
            <td>{{ new Date(e.createdAt).toLocaleString() }}</td>
            <td><span class="badge" :class="auditClass(e.kind)">{{ e.kind }}</span></td>
            <td class="reason">{{ auditDetail(e) }}</td>
            <td><code>{{ (e.runId || "").slice(-8) }}</code></td>
          </tr>
        </tbody>
      </table>
      <p v-else>No agent activity yet.</p>
    </section>

    <!-- HISTORY ------------------------------------------------------------------>
    <section v-show="tab === 'history'" class="panel">
      <table v-if="runs.length" class="tokens">
        <thead><tr><th>When</th><th>Agent</th><th>Input</th><th>Status</th><th>Tokens</th></tr></thead>
        <tbody>
          <tr v-for="r in runs" :key="r.threadId">
            <td>{{ new Date(r.createdAt).toLocaleString() }}</td><td>{{ r.kind }}</td>
            <td class="reason">{{ r.input }}</td>
            <td>{{ r.status }}<span v-if="r.verified === true"> ✓</span></td><td>{{ r.tokens || 0 }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else>No runs yet.</p>
    </section>
  </div>
</template>

<script>
import { streamAgent, agentApi, mcpApi, renderAnswer } from "@/services/agentApi";

const NODE_LABELS = {
  router: "Classifying the question",
  quick: "Answering with tools",
  planner: "Planning sub-tasks",
  researcher: "Researching",
  quant: "Computing risk statistics in code",
  writer: "Writing the report",
  load: "Loading your portfolio and goals",
  analyze: "Computing portfolio risk",
  propose: "Drafting a proposal",
};

export default {
  name: "AgentsPage",
  data() {
    return {
      tab: "research",
      tabs: [
        { id: "research", label: "Research", icon: "fa-solid fa-magnifying-glass-chart" },
        { id: "portfolio", label: "Portfolio agent", icon: "fa-solid fa-scale-balanced" },
        { id: "mcp", label: "MCP access", icon: "fa-solid fa-plug" },
        { id: "history", label: "History", icon: "fa-solid fa-clock-rotate-left" },
        { id: "audit", label: "Audit log", icon: "fa-solid fa-list-check" },
      ],
      examples: ["What is Apple's P/E right now?", "Compare MSFT and GOOGL over the last year: return, volatility, max drawdown"],
      llm: null,
      question: "",
      research: { running: false, events: [], result: null, error: "" },
      instruction: "",
      portfolio: { running: false, deciding: false, events: [], proposal: null, approval: null, edits: [], fills: [], status: "", threadId: "", error: "" },
      tokens: [],
      tokenName: "",
      tokenTrade: false,
      newToken: "",
      mcpError: "",
      runs: [],
      audit: [],
      highlighted: null,
      controller: null,
    };
  },
  computed: {
    answerHtml() {
      return renderAnswer(this.research.result?.answer || "");
    },
    selectedOrders() {
      return this.portfolio.edits.filter((o) => o.include && o.quantity > 0);
    },
    desktopConfig() {
      return JSON.stringify(
        {
          mcpServers: {
            fhub: { command: "npx", args: ["-y", "mcp-remote", mcpApi.endpoint(), "--header", `Authorization: Bearer ${this.newToken || "<token>"}`] },
          },
        },
        null,
        2
      );
    },
  },
  watch: {
    tab(t) {
      if (t === "mcp") this.loadTokens();
      if (t === "history") this.loadRuns();
      if (t === "audit") this.loadAudit();
    },
  },
  async mounted() {
    try {
      this.llm = await agentApi.llmStatus();
    } catch {
      this.llm = null;
    }
  },
  beforeUnmount() {
    this.controller?.abort();
  },
  methods: {
    renderAnswer,
    pct(v) {
      return Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : "—";
    },
    auditClass(kind) {
      return { approval: "ok", fill: "ok", rejection: "warn", guardrail_block: "warn" }[kind] || "muted";
    },
    auditDetail(e) {
      const d = e.detail || {};
      const orders = (list) => (list || []).map((o) => `${o.side} ${o.quantity} ${o.symbol}`).join(", ");
      if (e.kind === "proposal") return `${orders(d.orders) || "no orders"}${d.summary ? ` — ${d.summary.slice(0, 140)}` : ""}`;
      if (e.kind === "approval") return d.orders ? `approved edited orders: ${orders(d.orders)}` : "approved as proposed";
      if (e.kind === "rejection") return d.note ? `rejected: ${d.note}` : "rejected";
      if (e.kind === "guardrail_block") return `blocked ${d.side} ${d.quantity} ${d.symbol}: ${(d.reasons || []).join("; ")}`;
      if (e.kind === "fill") return `${d.side} ${d.quantity} ${d.symbol} at ${this.money(d.price)}${d.priceSource ? ` (${d.priceSource})` : ""}`;
      return JSON.stringify(d).slice(0, 160);
    },
    async loadAudit() {
      try {
        this.audit = await agentApi.audit({ limit: 100 });
      } catch {
        this.audit = [];
      }
    },
    money(v) {
      return Number.isFinite(v) ? v.toLocaleString(undefined, { style: "currency", currency: "USD" }) : "—";
    },
    formatArgs(args) {
      return Object.entries(args || {})
        .map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(",") : typeof v === "object" ? JSON.stringify(v) : v}`)
        .join(" ");
    },
    statusText(s) {
      return { executed: "orders sent", rejected: "rejected by you", nothing_to_do: "no allowed orders", awaiting_approval: "waiting for approval" }[s] || s;
    },
    describe(ev) {
      if (ev.type === "step") {
        const base = NODE_LABELS[ev.node] || ev.node;
        if (ev.status === "start") return { kind: "step", label: base, detail: ev.question || (ev.symbols ? ev.symbols.join(", ") : "") };
        if (ev.node === "router") return { kind: "done", label: `Route: ${ev.route}`, detail: ev.symbols?.join(", ") };
        return null;
      }
      if (ev.type === "plan") return { kind: "plan", label: `Plan: ${ev.tasks.length} sub-task(s)`, detail: ev.tasks.map((t) => t.question).join(" · ") };
      if (ev.type === "tool") return { kind: "tool", label: `Tool: ${ev.name}`, detail: this.formatArgs(ev.args) };
      if (ev.type === "verify")
        return ev.ok
          ? { kind: "done", label: `Fact check passed (${ev.figuresChecked} figures)` }
          : { kind: "warn", label: "Fact check failed: revising", detail: [...(ev.unsupported || []), ...(ev.badCitations || []).map((n) => `[${n}]`)].join(", ") };
      if (ev.type === "proposal") return { kind: "plan", label: `Proposed ${ev.orders.length} order(s)` };
      if (ev.type === "fill") return { kind: ev.status === "filled" ? "done" : "warn", label: `${ev.side} ${ev.quantity} ${ev.symbol}: ${ev.status}` };
      return null;
    },
    cancel() {
      this.controller?.abort();
    },
    async runResearch() {
      this.research = { running: true, events: [], result: null, error: "" };
      this.controller = new AbortController();
      try {
        await streamAgent(
          "/api/agents/research",
          { question: this.question.trim() },
          (event, data) => {
            if (event === "progress") {
              const d = this.describe(data);
              if (d) this.research.events.push(d);
            } else if (event === "done") this.research.result = data;
            else if (event === "error") this.research.error = data.message;
          },
          this.controller.signal
        );
      } catch (err) {
        if (err.name !== "AbortError") this.research.error = err.message;
      } finally {
        this.research.running = false;
      }
    },
    onCiteClick(e) {
      const n = Number(e.target?.dataset?.n);
      if (!n) return;
      this.highlighted = n;
      document.getElementById(`ev-${n}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    async runPortfolio() {
      this.portfolio = { running: true, deciding: false, events: [], proposal: null, approval: null, edits: [], fills: [], status: "", threadId: "", error: "" };
      try {
        await streamAgent("/api/agents/portfolio", { instruction: this.instruction.trim() }, (event, data) => {
          if (event === "run") this.portfolio.threadId = data.threadId;
          else if (event === "progress") {
            if (data.type === "proposal") this.portfolio.proposal = data;
            const d = this.describe(data);
            if (d) this.portfolio.events.push(d);
          } else if (event === "interrupt") {
            this.portfolio.approval = data;
            this.portfolio.edits = data.orders.map((o) => ({ ...o, include: true }));
            this.portfolio.events.push({ kind: "warn", label: "Paused: waiting for your approval" });
          } else if (event === "done") {
            this.portfolio.status = data.status;
            this.portfolio.fills = data.fills || [];
          } else if (event === "error") this.portfolio.error = data.message;
        });
      } catch (err) {
        this.portfolio.error = err.message;
      } finally {
        this.portfolio.running = false;
      }
    },
    async decide(action) {
      this.portfolio.deciding = true;
      try {
        const orders = this.selectedOrders.map(({ symbol, side, quantity, reason }) => ({ symbol, side, quantity, reason: reason || "" }));
        // Send orders only when the user changed them, so the audit log can tell
        // "approved as proposed" from "approved with edits".
        const proposed = this.portfolio.approval.orders;
        const edited = orders.length !== proposed.length || orders.some((o, i) => o.symbol !== proposed[i].symbol || o.quantity !== proposed[i].quantity);
        const body = action === "approve" && edited ? { action, orders } : { action };
        const r = await agentApi.decide(this.portfolio.threadId, body);
        this.portfolio.approval = null;
        this.portfolio.status = r.status;
        this.portfolio.fills = r.fills || [];
        this.portfolio.events.push({ kind: action === "approve" ? "done" : "warn", label: action === "approve" ? "Approved by you" : "Rejected by you" });
      } catch (err) {
        this.portfolio.error = err.response?.data?.message || err.message;
      } finally {
        this.portfolio.deciding = false;
      }
    },
    async loadTokens() {
      try {
        this.tokens = await mcpApi.list();
      } catch (err) {
        this.mcpError = err.response?.data?.message || err.message;
      }
    },
    async createToken() {
      this.mcpError = "";
      try {
        const r = await mcpApi.create(this.tokenName.trim(), this.tokenTrade ? ["read", "trade"] : ["read"]);
        this.newToken = r.token;
        this.tokenName = "";
        await this.loadTokens();
      } catch (err) {
        this.mcpError = err.response?.data?.message || err.message;
      }
    },
    async revoke(id) {
      await mcpApi.revoke(id);
      await this.loadTokens();
    },
    async loadRuns() {
      try {
        this.runs = await agentApi.runs();
      } catch {
        this.runs = [];
      }
    },
    copy(text) {
      navigator.clipboard?.writeText(text);
    },
  },
};
</script>

<style scoped>
.agents-page { max-width: 1180px; margin: 0 auto; padding: 96px 24px 48px; color: var(--text-color, #1f2328); }
.agents-header h1 { font-size: 1.9rem; margin: 0 0 6px; }
.subtitle { color: #57606a; margin: 0 0 16px; max-width: 760px; line-height: 1.5; }
.tabs { display: flex; gap: 4px; border-bottom: 1px solid #d0d7de; margin-bottom: 20px; flex-wrap: wrap; }
.tabs button { background: none; border: none; padding: 10px 14px; cursor: pointer; color: #57606a; border-bottom: 2px solid transparent; font-size: 0.95rem; }
.tabs button.active { color: #0b5cad; border-bottom-color: #0b5cad; font-weight: 600; }
.panel { animation: fade 0.15s ease-out; }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
.ask textarea, .ask input, .token-form input[type="text"], .token-form input:not([type]) { width: 100%; box-sizing: border-box; padding: 12px 14px; border: 1px solid #d0d7de; border-radius: 10px; font: inherit; resize: vertical; }
.ask-actions { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
.examples { color: #57606a; font-size: 0.85rem; }
.examples a { margin-left: 8px; color: #0b5cad; }
button.primary { background: #0b5cad; color: #fff; border: none; padding: 10px 18px; border-radius: 8px; cursor: pointer; font-weight: 600; }
button.primary:disabled { opacity: 0.5; cursor: not-allowed; }
button.secondary { background: #fff; color: #1f2328; border: 1px solid #d0d7de; padding: 10px 18px; border-radius: 8px; cursor: pointer; }
button.small { padding: 4px 10px; font-size: 0.85rem; }
.grid { display: grid; grid-template-columns: 300px 1fr; gap: 20px; margin-top: 20px; }
@media (max-width: 860px) { .grid { grid-template-columns: 1fr; } }
.timeline { background: #f6f8fa; border-radius: 12px; padding: 14px 16px; align-self: start; }
.timeline h3 { margin: 0 0 10px; font-size: 0.95rem; }
.timeline ol { list-style: none; padding: 0; margin: 0; }
.ev { position: relative; padding: 4px 0 8px 18px; font-size: 0.86rem; }
.ev .dot { position: absolute; left: 0; top: 9px; width: 8px; height: 8px; border-radius: 50%; background: #8c959f; }
.ev.tool .dot { background: #8250df; }
.ev.plan .dot { background: #0b5cad; }
.ev.done .dot { background: #1a7f37; }
.ev.warn .dot { background: #bf8700; }
.ev .label { display: block; font-weight: 500; }
.ev .detail { display: block; color: #57606a; font-size: 0.8rem; word-break: break-word; }
.pulse { animation: pulse 1s infinite alternate; background: #0b5cad !important; }
@keyframes pulse { from { opacity: 0.3; } to { opacity: 1; } }
.answer { background: #fff; border: 1px solid #d0d7de; border-radius: 12px; padding: 18px 22px; min-width: 0; }
.answer-body { line-height: 1.6; }
.answer-body :deep(.cite) { color: #0b5cad; cursor: pointer; font-weight: 600; }
.badges { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 0.8rem; background: #eaeef2; }
.badge.ok { background: #dafbe1; color: #1a7f37; }
.badge.warn { background: #fff8c5; color: #7d4e00; }
.badge.muted { color: #57606a; }
.evidence { margin-top: 18px; border-top: 1px solid #eaeef2; padding-top: 10px; font-size: 0.85rem; }
.evidence li { margin: 4px 0; padding: 2px 4px; border-radius: 4px; }
.evidence li.highlight { background: #fff8c5; }
.evidence .args { color: #57606a; margin: 0 6px; }
.evidence .src { color: #1a7f37; }
.disclaimer { color: #8c959f; font-size: 0.8rem; margin-top: 14px; }
.approval { border: 2px solid #0b5cad; border-radius: 12px; padding: 14px 16px; margin-top: 16px; }
.approval h3 { margin-top: 0; }
table { width: 100%; border-collapse: collapse; font-size: 0.88rem; margin: 8px 0; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #eaeef2; }
td.buy { color: #1a7f37; font-weight: 600; } td.sell { color: #cf222e; font-weight: 600; }
td.reason { color: #57606a; max-width: 320px; }
.qty { width: 80px; padding: 4px 6px; border: 1px solid #d0d7de; border-radius: 6px; }
.blocked { background: #fff1f0; border-radius: 8px; padding: 8px 12px; margin: 10px 0; font-size: 0.85rem; }
.blocked h4 { margin: 0 0 4px; }
.limits { color: #57606a; font-size: 0.82rem; }
.weights { max-width: 520px; }
.notice { padding: 10px 14px; border-radius: 8px; margin-top: 12px; }
.notice.error { background: #fff1f0; color: #a40e26; }
.notice.warn { background: #fff8c5; color: #7d4e00; }
.token-form { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin: 12px 0; }
.token-form input:not([type="checkbox"]) { flex: 1; min-width: 220px; padding: 10px 12px; border: 1px solid #d0d7de; border-radius: 8px; }
.new-token { background: #f6f8fa; border-radius: 10px; padding: 12px 16px; margin: 12px 0; }
.new-token .token { display: inline-block; padding: 6px 10px; background: #fff; border: 1px solid #d0d7de; border-radius: 6px; margin-right: 8px; word-break: break-all; }
.new-token pre { background: #fff; border: 1px solid #d0d7de; border-radius: 6px; padding: 10px; overflow-x: auto; font-size: 0.8rem; }
</style>
