<template>
  <div class="stock-simulator fin-speak-page">
    <!-- Header -->
    <header class="simulator-header">
      <div class="fin-speak-hero-block simulator-hero">
        <p class="fin-speak-eyebrow">{{ $t("finSpeak.slogan") }}</p>
        <h1 class="fin-speak-page-title simulator-page-title">
          <font-awesome-icon icon="fa-solid fa-chart-line" />
          {{ $t("stockSimulator.pageTitle") }}
        </h1>
        <p class="fin-speak-lead">{{ $t("finSpeak.stockSimulatorLead") }}</p>
      </div>

      <nav class="tab-nav">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          :class="['tab-btn', { active: activeTab === tab.key }]"
          @click="activeTab = tab.key"
        >
          <font-awesome-icon :icon="tab.icon" />
          <span>{{ $t(`stockSimulator.tabs.${tab.key}`) }}</span>
        </button>
      </nav>
    </header>

    <!-- Content -->
    <main class="simulator-content">
      <!-- Investment Section -->
      <section v-if="activeTab === 'investment'" class="section">
        <div class="investment-grid">
          <!-- Chart & Stock Info -->
          <div class="main-panel">
            <div class="chart-container" :class="{ 'mobile-chart': isMobile }">
              <!-- Mobile Chart Toggle Button -->
              <button
                v-if="isMobile"
                @click="openMobileChart"
                class="mobile-chart-toggle"
              >
                <font-awesome-icon icon="fa-solid fa-chart-line" />
                <span>{{ $t("stockSimulator.trading.viewChart") }}</span>
                <font-awesome-icon icon="fa-solid fa-external-link-alt" />
              </button>

              <!-- Desktop Chart -->
              <div v-if="!isMobile" class="chart-wrapper">
                <TradingViewChart :symbol="selectedStock" theme="light" />
              </div>

              <!-- Mobile Chart Placeholder -->
              <div v-else class="chart-placeholder">
                <div class="placeholder-content">
                  <font-awesome-icon
                    icon="fa-solid fa-chart-area"
                    class="placeholder-icon"
                  />
                  <h4>{{ selectedStock }} Chart</h4>
                  <p>{{ $t("stockSimulator.trading.tapToViewChart") }}</p>
                </div>
              </div>
            </div>
            <div class="stock-info">
              <BannerCardSimulator :stockCode="selectedStock" />
            </div>
          </div>

          <!-- Trading Panel -->
          <div class="trading-panel">
            <div class="trade-form">
              <h3>{{ $t("stockSimulator.trading.quickTrade") }}</h3>
              <!-- Enhanced Stock Search -->
              <div class="stock-search-wrapper">
                <label class="form-label">{{
                  $t("stockSimulator.trading.stockSymbol")
                }}</label>
                <StockSearchInput
                  v-model="stockSymbol"
                  :placeholder="
                    $t('stockSimulator.trading.stockSymbolPlaceholder')
                  "
                  @stock-selected="handleStockSelection"
                  @search="handleStockSearch"
                />
              </div>
              <input
                v-model="quantity"
                type="number"
                :placeholder="$t('stockSimulator.trading.quantity')"
                class="input"
              />
              <select v-model="action" class="input">
                <option value="buy">
                  {{ $t("stockSimulator.trading.buy") }}
                </option>
                <option value="sell">
                  {{ $t("stockSimulator.trading.sell") }}
                </option>
              </select>
              <div class="form-buttons">
                <button @click="clearForm" class="btn btn-secondary">
                  {{ $t("stockSimulator.trading.clear") }}
                </button>
                <button @click="previewOrder" class="btn btn-primary">
                  {{
                    action === "buy"
                      ? $t("stockSimulator.trading.buy")
                      : $t("stockSimulator.trading.sell")
                  }}
                </button>
              </div>
            </div>

            <!-- Account Summary -->
            <div class="account-summary">
              <h3>{{ $t("stockSimulator.account.summary") }}</h3>
              <div class="summary-grid">
                <div class="stat">
                  <span class="label">{{
                    $t("stockSimulator.account.balance")
                  }}</span>
                  <span class="value">${{ formatNumber(accountBalance) }}</span>
                </div>
                <div class="stat">
                  <span class="label">{{
                    $t("stockSimulator.account.cash")
                  }}</span>
                  <span class="value">${{ formatNumber(cash) }}</span>
                </div>
                <div class="stat">
                  <span class="label">{{
                    $t("stockSimulator.account.stocks")
                  }}</span>
                  <span class="value">${{ formatNumber(stockValue) }}</span>
                </div>
                <div class="stat">
                  <span class="label">{{
                    $t("stockSimulator.account.unrealized")
                  }}</span>
                  <span class="value" :class="signClass(unrealized)">{{
                    formatSigned(unrealized)
                  }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Transactions -->
        <div class="transactions-container">
          <TransactionHistory :key="transactionKey" />
        </div>
      </section>

      <!-- Portfolio Section -->
      <section v-if="activeTab === 'portfolio'" class="section">
        <div class="portfolio-overview">
          <div class="overview-cards">
            <div class="overview-card total">
              <div class="card-title">
                {{ $t("stockSimulator.portfolio.totalPortfolio") }}
              </div>
              <div class="card-value">${{ formatNumber(accountBalance) }}</div>
            </div>
            <div class="overview-card">
              <div class="card-title">
                {{ $t("stockSimulator.account.stocks") }}
              </div>
              <div class="card-value">${{ formatNumber(stockValue) }}</div>
            </div>
            <div class="overview-card">
              <div class="card-title">
                {{ $t("stockSimulator.account.cash") }}
              </div>
              <div class="card-value">${{ formatNumber(cash) }}</div>
            </div>
          </div>
        </div>

        <PortfolioPerformance />

        <div class="holdings-section">
          <h3>{{ $t("stockSimulator.portfolio.holdings") }}</h3>
          <div v-if="loadingAccount" class="loading">
            {{ $t("stockSimulator.portfolio.loading") }}
          </div>
          <div v-else-if="accountError" class="error">{{ accountError }}</div>
          <div v-else-if="userHoldings.length === 0" class="empty">
            {{ $t("stockSimulator.portfolio.noHoldings") }}
          </div>
          <div v-else class="holdings-table-container">
            <table class="holdings-table">
              <thead>
                <tr>
                  <th>{{ $t("stockSimulator.portfolio.table.symbol") }}</th>
                  <th>{{ $t("stockSimulator.portfolio.table.shares") }}</th>
                  <th>
                    {{ $t("stockSimulator.portfolio.table.currentPrice") }}
                  </th>
                  <th>
                    {{ $t("stockSimulator.portfolio.table.marketValue") }}
                  </th>
                  <th>{{ $t("stockSimulator.portfolio.table.gainLoss") }}</th>
                  <th>{{ $t("stockSimulator.portfolio.table.change") }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="holding in userHoldings" :key="holding.symbol">
                  <td class="symbol">{{ holding.symbol }}</td>
                  <td>{{ holding.quantity }}</td>
                  <td>{{ holding.price != null ? "$" + formatNumber(holding.price) : "—" }}</td>
                  <td>{{ holding.value != null ? "$" + formatNumber(holding.value) : "—" }}</td>
                  <td :class="signClass(holding.pnl)">
                    {{ formatSigned(holding.pnl) }}
                  </td>
                  <td :class="signClass(holding.pnlPct)">
                    {{ formatPercentage(holding.pnlPct) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- Filters Section -->
      <section v-if="activeTab === 'filters'" class="section">
        <stockScreener ref="stockScreener" @applyFilter="stockFilterHandler" />
        
        <!-- Pagination Controls (Top) -->
        <div v-if="displayStock.length && totalPages > 1" class="pagination-controls pagination-top">
          <div class="pagination-buttons">
            <button @click="goToPage(1)" :disabled="currentPage === 1" class="pagination-btn">
              <i class="fas fa-angle-double-left"></i> First
            </button>
            <button @click="goToPage(currentPage - 1)" :disabled="currentPage === 1" class="pagination-btn">
              <i class="fas fa-chevron-left"></i> Previous
            </button>
            <button @click="goToPage(currentPage + 1)" :disabled="currentPage === totalPages" class="pagination-btn">
              Next <i class="fas fa-chevron-right"></i>
            </button>
            <button @click="goToPage(totalPages)" :disabled="currentPage === totalPages" class="pagination-btn">
              Last <i class="fas fa-angle-double-right"></i>
            </button>
          </div>
          <div class="pagination-page-info">Page {{ currentPage }} of {{ totalPages }}</div>
        </div>
        
        <div v-if="filterError" class="error" role="alert">{{ filterError }}</div>
        <!-- Stock Results -->
        <div v-if="displayStock.length" class="filtered-results">
          <StockCard
            v-for="stock in displayStock" 
            :key="stock.name || stock.symbol || stock.ticker"
            :stock="stock"
            :last-updated="lastUpdated"
            @select="handleStockSelection"
          />
        </div>

        <!-- Pagination Controls (Bottom) -->
        <div v-if="displayStock.length && totalPages > 1" class="pagination-controls pagination-bottom">
          <div class="pagination-buttons">
            <button @click="goToPage(1)" :disabled="currentPage === 1" class="pagination-btn">
              <i class="fas fa-angle-double-left"></i> First
            </button>
            <button @click="goToPage(currentPage - 1)" :disabled="currentPage === 1" class="pagination-btn">
              <i class="fas fa-chevron-left"></i> Previous
            </button>
            <button @click="goToPage(currentPage + 1)" :disabled="currentPage === totalPages" class="pagination-btn">
              Next <i class="fas fa-chevron-right"></i>
            </button>
            <button @click="goToPage(totalPages)" :disabled="currentPage === totalPages" class="pagination-btn">
              Last <i class="fas fa-angle-double-right"></i>
            </button>
          </div>
          <div class="pagination-page-info">Page {{ currentPage }} of {{ totalPages }}</div>
        </div>
      </section>

      <!-- Quiz Section -->
      <section v-if="activeTab === 'quiz'" class="section">
        <div class="quiz-container">
          <h2>{{ $t("stockSimulator.quiz.title") }}</h2>
          <div class="question-container">
            <p class="question">{{ currentQuestion.text }}</p>
            <div class="options">
              <button
                v-for="(option, index) in currentQuestion.options"
                :key="index"
                @click="pickQuizOption(index)"
                :disabled="quizPicked !== null"
                :class="[
                  'option-btn',
                  {
                    correct: quizPicked !== null && index === currentQuestion.answer,
                    wrong: quizPicked === index && index !== currentQuestion.answer,
                  },
                ]"
              >
                {{ option }}
              </button>
            </div>
            <div v-if="quizPicked !== null" class="quiz-feedback" role="status">
              <strong>{{
                quizPicked === currentQuestion.answer
                  ? $t("stockSimulator.quiz.correct")
                  : $t("stockSimulator.quiz.wrong")
              }}</strong>
              {{ currentQuestion.why }}
              <div class="quiz-footer">
                <span>{{ $t("stockSimulator.quiz.score", { score: quizScore, total: quizAnswered }) }}</span>
                <button class="btn btn-primary" @click="nextQuestion">
                  {{
                    (quizIndex + 1) % quizTotal === 0
                      ? $t("stockSimulator.quiz.restart")
                      : $t("stockSimulator.quiz.next")
                  }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- Mobile Chart Modal -->
    <div
      v-if="showMobileChart"
      class="mobile-chart-modal"
      @click="closeMobileChart"
    >
      <div class="mobile-chart-content" @click.stop>
        <div class="mobile-chart-header">
          <h3>{{ selectedStock }} Chart</h3>
          <div class="chart-controls">
            <button @click="toggleOrientation" class="orientation-btn">
              <font-awesome-icon
                :icon="
                  isLandscape
                    ? 'fa-solid fa-mobile-alt'
                    : 'fa-solid fa-tablet-alt'
                "
              />
              <span>{{ isLandscape ? "Portrait" : "Landscape" }}</span>
            </button>
            <button @click="closeMobileChart" class="close-btn">
              <font-awesome-icon icon="fa-solid fa-times" />
            </button>
          </div>
        </div>
        <div
          class="mobile-chart-body"
          :class="{ 'landscape-mode': isLandscape }"
        >
          <TradingViewChart
            :symbol="selectedStock"
            theme="light"
            :key="chartKey"
          />
        </div>
      </div>
    </div>

    <!-- Modals -->
    <PreviewOrderModal
      v-if="showModal"
      :stockSymbol="stockSymbol"
      :quantity="quantity"
      :estimatedPrice="estimatedPrice"
      :remainingBalance="
        calculateRemainingBalance(action, estimatedPrice, quantity)
      "
      :isSubmittingOrder="isSubmittingOrder"
      @close="showModal = false"
      @clear-order="clearForm"
      @submit-order="submitOrder(action)"
    />



    <!-- Smart Assistant -->
    <div class="assistant-container" v-if="showAssistant">
      <div class="assistant-bubble" @click="toggleAssistant">
        <img
          src="@/assets/finbud_logo.png"
          alt="Assistant"
          class="assistant-avatar"
        />
        <div v-if="showAssistantMessage" class="assistant-message" role="status">
          {{ assistantMessage }}
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import {
  faChartLine,
  faBriefcase,
  faFilter,
  faGraduationCap,
} from "@fortawesome/free-solid-svg-icons";
import { library } from "@fortawesome/fontawesome-svg-core";
import api from "@/utils/api";
import { toast } from "vue3-toastify";
import "vue3-toastify/dist/index.css";

import BannerCardSimulator from "@/components/BannerCardSimulator.vue";
import TransactionHistory from "@/components/FinInvest/StockSimulatorPage/TransactionHistory.vue";
import PortfolioPerformance from "@/components/FinInvest/StockSimulatorPage/PortfolioPerformance.vue";
import stockScreener from "@/components/Stock/StockScreener.vue";
import StockCard from "@/components/Stock/StockCard.vue";
import PreviewOrderModal from "@/components/FinInvest/StockSimulatorPage/PreviewOrderModal.vue";
import StockSearchInput from "@/components/FinInvest/StockSimulatorPage/StockSearchInput.vue";
import TradingViewChart from "@/components/TradingViewChart.vue";
import { summarize, checkOrder, assistantNote, plainSymbol } from "./simulator/portfolio";
import { QUIZ, quizQuestion } from "./simulator/quizBank";

library.add(faChartLine, faBriefcase, faFilter, faGraduationCap);

// Paper trading against the server: the account, holdings and fill prices all
// come from the backend (/trading/portfolio, /market/stock-price,
// /trading/execute-order). Nothing on this page is made up when a call fails;
// it says so instead.
export default {
  name: "StockSimulatorPage",
  components: {
    FontAwesomeIcon,
    BannerCardSimulator,
    TransactionHistory,
    PortfolioPerformance,
    stockScreener,
    StockCard,
    PreviewOrderModal,
    StockSearchInput,
    TradingViewChart,
  },
  data() {
    return {
      activeTab: "investment",
      selectedStock: "NASDAQ:AAPL", // TradingView format, for the chart
      stockSymbol: "",
      quantity: 1,
      action: "buy",
      showModal: false,
      estimatedPrice: 0,
      isSubmittingOrder: false,
      account: null, // summarize(snapshot)
      loadingAccount: true,
      accountError: null,
      transactionKey: 0,
      displayStock: [],
      filterError: null,
      lastUpdated: null,
      currentPage: 1,
      totalPages: 1,
      totalCount: 0,
      quizIndex: 0,
      quizPicked: null,
      quizScore: 0,
      quizAnswered: 0,
      showAssistant: true,
      showAssistantMessage: false,
      tabs: [
        { key: "investment", label: "Investment", icon: "fa-solid fa-chart-line" },
        { key: "portfolio", label: "Portfolio", icon: "fa-solid fa-briefcase" },
        { key: "filters", label: "Filters", icon: "fa-solid fa-filter" },
        { key: "quiz", label: "Quiz", icon: "fa-solid fa-graduation-cap" },
      ],
      isMobile: false,
      showMobileChart: false,
      isLandscape: true,
      chartKey: 0,
    };
  },
  computed: {
    cash() {
      return this.account?.cash ?? 0;
    },
    stockValue() {
      return this.account?.stockValue ?? 0;
    },
    accountBalance() {
      return this.account?.total ?? 0;
    },
    unrealized() {
      return this.account?.unrealized ?? 0;
    },
    userHoldings() {
      return this.account?.holdings ?? [];
    },
    lang() {
      return String(this.$i18n?.locale || "en").startsWith("vi") ? "vi" : "en";
    },
    assistantMessage() {
      if (this.accountError) return this.accountError;
      return assistantNote(this.account, this.lang);
    },
    currentQuestion() {
      return quizQuestion(this.quizIndex, this.lang);
    },
    quizTotal() {
      return QUIZ.length;
    },
  },
  async mounted() {
    // Orders started from the chat (#buy AAPL 2) arrive on the event bus.
    if (this.$eventBus) {
      this.$eventBus.$on("stock-buy-request", this.handleStockBuyRequest);
      this.$eventBus.$on("stock-sell-request", this.handleStockSellRequest);
    }
    this.checkMobile();
    window.addEventListener("resize", this.checkMobile);
    await this.fetchFinancialData();
  },
  beforeUnmount() {
    if (this.$eventBus) {
      this.$eventBus.$off("stock-buy-request", this.handleStockBuyRequest);
      this.$eventBus.$off("stock-sell-request", this.handleStockSellRequest);
    }
    window.removeEventListener("resize", this.checkMobile);
  },
  methods: {
    async fetchFinancialData() {
      this.loadingAccount = true;
      this.accountError = null;
      try {
        const { data } = await api.get("/trading/portfolio");
        this.account = summarize(data);
      } catch (error) {
        console.error("Error loading the portfolio:", error.message);
        this.accountError = this.$t("stockSimulator.portfolio.error");
      } finally {
        this.loadingAccount = false;
      }
    },
    formatNumber(value) {
      return new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value || 0);
    },
    formatSigned(value) {
      if (value == null) return "—";
      return `${value >= 0 ? "+" : "-"}$${this.formatNumber(Math.abs(value))}`;
    },
    formatPercentage(value) {
      if (value == null) return "—";
      return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
    },
    signClass(value) {
      if (value == null) return "";
      return value >= 0 ? "positive" : "negative";
    },
    clearForm() {
      this.stockSymbol = "";
      this.quantity = 1;
      this.estimatedPrice = 0;
      this.action = "buy";
      this.showModal = false;
    },
    notifyError(text) {
      toast.error(`${this.$t("stockSimulator.notifications.orderError")}: ${text}`);
    },
    /** Validates the form, gets the server's current price, and opens the confirmation. */
    async previewOrder() {
      const order = checkOrder({ symbol: this.stockSymbol, quantity: this.quantity });
      if (!order.ok) return this.notifyError(this.$t("stockSimulator.trading.invalidOrder"));
      this.stockSymbol = order.symbol;
      this.quantity = order.quantity;
      try {
        const { data } = await api.get(`/market/stock-price/${encodeURIComponent(order.symbol)}`);
        if (!(data?.price > 0)) throw new Error("no price");
        this.estimatedPrice = data.price;
        this.showModal = true;
      } catch {
        this.notifyError(this.$t("stockSimulator.trading.noPrice", { symbol: order.symbol }));
      }
    },
    async submitOrder(action) {
      // Read the order before the form is cleared, so the message names it.
      const symbol = this.stockSymbol;
      const quantity = this.quantity;
      this.isSubmittingOrder = true;
      try {
        // The server prices the fill itself; the preview price is only shown.
        const { data } = await api.post("/trading/execute-order", { symbol, quantity, action, price: this.estimatedPrice });
        if (!data?.success) throw new Error(data?.message || "Order execution failed");
        this.clearForm();
        this.transactionKey += 1;
        await this.fetchFinancialData();
        toast.success(this.$t(`stockSimulator.notifications.${action}Success`, { quantity, symbol }));
      } catch (error) {
        const body = error?.response?.data;
        this.notifyError(body?.message || body?.error?.message || this.$t("stockSimulator.notifications.networkError"));
      } finally {
        this.isSubmittingOrder = false;
      }
    },
    calculateRemainingBalance(action, price, quantity) {
      const total = price * quantity;
      return action === "buy" ? this.cash - total : this.cash + total;
    },
    async stockFilterHandler(filterData) {
      this.displayStock = [];
      this.filterError = null;
      if (filterData?.results) {
        this.displayStock = filterData.results;
        this.lastUpdated = filterData.lastUpdated || Date.now();
        this.currentPage = filterData.currentPage || 1;
        this.totalPages = filterData.totalPages || 1;
        this.totalCount = filterData.totalCount || filterData.results.length;
        return;
      }
      try {
        const { data } = await api.post("/market/filter-stocks", { filters: filterData?.filters || filterData });
        this.displayStock = data?.stocks || [];
      } catch (error) {
        console.error("Error filtering stocks:", error.message);
        this.filterError = "The screener is unavailable right now.";
      }
      this.lastUpdated = Date.now();
      this.currentPage = 1;
      this.totalPages = 1;
      this.totalCount = this.displayStock.length;
    },
    goToPage(page) {
      if (page < 1 || page > this.totalPages || page === this.currentPage) return;
      this.$refs.stockScreener?.loadPage?.(page);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    /** From the search box or a screener card: trade this stock. */
    handleStockSelection(stock) {
      const symbol = plainSymbol(stock?.symbol || stock?.ticker || stock?.name);
      if (!symbol) return;
      this.stockSymbol = symbol;
      this.selectedStock = stock?.symbol && String(stock.symbol).includes(":") ? stock.symbol : symbol;
      this.activeTab = "investment";
    },
    pickQuizOption(index) {
      if (this.quizPicked !== null) return;
      this.quizPicked = index;
      this.quizAnswered += 1;
      if (index === this.currentQuestion.answer) this.quizScore += 1;
    },
    nextQuestion() {
      this.quizPicked = null;
      this.quizIndex += 1;
      if (this.quizIndex % QUIZ.length === 0) {
        this.quizScore = 0;
        this.quizAnswered = 0;
      }
    },
    toggleAssistant() {
      this.showAssistantMessage = !this.showAssistantMessage;
    },
    handleStockBuyRequest(data) {
      this.stockSymbol = data.symbol;
      this.quantity = data.quantity;
      this.action = data.action === "sell" ? "sell" : "buy";
      this.previewOrder();
    },
    handleStockSellRequest(data) {
      this.stockSymbol = data.symbol;
      this.quantity = data.quantity;
      this.action = "sell";
      this.previewOrder();
    },
    checkMobile() {
      this.isMobile = window.innerWidth <= 768;
    },
    openMobileChart() {
      this.showMobileChart = true;
    },
    closeMobileChart() {
      this.showMobileChart = false;
    },
    toggleOrientation() {
      this.isLandscape = !this.isLandscape;
      this.chartKey += 1;
    },
  },
};
</script>

<style scoped>
.stock-simulator {
  min-height: 100vh;
  background: transparent;
  padding: 1rem;
  width: 100%;
  max-width: 100%;
}

/* Header */
.simulator-header {
  background: white;
  border-radius: 16px;
  padding: 1.5rem;
  margin-bottom: 2rem;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.simulator-hero {
  margin-bottom: 1rem;
}

.simulator-page-title {
  font-size: clamp(1.5rem, 3vw, 2rem);
  font-weight: 700;
  color: var(--fin-speak-heading, #1a1d26);
  margin-bottom: 0.35rem;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.tab-nav {
  display: flex;
  gap: 0.5rem;
  background: #f8fafc;
  border-radius: 12px;
  padding: 0.5rem;
}

.tab-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1.25rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #64748b;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.tab-btn:hover {
  background: #e2e8f0;
  color: #374151;
}

.tab-btn.active {
  background: var(--agent-button-bg-color, #A78BFA);
  color: white;
}

/* Content */
.simulator-content {
  max-width: 1400px;
  margin: 0 auto;
}

.section {
  animation: fadeIn 0.3s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Investment Grid */
.investment-grid {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 2rem;
  margin-bottom: 2rem;
}

.main-panel {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.chart-container,
.stock-info,
.trading-panel,
.transactions-container,
.performance-container {
  background: white;
  border-radius: 16px;
  padding: 1.5rem;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
}

.trading-panel {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

/* Forms */
.trade-form h3,
.account-summary h3 {
  font-size: 1.25rem;
  font-weight: 600;
  color: #1a1a1a;
  margin-bottom: 1rem;
}

.trade-form {
  background: white;
  border-radius: 16px;
  padding: 2rem;
  margin-bottom: 2rem;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);
}

.stock-search-wrapper {
  margin-bottom: 1rem;
}

.form-label {
  display: block;
  font-weight: 600;
  color: #374151;
  margin-bottom: 0.5rem;
  font-size: 0.875rem;
}

.trade-form h3 {
  color: #1f2937;
  margin-bottom: 1.5rem;
  font-weight: 600;
}

.input {
  padding: 0.75rem;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  font-size: 0.95rem;
  transition: border-color 0.2s ease;
}

.input:focus {
  outline: none;
  border-color: #000000;
  box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.1);
}

.form-buttons {
  display: flex;
  gap: 0.75rem;
  margin-top: 1rem;
}

.btn {
  padding: 0.75rem 1rem;
  border: none;
  border-radius: 8px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
  flex: 1;
}

.btn-primary {
  background: var(--agent-button-bg-color, #A78BFA);
  color: white;
}

.btn-primary:hover {
  background: #333333;
  transform: translateY(-1px);
}

.btn-secondary {
  background: #6b7280;
  color: white;
}

.btn-secondary:hover {
  background: #4b5563;
}

/* Account Summary */
.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 1rem;
}

.stat {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem;
  background: #f8fafc;
  border-radius: 8px;
}

.stat .label {
  font-weight: 500;
  color: #64748b;
}

.stat .value {
  font-weight: 600;
  color: #1a1a1a;
}

.positive {
  color: #10b981;
}

.negative {
  color: #ef4444;
}

/* Portfolio */
.portfolio-overview {
  margin-bottom: 2rem;
}

.overview-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 1.5rem;
  margin-bottom: 2rem;
}

.overview-card {
  background: white;
  border-radius: 16px;
  padding: 1.5rem;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
  border: 1px solid #e2e8f0;
}

.overview-card.total {
  background: linear-gradient(135deg, var(--agent-button-bg-color, #A78BFA) 0%, #8B5CF6 100%);
  color: white;
}

.card-title {
  font-size: 0.9rem;
  font-weight: 500;
  opacity: 0.8;
  margin-bottom: 0.5rem;
}

.card-value {
  font-size: 1.75rem;
  font-weight: 700;
}

/* Holdings Table */
.holdings-section {
  background: white;
  border-radius: 16px;
  padding: 1.5rem;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
}

.holdings-table-container {
  overflow-x: auto;
}

.holdings-table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 1rem;
}

.holdings-table th,
.holdings-table td {
  padding: 1rem;
  text-align: left;
  border-bottom: 1px solid #e2e8f0;
}

.holdings-table th {
  background: #f8fafc;
  font-weight: 600;
  color: #374151;
}

.holdings-table tr:hover td {
  background: #f8fafc;
}

.symbol {
  font-weight: 600;
  color: #000000;
}

/* Quiz */
.quiz-container {
  background: white;
  border-radius: 16px;
  padding: 2rem;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
}

.question {
  font-size: 1.1rem;
  margin-bottom: 1.5rem;
  color: #374151;
}

.options {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.option-btn.correct {
  border-color: #10b981;
  background: #ecfdf5;
}

.option-btn.wrong {
  border-color: #ef4444;
  background: #fef2f2;
}

.option-btn:disabled {
  cursor: default;
}

.quiz-feedback {
  margin-top: 16px;
  line-height: 1.5;
}

.quiz-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 12px;
  gap: 12px;
}

.option-btn {
  padding: 1rem;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: white;
  text-align: left;
  cursor: pointer;
  transition: all 0.2s ease;
}

.option-btn:hover {
  border-color: #000000;
  background: #f8fafc;
}

/* Filtered Results - Responsive Grid Layout */
.filtered-results {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 1.5rem;
  margin-top: 2rem;
  padding: 1rem 0;
}

/* Responsive breakpoints for optimal card density */
@media (min-width: 1400px) {
  .filtered-results {
    grid-template-columns: repeat(3, 1fr);
    gap: 1.5rem;
  }
}

@media (min-width: 900px) and (max-width: 1399px) {
  .filtered-results {
    grid-template-columns: repeat(2, 1fr);
    gap: 1.25rem;
  }
}

@media (max-width: 899px) {
  .filtered-results {
    grid-template-columns: 1fr;
    gap: 1rem;
  }
}

/* Pagination Controls */
.pagination-controls {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.5rem;
  background: rgba(0,0,0,.05);
  border-radius: 12px;
  margin-top: 2rem;
  border: 1px solid rgba(0,0,0,.1);
}

.pagination-top {
  margin-top: 1rem;
  margin-bottom: 0;
}

.pagination-bottom {
  margin-top: 2rem;
  margin-bottom: 0;
}

.pagination-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
  color: #1f2937;
}

.pagination-info .results-info {
  font-size: 0.9rem;
  color: #6b7280;
}

.pagination-buttons {
  display: flex;
  gap: 1rem;
  justify-content: center;
}

.pagination-page-info {
  margin-top: .5rem;
  text-align: center;
  font-weight: 700;
  color: #1f2937;
}

.pagination-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1.5rem;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s;
  background: linear-gradient(135deg, #000 0%, #333 100%);
  color: #fff;
}

.pagination-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0,0,0,.3);
}

.pagination-btn:disabled {
  background: #9ca3af;
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
  opacity: 0.5;
}

/* Loading & Error States */
.loading,
.error,
.empty {
  text-align: center;
  padding: 2rem;
  color: #64748b;
  font-size: 1.1rem;
}

.error {
  color: #ef4444;
}

/* Assistant */
.assistant-container {
  position: fixed;
  bottom: 2rem;
  right: 2rem;
  z-index: 1000;
}

.assistant-bubble {
  display: flex;
  align-items: flex-end;
  gap: 1rem;
  cursor: pointer;
}

.assistant-avatar {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.15);
  transition: transform 0.2s ease;
}

.assistant-avatar:hover {
  transform: scale(1.1);
}

.assistant-message {
  background: white;
  border-radius: 16px 16px 4px 16px;
  padding: 1rem;
  max-width: 300px;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);
  position: relative;
  margin-bottom: 10px;
}

.typing-dots {
  display: flex;
  gap: 4px;
}

.typing-dots span {
  width: 8px;
  height: 8px;
  background: var(--agent-button-bg-color, #A78BFA);
  border-radius: 50%;
  animation: bounce 1.4s infinite ease-in-out;
}

.typing-dots span:nth-child(1) {
  animation-delay: -0.32s;
}
.typing-dots span:nth-child(2) {
  animation-delay: -0.16s;
}
.typing-dots span:nth-child(3) {
  animation-delay: 0s;
}

@keyframes bounce {
  0%,
  80%,
  100% {
    transform: scale(0);
  }
  40% {
    transform: scale(1);
  }
}

/* Responsive */
@media (max-width: 1200px) {
  .investment-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 1024px) {
  .simulator-content {
    padding: 0 1rem;
  }

  .investment-grid {
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }

  .summary-grid {
    grid-template-columns: 1fr;
  }

  .overview-cards {
    grid-template-columns: repeat(2, 1fr);
    gap: 1rem;
  }
}

@media (max-width: 768px) {
  .stock-simulator {
    padding: 0.5rem;
  }

  .simulator-header {
    padding: 1rem;
    margin-bottom: 1rem;
  }

  .simulator-page-title {
    font-size: 1.5rem;
    flex-direction: column;
    text-align: center;
    gap: 0.5rem;
  }

  .tab-nav {
    gap: 0.25rem;
    padding: 0.25rem;
  }

  .tab-btn {
    padding: 0.5rem 0.75rem;
    font-size: 0.875rem;
  }

  .tab-btn span {
    display: none;
  }

  .tab-btn i {
    font-size: 1.1rem;
  }

  /* Mobile Investment Grid - Single Column */
  .investment-grid {
    display: block; /* Use block for simpler stacking */
  }

  .main-panel,
  .trading-panel {
    width: 100%;
    margin-bottom: 1rem; /* Replaces gap */
  }

  .main-panel {
    display: block;
    order: 0; /* Reset order */
  }

  .trading-panel {
    order: 0; /* Reset order */
  }

  .chart-container,
  .stock-info {
    margin-bottom: 1rem;
  }

  .form-buttons {
    flex-direction: column;
    gap: 0.5rem;
  }

  .overview-cards {
    grid-template-columns: 1fr;
    gap: 1rem;
  }

  .overview-card {
    padding: 1rem;
  }

  .filtered-results {
    grid-template-columns: 1fr;
    gap: 1rem;
  }

  .assistant-container {
    bottom: 1rem;
    right: 1rem;
  }

  .assistant-message {
    max-width: calc(100vw - 6rem);
    font-size: 0.875rem;
  }

  .trade-form {
    padding: 1rem;
    margin-bottom: 1rem;
  }

  /* Ensure trading form is accessible on mobile */
  .trade-form h3 {
    font-size: 1.125rem;
    margin-bottom: 1rem;
  }

  .input {
    width: 100%;
    margin-bottom: 0.75rem;
    font-size: 16px; /* Prevent iOS zoom */
    min-height: 44px; /* Touch-friendly */
  }

  .btn {
    min-height: 44px;
    width: 100%;
    font-size: 1rem;
  }
}

@media (max-width: 480px) {
  .stock-simulator {
    padding: 0.25rem;
  }

  .simulator-header {
    padding: 0.75rem;
    border-radius: 12px;
  }

  .simulator-page-title {
    font-size: 1.25rem;
  }

  .tab-nav {
    overflow-x: auto;
    padding: 0.25rem;
    gap: 0.125rem;
  }

  .tab-btn {
    padding: 0.5rem;
    min-width: 44px;
    white-space: nowrap;
  }

  .chart-container,
  .stock-info,
  .trading-panel,
  .transactions-container,
  .performance-container {
    padding: 0.75rem;
    border-radius: 12px;
  }

  .input {
    padding: 0.625rem;
    font-size: 16px; /* Prevent zoom on iOS */
  }

  .btn {
    padding: 0.75rem;
    font-size: 0.875rem;
  }

  .overview-card {
    padding: 0.75rem;
  }

  .assistant-avatar {
    width: 50px;
    height: 50px;
  }

  .assistant-message {
    max-width: calc(100vw - 4rem);
    padding: 0.75rem;
    font-size: 0.8rem;
  }
}

.control-btn {
  background: var(--agent-button-bg-color, #A78BFA);
  color: white;
  border: none;
  padding: 0.75rem 1.5rem;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.3s ease;
}

.trade-btn {
  background: var(--agent-button-bg-color, #A78BFA);
  color: white;
  border: none;
  padding: 0.75rem 1.5rem;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.3s ease;
}

.action-btn {
  background: linear-gradient(135deg, var(--agent-button-bg-color, #A78BFA) 0%, #8B5CF6 100%);
  color: white;
  border: none;
  padding: 0.75rem 1.5rem;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.3s ease;
}

.tutorial-btn {
  background: var(--agent-button-bg-color, #A78BFA);
  color: white;
  border: none;
  padding: 0.75rem 1.5rem;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.3s ease;
}

/* Dark mode — page background from .fin-speak-page */
.dark-mode .stock-simulator {
  background: transparent;
}

.dark-mode .simulator-header,
.dark-mode .chart-container,
.dark-mode .stock-info,
.dark-mode .trading-panel,
.dark-mode .transactions-container,
.dark-mode .performance-container {
  background: #2d3748;
  border: 1px solid #4a5568;
}

.dark-mode .simulator-page-title {
  color: #e2e8f0;
}

.dark-mode .tab-nav {
  background: #4a5568;
}

.dark-mode .tab-btn {
  color: #a0aec0;
}

.dark-mode .tab-btn:hover {
  background: #718096;
  color: #e2e8f0;
}

.dark-mode .tab-btn.active {
  background: #ffffff;
  color: #000000;
}

/* Enhanced Responsive Design */
@media (max-width: 1400px) {
  .simulator-content {
    max-width: 1200px;
    padding: 0 1.5rem;
  }

  .investment-grid {
    grid-template-columns: 1.8fr 1fr;
    gap: 1.5rem;
  }

  .overview-cards {
    grid-template-columns: repeat(2, 1fr);
    gap: 1rem;
  }
}

@media (max-width: 1200px) {
  .stock-simulator {
    padding: 0.75rem;
  }

  .simulator-header {
    padding: 1.25rem;
    margin-bottom: 1.5rem;
  }

  .simulator-page-title {
    font-size: 1.75rem;
    margin-bottom: 1.25rem;
  }

  .tab-nav {
    gap: 0.375rem;
    padding: 0.375rem;
  }

  .tab-btn {
    padding: 0.625rem 1rem;
    font-size: 0.9rem;
  }

  .investment-grid {
    grid-template-columns: 1fr;
    gap: 1.25rem;
  }

  .chart-container,
  .stock-info,
  .trading-panel,
  .transactions-container,
  .performance-container {
    padding: 1.25rem;
  }

  .overview-cards {
    grid-template-columns: 1fr;
    gap: 1rem;
  }

  .filtered-results {
    grid-template-columns: 1fr;
    gap: 1rem;
  }
}

@media (max-width: 1024px) {
  .simulator-content {
    padding: 0 1rem;
  }

  .investment-grid {
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }

  .summary-grid {
    grid-template-columns: 1fr;
  }

  .overview-cards {
    grid-template-columns: repeat(2, 1fr);
    gap: 1rem;
  }

  .trade-form {
    padding: 1.5rem;
  }

  .form-buttons {
    gap: 0.5rem;
  }
}

@media (max-width: 968px) {
  .simulator-header {
    padding: 1rem;
  }

  .simulator-page-title {
    font-size: 1.5rem;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.75rem;
  }

  .tab-nav {
    justify-content: center;
    gap: 0.25rem;
    padding: 0.25rem;
  }

  .tab-btn {
    padding: 0.5rem 0.875rem;
    font-size: 0.875rem;
  }

  .main-panel {
    gap: 1.25rem;
  }

  .trading-panel {
    gap: 1.25rem;
  }

  .overview-cards {
    grid-template-columns: 1fr;
    gap: 0.875rem;
  }

  .overview-card {
    padding: 1.25rem;
  }

  .card-title {
    font-size: 0.9rem;
  }

  .card-value {
    font-size: 1.5rem;
  }
}

/* Enhanced Mobile Chart and Responsive Design */
.mobile-chart-toggle {
  width: 100%;
  height: 200px;
  background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
  border: 2px dashed #cbd5e0;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  cursor: pointer;
  transition: all 0.3s ease;
  color: #4a5568;
  font-weight: 600;
  margin: 0;
  padding: 1rem;
}

.mobile-chart-toggle:hover {
  background: linear-gradient(135deg, #edf2f7 0%, #e2e8f0 100%);
  border-color: #a0aec0;
  transform: translateY(-2px);
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);
}

.mobile-chart-toggle svg:first-child {
  font-size: 2rem;
  color: #3182ce;
}

.mobile-chart-toggle svg:last-child {
  font-size: 0.875rem;
  margin-left: 0.5rem;
}

.chart-placeholder {
  width: 100%;
  height: 200px;
  background: linear-gradient(135deg, #f7fafc 0%, #edf2f7 100%);
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #e2e8f0;
}

.placeholder-content {
  text-align: center;
  color: #718096;
}

.placeholder-icon {
  font-size: 3rem;
  color: #cbd5e0;
  margin-bottom: 1rem;
}

.placeholder-content h4 {
  margin: 0.5rem 0;
  color: #4a5568;
  font-weight: 600;
}

.placeholder-content p {
  margin: 0;
  font-size: 0.875rem;
  color: #a0aec0;
}

/* Mobile Chart Modal */
.mobile-chart-modal {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
  padding: 1rem;
}

.mobile-chart-content {
  background: white;
  border-radius: 16px;
  width: 100%;
  max-width: 100%;
  max-height: 90%;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
}

.mobile-chart-header {
  padding: 1rem 1.5rem;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #f8fafc;
}

.mobile-chart-header h3 {
  margin: 0;
  color: #2d3748;
  font-weight: 600;
}

.chart-controls {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

.orientation-btn,
.close-btn {
  padding: 0.5rem 1rem;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: white;
  color: #4a5568;
  cursor: pointer;
  transition: all 0.2s ease;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  font-weight: 500;
}

.orientation-btn:hover,
.close-btn:hover {
  background: #edf2f7;
  border-color: #cbd5e0;
}

.close-btn {
  color: #e53e3e;
  border-color: #fed7d7;
}

.close-btn:hover {
  background: #fed7d7;
  border-color: #feb2b2;
}

.mobile-chart-body {
  padding: 1rem;
  height: 400px;
  transition: all 0.3s ease;
}

.mobile-chart-body.landscape-mode {
  height: calc(100vh - 120px);
  width: 100%;
  padding: 0.5rem;
}

/* Landscape mode specific styles */
@media screen and (orientation: landscape) and (max-height: 500px) {
  .mobile-chart-modal {
    padding: 0.25rem;
  }

  .mobile-chart-content {
    max-height: 98%;
    border-radius: 8px;
  }

  .mobile-chart-header {
    padding: 0.5rem 1rem;
  }

  .mobile-chart-header h3 {
    font-size: 1rem;
  }

  .mobile-chart-body {
    height: calc(100vh - 80px);
    padding: 0.25rem;
  }

  .mobile-chart-body.landscape-mode {
    height: calc(100vh - 80px);
  }
}

/* Chart wrapper for proper sizing */
.chart-wrapper {
  width: 100%;
  height: 100%;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid #e2e8f0;
}

@media (max-width: 1024px) {
  .chart-wrapper {
    height: 350px;
  }
}

@media (max-width: 968px) {
  .chart-container.mobile-chart {
    min-height: 200px;
  }

  .mobile-chart-toggle {
    height: 180px;
  }

  .chart-placeholder {
    height: 180px;
  }

  .mobile-chart-modal {
    padding: 0.5rem;
  }

  .mobile-chart-content {
    max-height: 95%;
    border-radius: 12px;
  }

  .mobile-chart-header {
    padding: 0.75rem 1rem;
  }

  .mobile-chart-header h3 {
    font-size: 1.1rem;
  }

  .orientation-btn,
  .close-btn {
    padding: 0.375rem 0.75rem;
    font-size: 0.8rem;
  }

  .mobile-chart-body {
    padding: 0.75rem;
    height: 350px;
  }

  .mobile-chart-body.landscape-mode {
    height: 250px;
  }
}

@media (max-width: 768px) {
  .stock-simulator {
    padding: 0.5rem;
    background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
  }

  .simulator-header {
    padding: 1rem;
    margin-bottom: 1rem;
    border-radius: 12px;
  }

  .simulator-page-title {
    font-size: 1.5rem;
    flex-direction: column;
    text-align: center;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  .simulator-page-title svg {
    font-size: 1.5rem;
  }

  .tab-nav {
    gap: 0.25rem;
    padding: 0.25rem;
    overflow-x: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .tab-nav::-webkit-scrollbar {
    display: none;
  }

  .tab-btn {
    padding: 0.5rem 0.75rem;
    font-size: 0.875rem;
    min-width: 60px;
    flex-shrink: 0;
  }

  .tab-btn span {
    display: none;
  }

  .tab-btn i {
    font-size: 1.1rem;
  }

  .simulator-content {
    max-width: 100%;
    padding: 0;
  }

  .investment-grid {
    grid-template-columns: 1fr;
    gap: 1rem;
  }

  .main-panel {
    gap: 1rem;
  }

  .chart-container,
  .stock-info,
  .trading-panel,
  .transactions-container,
  .performance-container {
    padding: 1rem;
    border-radius: 12px;
  }

  /* Mobile chart specific styles */
  .mobile-chart-toggle {
    height: 160px;
    font-size: 0.9rem;
  }

  .chart-placeholder {
    height: 160px;
  }

  .placeholder-icon {
    font-size: 2.5rem;
  }

  .mobile-chart-modal {
    padding: 0.25rem;
  }

  .mobile-chart-header {
    padding: 0.5rem 0.75rem;
    flex-direction: column;
    gap: 0.5rem;
    text-align: center;
  }

  .chart-controls {
    justify-content: center;
    width: 100%;
  }

  .orientation-btn,
  .close-btn {
    flex: 1;
    justify-content: center;
    max-width: 120px;
  }

  .mobile-chart-body {
    padding: 0.5rem;
    height: 300px;
  }

  .mobile-chart-body.landscape-mode {
    height: 220px;
  }
}

.trading-panel {
  gap: 1rem;
}

.trade-form {
  padding: 1rem;
  margin-bottom: 1rem;
}

.trade-form h3 {
  font-size: 1.125rem;
  margin-bottom: 1rem;
}

.stock-search-wrapper {
  margin-bottom: 0.75rem;
}

.form-label {
  font-size: 0.8rem;
  margin-bottom: 0.375rem;
}

.input {
  padding: 0.75rem;
  font-size: 16px; /* Prevent iOS zoom */
  border-radius: 8px;
  min-height: 44px; /* Touch target minimum */
}

.form-buttons {
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 1rem;
}

.btn {
  min-height: 44px;
  font-size: 1rem;
  border-radius: 8px;
}

.summary-grid {
  grid-template-columns: 1fr;
  gap: 0.75rem;
}

.summary-item {
  padding: 1rem;
  min-height: auto;
}

.summary-label {
  font-size: 0.8rem;
}

.summary-value {
  font-size: 1.25rem;
}

.overview-cards {
  grid-template-columns: 1fr;
  gap: 1rem;
}

.overview-card {
  padding: 1rem;
  min-height: auto;
  background: white;
  border-radius: 12px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
}

.overview-card.total {
  background: linear-gradient(135deg, var(--agent-button-bg-color, #A78BFA), #8B5CF6);
  color: white;
}

.card-title {
  font-size: 0.875rem;
  color: inherit;
  margin-bottom: 0.5rem;
}

.card-value {
  font-size: 1.5rem;
  font-weight: 700;
  color: inherit;
}

.filtered-results {
  grid-template-columns: 1fr;
  gap: 1rem;
}

.assistant-container {
  bottom: 1rem;
  right: 1rem;
  z-index: 1000;
}

.assistant-toggle {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--agent-button-bg-color, #A78BFA);
  color: white;
  border: none;
  font-size: 1.25rem;
  cursor: pointer;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
  transition: all 0.3s ease;
}

.assistant-toggle:hover {
  transform: scale(1.05);
}

.assistant-message {
  max-width: calc(100vw - 6rem);
  font-size: 0.875rem;
  background: white;
  border-radius: 12px;
  padding: 1rem;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  margin-bottom: 1rem;
  line-height: 1.4;
}

/* Scrollable table for mobile */
.table-container {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

.table-container table {
  min-width: 600px;
}

/* Mobile-friendly chart container */
.chart-container {
  position: relative;
  min-height: 300px;
  overflow: hidden;
  background: white;
  border-radius: 12px;
  border: 1px solid #e2e8f0;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  box-sizing: border-box;
}

.chart-container.mobile-chart {
  background: linear-gradient(135deg, #f8fafc 0%, #ffffff 100%);
  border: 2px solid #e2e8f0;
  min-height: 200px;
}

/* Touch-friendly elements */
button,
.btn,
.tab-btn,
.input,
select {
  -webkit-tap-highlight-color: rgba(0, 0, 0, 0.1);
}

@media (max-width: 640px) {
  .stock-simulator {
    padding: 0.25rem;
  }

  .simulator-header {
    padding: 0.875rem;
    margin-bottom: 0.875rem;
  }

  .simulator-page-title {
    font-size: 1.375rem;
  }

  .tab-btn {
    padding: 0.375rem 0.5rem;
    min-width: 50px;
  }

  .chart-container,
  .stock-info,
  .trading-panel,
  .transactions-container,
  .performance-container {
    padding: 0.875rem;
  }

  .trade-form {
    padding: 0.875rem;
  }

  .trade-form h3 {
    font-size: 1rem;
  }

  .input {
    padding: 0.625rem;
  }

  .btn {
    padding: 0.625rem 1rem;
    font-size: 0.9rem;
  }

  .overview-card {
    padding: 0.875rem;
  }

  .card-value {
    font-size: 1.375rem;
  }

  .assistant-toggle {
    width: 50px;
    height: 50px;
    font-size: 1.125rem;
  }

  .assistant-message {
    font-size: 0.8rem;
    padding: 0.875rem;
  }
}

@media (max-width: 480px) {
  .stock-simulator {
    padding: 0.125rem;
  }

  .simulator-header {
    padding: 0.75rem;
    margin-bottom: 0.75rem;
  }

  .simulator-page-title {
    font-size: 1.25rem;
  }

  .tab-nav {
    padding: 0.125rem;
  }

  .tab-btn {
    padding: 0.25rem 0.375rem;
    min-width: 44px;
  }

  .tab-btn i {
    font-size: 1rem;
  }

  .chart-container,
  .stock-info,
  .trading-panel,
  .transactions-container,
  .performance-container {
    padding: 0.75rem;
  }

  .trade-form {
    padding: 0.75rem;
  }

  .input {
    padding: 0.5rem;
  }

  .btn {
    padding: 0.5rem 0.875rem;
    font-size: 0.875rem;
  }

  .overview-card {
    padding: 0.75rem;
  }

  .card-title {
    font-size: 0.8rem;
  }

  .card-value {
    font-size: 1.25rem;
  }

  .assistant-container {
    bottom: 0.75rem;
    right: 0.75rem;
  }

  .assistant-toggle {
    width: 44px;
    height: 44px;
    font-size: 1rem;
  }

  .assistant-message {
    max-width: calc(100vw - 4rem);
    font-size: 0.75rem;
    padding: 0.75rem;
  }

  .chart-container {
    min-height: 250px;
  }
}

@media (max-width: 320px) {
  .simulator-header {
    padding: 0.5rem;
  }

  .simulator-page-title {
    font-size: 1.125rem;
  }

  .tab-btn {
    padding: 0.25rem;
    min-width: 40px;
  }

  .chart-container,
  .stock-info,
  .trading-panel,
  .transactions-container,
  .performance-container {
    padding: 0.5rem;
  }

  .trade-form {
    padding: 0.5rem;
  }

  .trade-form h3 {
    font-size: 0.9rem;
  }

  .input {
    padding: 0.375rem;
    font-size: 16px;
  }

  .btn {
    padding: 0.375rem 0.625rem;
    font-size: 0.8rem;
  }

  .overview-card {
    padding: 0.5rem;
  }

  .card-title {
    font-size: 0.75rem;
  }

  .card-value {
    font-size: 1.125rem;
  }

  .assistant-message {
    max-width: calc(100vw - 3rem);
    font-size: 0.7rem;
    padding: 0.5rem;
  }

  .chart-container {
    min-height: 200px;
  }
}

/* Mobile: prevent horizontal bleed; scrollable tabs & tables */
@media (max-width: 768px) {
  .stock-simulator {
    box-sizing: border-box;
    overflow-x: hidden;
    width: 100%;
    max-width: 100vw;
    padding: 0.5rem;
  }

  .simulator-header {
    overflow: hidden;
    max-width: 100%;
  }

  .tab-nav {
    flex-wrap: nowrap;
    justify-content: flex-start;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    max-width: 100%;
    gap: 0.35rem;
  }

  .tab-btn {
    flex-shrink: 0;
  }

  .simulator-content {
    max-width: 100%;
    overflow-x: hidden;
    padding: 0;
  }

  .holdings-table-container {
    -webkit-overflow-scrolling: touch;
    max-width: 100%;
  }

  .holdings-table {
    min-width: 520px;
    font-size: 0.8125rem;
  }

  .holdings-table th,
  .holdings-table td {
    padding: 0.5rem 0.4rem;
  }

  .pagination-controls {
    padding: 1rem 0.75rem;
  }

  .pagination-buttons {
    flex-wrap: wrap;
    gap: 0.5rem;
    justify-content: center;
  }

  .pagination-btn {
    flex: 1 1 calc(50% - 0.35rem);
    min-width: 0;
    justify-content: center;
    font-size: 0.75rem;
    padding: 0.55rem 0.5rem;
  }

  .pagination-info {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35rem;
  }

  .filtered-results {
    padding: 0;
  }
}

/* Landscape mobile specific adjustments */
@media (max-height: 500px) and (orientation: landscape) {
  .simulator-page-title {
    font-size: 1.125rem;
    margin-bottom: 0.5rem;
  }

  .tab-nav {
    margin-bottom: 0.5rem;
  }

  .chart-container {
    min-height: 200px;
  }

  .assistant-container {
    display: none; /* Hide on landscape mobile to save space */
  }
}

/* High DPI displays */
@media (-webkit-min-device-pixel-ratio: 2), (min-resolution: 192dpi) {
  .simulator-page-title svg,
  .tab-btn i {
    transform: translateZ(0); /* Force hardware acceleration */
  }
}

/* Reduce motion for accessibility */
@media (prefers-reduced-motion: reduce) {
  .section,
  .tab-btn,
  .btn,
  .assistant-toggle {
    transition: none;
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
}

/* Dark mode mobile adjustments */
@media (max-width: 768px) {
  .dark-mode .stock-simulator {
    background: linear-gradient(135deg, #1a1a1a 0%, #2d3748 100%);
  }

  .dark-mode .overview-card {
    background: #2d3748;
    color: #e2e8f0;
  }

  .dark-mode .overview-card.total {
    background: linear-gradient(135deg, #ffffff, #f0f0f0);
    color: #000000;
  }

  .dark-mode .assistant-message {
    background: #2d3748;
    color: #e2e8f0;
  }

  .dark-mode .assistant-toggle {
    background: #ffffff;
    color: #000000;
  }
}
</style>
