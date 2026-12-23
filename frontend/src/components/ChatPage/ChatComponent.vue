<template>
  <div class="chat-container finbud-chat">
    <div class="chat-header-spirit">
      <div class="fixed-slogan-band" @click="triggerCelebration">
        <div class="breathing-indicator"></div>
        WE SPEAK FINANCE
        <div class="spirit-sparkles"></div>
      </div>
    </div>
    <section
      v-if="showWelcomeHero"
      class="finbud-hero"
      aria-label="FinBud welcome"
    >
      <div class="hero-decorative-blobs"></div>
      <div class="mascot-wrapper animate-bounce">
        <img src="@/assets/finbud_mascot.png" alt="FinBud Mascot" class="finbud-hero-image" />
      </div>
      <p class="finbud-slogan">We speak finance</p>
      <div class="finbud-hero-copy" v-html="welcomeHeroHtml"></div>
      
      <!-- Quick Action Chips -->
      <div class="quick-action-chips animate-up">
        <button @click="handleUserSubmit({ message: '#play' })" class="action-chip game-chip">
          <font-awesome-icon icon="fa-solid fa-gamepad" />
          <span>Play Game</span>
        </button>
        <button @click="handleUserSubmit({ message: 'What is the stock market trend today?' })" class="action-chip trend-chip">
          <font-awesome-icon icon="fa-solid fa-chart-line" />
          <span>Market Analysis</span>
        </button>
        <button @click="handleUserSubmit({ message: 'Help me plan my savings' })" class="action-chip plan-chip">
          <font-awesome-icon icon="fa-solid fa-piggy-bank" />
          <span>Savings Plan</span>
        </button>
      </div>
    </section>
    <ChatFrame class="chat-frame-content">
      <div v-for="(message, index) in messages" :key="index">
        <FileIndicator v-if="message.containFile" :file="message.file" />

        <!-- Deep Research Result custom view -->
        <DeepResearchResult
          v-if="!message.isUser && message.isDeepResearch"
          :report="message.report"
          :symbol="message.symbol"
          :relevantQuestions="message.relevantQuestions"
          @question-click="handleQuestionClick"
        />

        <!-- Regular message view -->
        <MessageComponent
          v-else-if="!message.isGame"
          :is-user="message.isUser"
          :text="message.text"
          :typing="message.typing"
          :streaming="!!message.streaming"
          :is-thinking="message.isThinking"
          :htmlContent="message.htmlContent"
          :username="message.isUser ? displayName : 'FinBud Bot'"
          :avatar-src="message.isUser ? userAvatar : botAvatar"
          :sources="message.isUser ? [] : message.sources"
          :videos="message.isUser ? [] : message.videos"
          :relevantQuestions="message.isUser ? [] : message.relevantQuestions"
          :mentor-parts="message.mentorParts"
          :finance-card="message.financeCard"
          :isActionMenu="message.isActionMenu"
          :actions="message.actions"
          :isQuiz="message.isQuiz"
          :quiz="message.quiz"
          :isConfirm="message.isConfirm"
          :confirmAction="message.confirmAction"
          :confirmParams="message.confirmParams"
          @question-click="handleQuestionClick"
          @action-click="handleActionClick"
          @quiz-click="handleQuizClick"
          @confirm-click="handleConfirmClick"
        />

        <!-- Money Catch Game custom view -->
        <MessageComponent
          v-else
          :key="index"
          :is-user="message.isUser"
          :text="message.text"
          :typing="message.typing"
          :avatar-src="message.isUser ? userAvatar : botAvatar"
          :markdown="!message.isUser"
          :sources="message.sources"
          :videos="message.videos"
          :relevant-questions="message.relevantQuestions"
          :mentor-parts="message.mentorParts"
          :finance-card="message.financeCard"
          @question-click="handleUserSubmit"
        >
          <template v-if="message.isGame">
            <FinancialTriviaGame v-if="message.gameType === 'trivia'" />
            <MoneyCatchGame v-else />
          </template>
        </MessageComponent>

        <!-- Slogan Styled Message -->
        <div v-if="message.isSlogan" class="slogan-message-wrapper animate-up">
          <div class="slogan-message-card">
            <div class="slogan-pulse"></div>
            <img src="@/assets/finbud_logo.png" class="slogan-logo" />
            <div class="slogan-text">WE SPEAK FINANCE</div>
            <div class="slogan-sub">Hi, I'm FinBud. How can I help you today?</div>
            <div class="slogan-actions">
              <button @click="handleUserSubmit({ message: 'Play Catch Game' })" class="slogan-btn">
                <font-awesome-icon icon="fa-solid fa-coins" /> Catch Coins
              </button>
              <button @click="handleUserSubmit({ message: 'Play Trivia' })" class="slogan-btn">
                <font-awesome-icon icon="fa-solid fa-trophy" /> Trivia Master
              </button>
            </div>
          </div>
        </div>

        <!-- Only show ThinkingProcess for the current message when in think mode -->
        <ThinkingProcess
          v-if="
            chatMode === 'think' &&
            showThinkingProcess &&
            index === messages.length - 1
          "
          @thinking-complete="handleThinkingComplete"
          :scroll-to-bottom="scrollChatFrameToBottom"
        />

        <!-- Deep Research Mode workflow -->
        <DeepResearchAgent
          ref="deepResearchAgent"
          v-if="
            chatMode === 'deep-research' &&
            showDeepResearchWorkflow &&
            index === messages.length - 1
          "
          @workflow-complete="handleDeepResearchWorkflowComplete"
          :scroll-to-bottom="scrollChatFrameToBottom"
          :user-prompt="currentUserMessageText"
        />

        <!-- RAG Process -->
        <RagProcess
          v-if="
            chatMode === 'rag' &&
            showRagProcess &&
            index === messages.length - 1
          "
          :status="ragStatus"
          @rag-complete="handleRagComplete"
        />

        <!-- Add TradingView widget after stock messages -->
        <TradingViewWidget
          v-if="message.showChart"
          :symbol="message.stockSymbol"
        />
      </div>
      <div v-if="showConfetti" class="confetti-cannon">
        <div v-for="n in 30" :key="n" class="confetti-bit"></div>
      </div>
    </ChatFrame>
    <ChatSuggestion
      v-if="showWelcomeChips"
      :lan="this.$i18n.locale"
      class="suggestion-wrapper"
      @suggestion-selected="handleSuggestion"
    />
    <UserInput
      ref="userInput"
      :static-placeholder="finbudInputPlaceholder"
      @send-message="handleUserSubmit"
      @chat-mode="handleChatMode"
    />
  </div>
</template>

<script>
// COMPONENT IMPORT
import ChatFrame from "./ChatFrame.vue";
import MessageComponent from "../MessageComponent.vue";
import UserInput from "../UserInput.vue";
import TradingViewWidget from "../TradingViewWidget.vue";
import DeepResearchAgent from "./DeepResearchAgent.vue";
import DeepResearchResult from "./DeepResearchResult.vue";
import ChatSuggestion from "./ChatSuggestion.vue";
import FileIndicator from "../FileIndicator.vue";
import MoneyCatchGame from "./MoneyCatchGame.vue";
import FinancialTriviaGame from "./FinancialTriviaGame.vue";

import ThinkingProcess from "../ThinkingProcess.vue";
import RagProcess from "./RagProcess.vue";
// SERVICES + LIBRARY IMPORT
import axios from "axios";
import { gptServices, gptStream } from "@/services/gptServices";
import { routeMessage, chatServices } from "@/services/assistantApi";
import { handleIntent, answerWithContext } from "./chat/intentHandlers";
import { reply, makeSay, langOf, guessLang } from "./chat/replies";
import api from "@/utils/api";
import { serverGenAI, fileToBase64 } from "@/services/serverAI";

import * as pdfjsLib from "pdfjs-dist";
import { GlobalWorkerOptions } from "pdfjs-dist/build/pdf";
import { has } from "lodash";

GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

// AI calls go through the backend (see services/serverAI.js).
const geminiAI = serverGenAI;

export default {
  name: "ChatComponent",
  props: {
    autoMessage: {
      type: String,
      default: null,
    },
    greeting: {
      type: Boolean,
      default: true,
    },
  },
  components: {
    ChatFrame,
    MessageComponent,
    UserInput,
    TradingViewWidget,
    DeepResearchAgent,
    DeepResearchResult,
    FileIndicator,
    ChatSuggestion,
    ThinkingProcess,
    RagProcess,
    MoneyCatchGame,
    FinancialTriviaGame,
  },
  data() {
    return {
      currentUserMessageText: "",
      messages: [],
      sources: [],
      videos: [],
      relevantQuestions: [],
      botAvatar: require("@/assets/finbud_logo.png"),
      chatMode: "",
      showDeepResearchWorkflow: false,
      showThinkingProcess: false,
      showRagProcess: false,
      ragStatus: 'loading',
      conversationHistory: [],
      researchBrief: null,
      autoMessageProcessed: false,
      isLoadingMessages: false,
      showConfetti: false,
    };
  },
  computed: {
    isAuthenticated() {
      return this.$store.getters["users/isAuthenticated"];
    },
    currentThreadID() {
      return this.$store.getters["threads/getThreadID"];
		},
		displayName() {
			return this.$store.getters["users/userDisplayName"];
		},
		userAvatar() {
			return (
				this.$store.getters["users/userProfileImage"] ||
				require("@/assets/anonymous.png")
			);
		},
    showWelcomeChips() {
      if (this.autoMessage || this.isLoadingMessages) return false;
      return this.messages.length === 0 || (this.messages.length === 1 && this.messages[0].isSlogan);
    },
    showWelcomeHero() {
      return this.showWelcomeChips;
    },
    welcomeHeroHtml() {
      const vi = this.$i18n.locale === "vi";
			if (vi) {
				if (!this.isAuthenticated) {
					return [
						"Chào bạn 👋",
						"Anh là FinBud — <em>we speak finance</em>",
						"Tụi mình nói chuyện tiền bạc theo cách dễ hiểu, không cần thuật ngữ hàn lâm.",
						"<span class=\"finbud-hero-hint\">Đăng nhập để lưu hội thoại và dùng đủ tính năng nhé.</span>",
						"Bạn muốn bắt đầu từ đâu?",
					].join("<br>");
				}
				return [
					"Chào em 👋",
					"Anh là FinBud — <em>we speak finance</em>",
					"Tụi mình sẽ nói về tiền theo cách dễ hiểu hơn",
					"Không cần biết quá nhiều thuật ngữ",
					"Em muốn bắt đầu từ đâu?",
				].join("<br>");
			}
			if (!this.isAuthenticated) {
				return [
					"Hey there 👋",
					"I'm FinBud — <em>we speak finance</em>",
					"We'll talk about money in plain language—no jargon required.",
					"<span class=\"finbud-hero-hint\">Sign in to save chats and unlock the full experience.</span>",
					"Where would you like to start?",
				].join("<br>");
			}
			return [
				"Hi there 👋",
				"I'm FinBud — <em>we speak finance</em>",
				"We'll unpack money together in a calmer, clearer way.",
				"No need to master every term first.",
				"Where do you want to begin?",
			].join("<br>");
		},
		finbudInputPlaceholder() {
			return this.$i18n.locale === "vi"
				? "Hỏi về tiền, cổ phiếu, hoặc mục tiêu của em..."
				: "Ask about money, stocks, or your goals...";
		},
	},
	watch: {
		currentThreadID: {
			immediate: true,
			handler(newThreadID) {
				// An answer still streaming belongs to the thread being left.
				this.replyController?.abort();
				if (
					newThreadID !== null &&
					newThreadID !== undefined &&
					newThreadID.length != 0
				) {
					this.updateCurrentThread(newThreadID);
				} else {
					this.messages = [];
				}
			},
		},
		autoMessage: {
			immediate: true,
			handler(newMessage) {
				if (newMessage && !this.autoMessageProcessed) {
					this.autoMessageProcessed = true;
					this.handleUserSubmit({ message: newMessage });
				}
			}
		},
    messages(newVal) {
      if (newVal.length === 0 && !this.isLoadingMessages) {
        this.pushSloganMessage();
      }
    },
	},
	methods: {
    pushSloganMessage() {
      if (this.messages.some(m => m.isSlogan)) return;
      this.messages.push({
        id: 'slogan-' + Date.now(),
        isSlogan: true,
        text: "WE SPEAK FINANCE",
        isUser: false,
        timestamp: new Date().toLocaleTimeString()
      });
      this.triggerCelebration();
    },
		// ---------------------------- MAIN FUNCTIONS FOR HANDLING EVENTS --------------------------------
		async handleUserSubmit({ message, file }) {
      if (message && (message.toLowerCase().includes("#play") || message.toLowerCase().includes("#game"))) {
        this.messages.push({ text: message, isUser: true, timestamp: new Date().toLocaleTimeString() });
        this.$nextTick(() => this.scrollChatFrameToBottom());
        setTimeout(() => {
          this.messages.push({
            text: "Oh! You want to play? Let's go! Catch as many coins as you can! 💰🚀",
            isUser: false,
            isGame: true,
            typing: false,
            timestamp: new Date().toLocaleTimeString()
          });
          this.triggerConfetti();
          this.$nextTick(() => this.scrollChatFrameToBottom());
        }, 500);
        this.currentUserMessageText = "";
        this.$refs.userInput && this.$refs.userInput.clearInput?.();
        return;
      }

			console.log(
				`chat mode before sent from chat component: ${this.chatMode}`
			);
			if (file) {
				this.handleFileUpload(message, file);
			} else if (message) {
				this.currentUserMessageText = message.trim();
				this.messages.push({
					text: this.currentUserMessageText,
					isUser: true,
					typing: false,
					timestamp: new Date().toLocaleTimeString(),
				});

        this.$nextTick(() => this.scrollChatFrameToBottom());

        if (this.chatMode === "deep-research") {
          this.sendDeepResearchMessage(this.currentUserMessageText);
        } else if (this.chatMode === "think") {
          this.showThinkingProcess = true;
        } else if (this.chatMode === "rag") {
          try {
            this.showRagProcess = true;
            const context = await this.sendRagMessage(
              this.currentUserMessageText
            );
            // Pass both original message and context to sendMessage
            await this.sendMessage({
              message: this.currentUserMessageText,
              context: context,
            });
          } catch (error) {
            console.error("Error in RAG mode:", error);
            // Fall back to normal message if RAG fails
            await this.sendMessage(this.currentUserMessageText);
          }
        } else {
          this.sendMessage(this.currentUserMessageText);
        }
      }
      this.$refs.userInput && this.$refs.userInput.clearInput?.();
    },

    // ---------------------------- RESPONSE MESSGE ----------------------------
    async sendMessage(newMessage) {
      const userMessage = (typeof newMessage === "string" ? newMessage : newMessage?.message || "").trim();
      if (!userMessage) return;
      const ragContext = typeof newMessage === "object" ? newMessage?.context : null;

      if (!this.isAuthenticated) {
        this.addTypingResponse(reply("signInToChat", guessLang(userMessage)), false);
        this.scrollChatFrameToBottom();
        return;
      }

      const history = this.chatHistory();
      const isFirstMessage = this.messages.filter((m) => m.isUser).length === 1;
      this.addTypingResponse("", false, [], [], [], true);

      // One backend call: language, intent with typed arguments, and a title for a new thread.
      let route = { intent: "general" };
      let routeFailed = false;
      try {
        route = await routeMessage(userMessage, { wantTitle: isFirstMessage });
      } catch (err) {
        routeFailed = true;
        console.error("Routing failed:", err.message);
      }
      if (route.title) this.saveThreadTitle(route.title);

      const lang = routeFailed ? guessLang(userMessage) : langOf(route);
      const language = route.language || (lang === "vi" ? "Vietnamese" : "English");
      const ctx = this.intentContext({ text: userMessage, lang, language, history });

      let result;
      try {
        result = ragContext ? await answerWithContext(ctx, ragContext) : await handleIntent(route, ctx);
      } catch (err) {
        if (ctx.signal.aborted) return;
        console.error(`Chat intent "${route.intent}" failed:`, err.message);
        result = { answers: [reply("aiUnavailable", lang)] };
      }
      if (ctx.signal.aborted) return;
      this.messages = this.messages.filter((msg) => !msg.isThinking);

      const { answers = [], saved = [], sources = [], videos = [], questions = [] } = result;
      // Streamed answers are already on screen; attach sources to them instead of adding a copy.
      const live = [...ctx.streamed];
      const shown = answers.map((answer) => {
        const i = live.findIndex((m) => m.text === answer);
        if (i < 0) return this.addTypingResponse(answer, false, sources, videos, questions);
        const [bubble] = live.splice(i, 1);
        Object.assign(bubble, { sources, videos, relevantQuestions: questions });
        return bubble;
      });
      if (result.followUp && shown.length && !questions.length) this.suggestFollowUp(shown[shown.length - 1], answers[0], language, lang);

      if (result.persist !== false && (answers.length || saved.length)) {
        api
          .post("/chats", {
            prompt: userMessage,
            response: [...answers, ...saved],
            sources,
            videos,
            threadId: this.currentThreadID,
            ...(ragContext && { context: ragContext }),
          })
          .catch((err) => console.error("Error on saving chat:", err.message));
      }
      this.scrollChatFrameToBottom();
    },

    /**
     * Streams a free-text answer into a live bubble that replaces the thinking
     * dots on the first piece. Falls back to one ordinary call when streaming is
     * not possible (an old API, or a proxy that refuses the stream) before any
     * text arrived. Resolves with the whole answer.
     */
    async streamAnswer(messages, signal, streamed, fallback) {
      let bubble = null;
      try {
        const answer = await gptStream(
          messages,
          (piece, soFar) => {
            if (signal.aborted) return;
            if (!bubble) {
              this.messages = this.messages.filter((m) => !m.isThinking);
              this.messages.push({
                text: soFar,
                isUser: false,
                typing: false,
                streaming: true,
                timestamp: new Date().toLocaleTimeString(),
                username: "FinBud Bot",
                sources: [],
                videos: [],
                relevantQuestions: [],
              });
              bubble = this.messages[this.messages.length - 1];
            } else {
              bubble.text = soFar;
            }
            this.scrollChatFrameToBottom();
          },
          { signal }
        );
        if (!bubble) return answer; // empty answer: shown the ordinary way
        bubble.text = answer;
        bubble.streaming = false;
        streamed.push(bubble);
        return answer;
      } catch (err) {
        if (bubble) {
          this.messages = this.messages.filter((m) => m !== bubble);
          throw err;
        }
        if (signal.aborted || err.name === "AbortError") throw err;
        // 429 (budget) and 503 (no AI) would fail again; anything else gets one ordinary try.
        if (err.status === 429 || err.status === 503 || err.status === 401) throw err;
        return fallback(messages);
      }
    },

    /** The last turns before the current message, as chat messages for the model. */
    chatHistory(limit = 10) {
      const turns = this.messages.filter((m) => !m.isThinking && !m.isSlogan && typeof m.text === "string" && m.text.trim());
      // The current user message was pushed already; it is sent separately.
      if (turns.length && turns[turns.length - 1].isUser) turns.pop();
      return turns.slice(-limit).map((m) => ({ role: m.isUser ? "user" : "assistant", content: m.text.slice(0, 4000) }));
    },

    /** What intent handlers may use (see chat/intentHandlers.js). */
    intentContext({ text, lang, language, history }) {
      const llm = (messages) => gptServices(messages);
      // One controller per message: leaving the page or starting a new chat stops the answer.
      this.replyController?.abort();
      const controller = new AbortController();
      this.replyController = controller;
      const streamed = [];
      return {
        text,
        lang,
        language,
        history,
        signal: controller.signal,
        streamed,
        isAuthenticated: this.isAuthenticated,
        llm,
        stream: (messages) => this.streamAnswer(messages, controller.signal, streamed, llm),
        say: makeSay(lang, language, (t, to) =>
          llm([{ role: "user", content: `Translate into ${to}. Reply with the translation only.\n\n${t}` }])
        ),
        push: (message) => {
          this.messages.push({ isUser: false, typing: false, timestamp: new Date().toLocaleTimeString(), ...message });
          this.scrollChatFrameToBottom();
        },
        navigate: (path, after) => {
          this.$router.push(path).then(() => after && setTimeout(after, 500));
        },
        emit: (event, payload) => this.$eventBus?.$emit(event, payload),
        services: chatServices({
          userId: this.$store.getters["users/userId"],
          onTransaction: (tx) => {
            this.$eventBus?.$emit("transaction-added", tx);
            this.$store.dispatch?.("transactions/refreshTransactions");
          },
        }),
      };
    },

    /** Adds a follow-up suggestion chip once it is ready, without delaying the answer. */
    async suggestFollowUp(message, answer, language, lang) {
      try {
        const q = await gptServices([
          { role: "user", content: `Suggest one short follow-up question the user might ask next, in ${language}, after this answer. Reply with the question only.\n\n${String(answer).slice(0, 3000)}` },
        ]);
        message.relevantQuestions = [q.trim() || reply("followUp", lang)];
      } catch {
        message.relevantQuestions = [reply("followUp", lang)];
      }
    },

    saveThreadTitle(title) {
      if (this.$route.path === "/chat-view") {
        this.$emit("initialThreadName", title);
        return;
      }
      const threadId = this.$store.getters["threads/getThreadID"];
      if (!threadId) return;
      api.put(`/threads/${threadId}`, { title }).catch((err) => console.error("Error on updating thread name:", err.message));
    },

    // --------------------------- AGENT MODE -----------------------------------------------------

    handleChatMode(mode) {
      this.chatMode = mode;
      console.log(`Chat mode changed to: ${mode}`);
    },

    handleDeepResearchWorkflowComplete() {
      setTimeout(() => {
        this.showDeepResearchWorkflow = false;
        this.sendMessage(this.currentUserMessageText);
        this.currentUserMessageText = "";
      }, 1500);
    },

    async handleSuggestion(suggestion) {
      this.messages.push({
        text: suggestion,
        isUser: true,
        timestamp: new Date().toLocaleTimeString(),
      });
      this.sendMessage(suggestion);
    },

    // --------------------------- THINKING PROCESS -----------------------------------------------------
    handleThinkingComplete() {
      setTimeout(() => {
        this.showThinkingProcess = false;
        this.sendMessage(this.currentUserMessageText);
        this.currentUserMessageText = "";
      }, 1500);
    },

    // --------------------------- READ FILE -----------------------------------------------------
    async handleFileUpload(newMessage, file) {
      this.isLoading = true;
      this.messages.push({
        text: newMessage,
        isUser: true,
        typing: true,
        timestamp: new Date().toLocaleTimeString(),
        containFile: true,
        file: file,
      });
      try {
        let result = null;
        if (file.type.startsWith("image/")) {
          result = await this.analyzeImageGemini(file, newMessage);
        } else if (file.type === "application/pdf") {
          result = await this.analyzePDFGemini(file, newMessage);
        } else {
          throw new Error("Unsupported file type");
        }
        this.messages.push({
          text: result,
          isUser: false,
          timestamp: new Date().toLocaleTimeString(),
        });
      } catch (err) {
        console.error("Error processing file:", err);
        this.addTypingResponse("Failed to process file", false);
      }

      this.isLoading = false;
    },

    async analyzeImageGemini(file, newMessage) {
      const base64Image = await fileToBase64(file);
      const model = geminiAI.getGenerativeModel({ model: "gemini-1.5-flash" });
      const systemPrompt = `
Bạn là FinBud — trợ lý tài chính. 
**QUY TẮC**:
1. Nếu người dùng hỏi bằng tiếng Việt → trả lời bằng tiếng Việt.
2. Nếu hỏi bằng ngôn ngữ khác → trả lời bằng ngôn ngữ đó.
3. Luôn thân thiện, vui vẻ! 😊
`;
      const result = await model.generateContent({
        contents: [
          {
            role: "user",
            parts: [
              { text: systemPrompt },
              { text: "Câu hỏi của người dùng: " + newMessage },
              {
                inlineData: {
                  mimeType: file.type,
                  data: base64Image,
                },
              },
            ],
          },
        ],
      });
      return result.response.candidates[0].content.parts[0].text;
    },

    async analyzePDFGemini(file, newMessage) {
      const textFromPDF = await this.extractTextFromPDF(file);
      const model = geminiAI.getGenerativeModel({ model: "gemini-1.5-flash" });
      const systemPrompt = `
Bạn là FinBud — trợ lý tài chính. 
**QUY TẮC**:
1. Nếu người dùng hỏi bằng tiếng Việt → trả lời bằng tiếng Việt.
2. Nếu hỏi bằng ngôn ngữ khác → trả lời bằng ngôn ngữ đó.
3. Luôn thân thiện, vui vẻ! 😊
`;

      const result = await model.generateContent({
        contents: [
          {
            role: "user",
            parts: [
              { text: systemPrompt },
              { text: `${newMessage}\n${textFromPDF}` },
            ],
          },
        ],
      });

      return result.response.candidates[0].content.parts[0].text;
    },

    async extractTextFromPDF(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
          const typedarray = new Uint8Array(e.target.result);
          const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
          let textContent = "";
          for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            const pageText = content.items.map((item) => item.str).join(" ");
            textContent += pageText + "\n";
          }
          resolve(textContent);
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
      });
    },

    readFileAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    },
    //------------------------- ULTILITIES FUNCTIONS ------------------------------------------------
    addTypingResponse(
      text,
      isUser,
      sources = [],
      videos = [],
      relevantQuestions = [],
      isThinking = false
    ) {
      // Auto-detect markdown patterns in text
      const hasMarkdown =
        text &&
        (text.includes("**") || // Bold text
          text.includes("*") || // Italic text
          text.includes("`") || // Inline code
          text.includes("\n") || // Line breaks
          text.includes("#")); // Headers

      const typingMessage = {
        text: text,
        isUser: isUser,
        typing: true,
        timestamp: new Date().toLocaleTimeString(),
        username: isUser ? "You" : "FinBud Bot",
        sources: sources,
        videos: videos,
        relevantQuestions: relevantQuestions,
        isThinking,
        markdown: !isUser && hasMarkdown, // Enable markdown for bot messages with markdown content
      };
      this.messages.push(typingMessage);
      // The reactive copy, so later changes (typing done, follow-up chips) re-render.
      const live = this.messages[this.messages.length - 1];
      setTimeout(() => {
        live.typing = false;
      }, 1000);
      return live;
    },
    extractStockCode(message) {
      if (!message || typeof message !== 'string') return null;
      // Match ticker-like tokens: 3-5 uppercase letters, optionally with a dot (BRK.B)
      // Require token length >= 3 to avoid matching acronyms like 'AI' or 'OK'.
      const pattern = /\b([A-Z]{3,5}(?:\.[A-Z])?)\b/g;
      const matches = [];
      let m;
      while ((m = pattern.exec(message)) !== null) {
        // Exclude very common short words or words that are followed by punctuation that indicates it's not a ticker
        const token = m[1];
        if (token && token.length >= 3) matches.push(token);
      }
      return matches.length ? matches : null;
    },
    async scrollChatFrameToBottom() {
      await new Promise((r) => setTimeout(r, 200));
      const chatFrame = document.querySelector(".chat-frame-content");
      if (chatFrame) {
        chatFrame.scrollTo({
          top: chatFrame.scrollHeight,
          behavior: "smooth", // Smooth scrolling effect
        });
      }
    },
    async setScrollHeightBottomn() {
      await new Promise((r) => setTimeout(r, 200));
      const chatFrame = document.querySelector(".chat-frame-content");
      if (chatFrame) {
        chatFrame.scrollTo({
          top: chatFrame.scrollHeight,
        });
      }
    },
    handleQuestionClick(question) {
      if (typeof question === 'string') {
        const searchQuery = question.startsWith('#') ? question : `#search ${question}`;
        this.sendMessage(searchQuery);
      }
    },
    handleActionClick(cmd) {
      this.sendMessage(cmd);
    },
    async handleQuizClick({ quiz, selected }) {
      const isCorrect = selected === quiz.correct;
      const feedback = isCorrect 
        ? `🔥 Correct! ${quiz.explanation}` 
        : `❌ Not quite. The correct answer was "${quiz.options[quiz.correct]}". ${quiz.explanation}`;
      
      this.messages.push({
        text: feedback,
        isUser: false,
        typing: false,
        timestamp: new Date().toLocaleTimeString(),
      });
      // Small celebration for correct answer
      if (isCorrect) this.triggerConfetti();
    },
    async handleConfirmClick({ action, result, params }) {
      if (action === 'analyze' && result && params) {
        // Trigger the analysis
        this.showThinkingProcess = true;
        const prompt = `Response in English: generate a detailed analysis of ${params.stockCode} which currently trades at $${params.price}.`;
        try {
          const gptResponse = await gptServices([{ role: "user", content: prompt }]);
          this.showThinkingProcess = false;
          this.messages.push({
            text: gptResponse,
            isUser: false,
            typing: false,
            showChart: true,
            stockSymbol: params.stockCode,
            timestamp: new Date().toLocaleTimeString(),
          });
        } catch (e) {
          this.showThinkingProcess = false;
          console.error("Analysis failed", e);
        }
      } else if (!result) {
        this.messages.push({
          text: "No problem! Let me know if you change your mind.",
          isUser: false,
          timestamp: new Date().toLocaleTimeString(),
        });
      }
    },
    triggerConfetti() {
      this.showConfetti = true;
      setTimeout(() => {
        this.showConfetti = false;
      }, 5000);
    },
    async updateCurrentThread(threadID) {
      this.isLoadingMessages = true;
      try {
        this.messages = [];
        const chatApi = `${process.env.VUE_APP_DEPLOY_URL}/chats/t/${threadID}`;
        const chats = await axios.get(chatApi);
        const chatsData = chats.data;
        if (Array.isArray(chatsData)) {
          for (const chat of chatsData) {
            const prompt = {
              text: chat.prompt.toString(),
              isUser: true,
              typing: false,
              timestamp: chat.creationDate,
              sources: chat.sources,
              videos: chat.videos,
              relevantQuestions: chat.followUpQuestions,
            };
            this.messages.push(prompt);
            const responses = chat.response;
            if (Array.isArray(responses)) {
              responses.forEach((responseData) => {
                const response = {
                  text: responseData,
                  isUser: false,
                  typing: false,
                  timestamp: chat.creationDate,
                  sources: chat.sources,
                  videos: chat.videos,
                  relevantQuestions: chat.followUpQuestions,
                };
                this.messages.push(response);
              });
            }
            if (chat.htmlContent) {
              chat.htmlContent.forEach((htmlContent) => {
                const htmlResponse = {
                  text: "",
                  isUser: false,
                  typing: false,
                  timestamp: chat.creationDate,
                  htmlContent: htmlContent,
                  sources: chat.sources,
                  videos: chat.videos,
                  relevantQuestions: chat.followUpQuestions,
                };
                this.messages.push(htmlResponse);
              });
            }
          }
        } else {
          console.error("Error: chatsData is not an array");
        }
        // Scroll to the bottom after loading messages
        await this.setScrollHeightBottomn();
        
        if (this.messages.length === 0) {
          this.pushSloganMessage();
        }
        this.isLoadingMessages = false;
      } catch (err) {
        console.error("Error on updating to current thread:", err.message);
        if (this.messages.length === 0) this.pushSloganMessage();
      } finally {
        this.isLoadingMessages = false;
      }
    },
    async onDeepResearchComplete() {
      console.log("Deep research workflow completed");
      this.currentMode = "normal";
      this.deepResearchMode = false;

      // Start normal chat with backend deep research
      await this.sendDeepResearchMessage(this.userPrompt);
    },

    addMessage(role, content) {
      const message = {
        text: content,
        isUser: role === "user",
        typing: false,
        timestamp: new Date().toLocaleTimeString(),
      };

      this.messages.push(message);
      this.conversationHistory.push({ role, content });

      this.$nextTick(() => this.scrollChatFrameToBottom());
    },

    async sendDeepResearchMessage(message) {
      try {
        // Add user message to conversation history first
        this.conversationHistory.push({ role: "user", content: message });

        // Add thinking animation
        this.addTypingResponse(
          "🧠 FinBud đang xử lý yêu cầu deep research...",
          false,
          [],
          [],
          [],
          true
        );

        // Process with local deep research service
        const { deepResearchService } = await import(
          "@/services/deepResearchService.js"
        );
        const response = await deepResearchService.processMessage(
          message,
          this.conversationHistory
        );

        // Remove thinking animation
        if (
          this.messages.length > 0 &&
          this.messages[this.messages.length - 1].thinking
        ) {
          this.messages.pop();
        }

        let assistantMessage;
        if (typeof response === "object" && response.report) {
          assistantMessage = {
            isUser: false,
            isDeepResearch: true,
            report: response.report,
            symbol: (() => {
              if (!response.ticker) return "";
              const raw = Array.isArray(response.ticker)
                ? response.ticker[0]
                : response.ticker;
              const codes = this.extractStockCode(raw);
              return Array.isArray(codes) ? codes[0] : raw;
            })(),
            typing: false,
            timestamp: new Date().toLocaleTimeString(),
            relevantQuestions: response.relevantQuestions,
          };
        } else {
          assistantMessage = {
            text: response,
            isUser: false,
            markdown: true,
            typing: false,
            timestamp: new Date().toLocaleTimeString(),
            relevantQuestions: response.relevantQuestions,
          };
        }

        this.messages.push(assistantMessage);
        this.conversationHistory.push({ role: "assistant", content: response });

        this.$nextTick(() => this.scrollChatFrameToBottom());
      } catch (error) {
        console.error("Deep research error:", error);
        // Remove thinking animation
        if (
          this.messages.length > 0 &&
          this.messages[this.messages.length - 1].thinking
        ) {
          this.messages.pop();
        }
        this.addMessage(
          "assistant",
          `Xin lỗi, có lỗi khi xử lý yêu cầu deep research: ${error.message}. Vui lòng thử lại.`
        );
      }
    },

    async sendRagMessage(message) {
      try {
        console.log("🤖 SENDING RAG REQUEST:", {
          query: message,
          top_k: 5,
          expand_n_query: 2,
          keep_top_k: 3,
        });

        const response = await axios.post(
          `${process.env.RAG_API_BASE_URL}/api/query`,
          {
            query: message,
            top_k: 5,
            expand_n_query: 2,
            keep_top_k: 3,
          }
        );

        console.log("✅ RAG RESPONSE RECEIVED:", {
          hasContext: !!response.data.context,
          contextLength: response.data.context?.length || 0,
        });

        // Extract context from response
        const context = response.data.context;
        if (!context) {
          console.warn("⚠️ No context received from RAG");
          this.ragStatus = "error";
          throw new Error("No context received from RAG");
        }

        this.ragStatus = "success";
        return context;
      } catch (error) {
        console.error("❌ Error in sendRagMessage:", error);
        this.ragStatus = "error";
        throw error; // Propagate error to handleUserSubmit for fallback
      }
    },

    async handleRagComplete() {
      this.showRagProcess = false;
      this.ragStatus = "loading"; // Reset status for next use
    },
  },
  beforeUnmount() {
    this.replyController?.abort();
  },
  mounted() {
    // Welcome is shown via hero + chips when messages are empty (see showWelcomeHero).
  },
};
</script>

<style scoped>
.chat-container {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  container-type: size;
  container-name: messageComponent userInputComponent;
  overflow: hidden;
  --content-max-width: 640px;
  --content-padding-horizontal: 20px;
}

@media (max-width: 768px) {
  .chat-container {
    --content-max-width: 100%;
    --content-padding-horizontal: 12px;
  }
  .chat-frame-content {
    margin-bottom: 8px;
    padding: 12px var(--content-padding-horizontal);
  }
}

.finbud-chat {
  background: linear-gradient(180deg, #fafbfc 0%, #f4f6f9 100%);
  min-height: 0;
  flex: 1;
}

.finbud-hero {
  width: 100%;
  max-width: var(--content-max-width);
  margin: 0 auto;
  padding: 28px var(--content-padding-horizontal) 8px;
  box-sizing: border-box;
  text-align: center;
  flex-shrink: 0;
}

.mascot-wrapper {
  width: 100px;
  height: 100px;
  margin: 0 auto 20px;
  background: white;
  border-radius: 50%;
  padding: 15px;
  box-shadow: 0 8px 24px rgba(34, 163, 106, 0.15);
  display: flex;
  align-items: center;
  justify-content: center;
}

.finbud-hero-image {
  width: 100%;
  height: auto;
  object-fit: contain;
}

.animate-bounce {
  animation: float 3s ease-in-out infinite;
}

@keyframes float {
  0% { transform: translateY(0px); }
  50% { transform: translateY(-10px); }
  100% { transform: translateY(0px); }
}

.finbud-slogan {
  font-family: "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #22a36a;
  margin: 0 0 16px;
}

.finbud-hero-copy {
  font-family: "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 1.0625rem;
  line-height: 1.65;
  color: #2d3142;
  text-align: left;
  max-width: 100%;
}

.finbud-hero-copy :deep(em) {
  font-style: normal;
  font-weight: 600;
  color: #1a1d26;
}

.finbud-hero-copy :deep(.finbud-hero-hint) {
  display: block;
  margin-top: 8px;
  font-size: 0.9375rem;
  color: #5c6378;
}

.chat-frame-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  width: 100%;
  max-width: var(--content-max-width);
  margin: 0 auto;
  margin-bottom: 20px;
  padding: 20px var(--content-padding-horizontal);
  box-sizing: border-box;
  -webkit-overflow-scrolling: touch;
}

.messages-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 20px 0;
  width: 100%;
}

.message-wrapper {
  width: 100%;
}

.analysis-section {
  margin-bottom: 20px;
  padding: 15px;
  border-radius: 8px;
  background-color: #f9f9f9;
}

.analysis-section h2 {
  color: #1a1a1a;
  margin-bottom: 15px;
  font-size: 1.5em;
}

.analysis-section h3 {
  color: #3498db;
  margin: 15px 0 10px;
  font-size: 1.2em;
}

.analysis-section p {
  margin-bottom: 10px;
  line-height: 1.5;
}

.analysis-section ul {
  margin-left: 20px;
  margin-bottom: 15px;
}

.analysis-section li {
  margin-bottom: 5px;
}

.top-spacer {
  height: 100px;
  /* Or any height you desire to push content down */
}

.workflow-steps {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.workflow-step {
  display: flex;
  gap: 16px;
  width: 100%;
}

.step-icon {
  font-size: 24px;
  flex-shrink: 0;
  margin-top: 2px;
}

.step-content {
  flex: 1;
  border-radius: 12px;
  overflow: hidden;
  max-width: 100%;
  /* Ensure content doesn't overflow */
}

.step-header {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  background-color: var(--card-bg);
  border-radius: 12px;
}

.step-indicator {
  font-size: 12px;
  color: #9ca3af;
  margin-right: 10px;
}

.step-indicator.active {
  color: #f59e0b;
  animation: pulse 1.5s infinite;
}

.step-indicator.completed {
  color: #10b981;
}

.step-title {
  flex: 1;
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}

.step-body {
  background-color: var(--card-bg);
  border-radius: 0 0 12px 12px;
  padding: 16px;
  margin-top: 2px;
  max-width: 100%;
  /* Ensure content doesn't overflow */
  word-wrap: break-word;
  /* Allow text to wrap */
}

.step-message {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.processing-icon {
  animation: spin 2s linear infinite;
}

.completed-icon {
  color: #10b981;
}

.message-text {
  font-size: 15px;
  color: var(--text-primary);
  line-height: 1.5;
}

/* Slogan Message Styles */
.slogan-message-wrapper {
  display: flex;
  justify-content: center;
  align-items: center;
  margin: 32px 0;
  width: 100%;
}

.slogan-message-card {
  position: relative;
  background: white;
  padding: 40px;
  border-radius: 32px;
  text-align: center;
  border: 1px solid #E2E8F0;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.05);
  max-width: 400px;
  width: 90%;
  overflow: hidden;
}

.slogan-pulse {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 300px;
  height: 300px;
  background: radial-gradient(circle, rgba(59, 130, 246, 0.05) 0%, transparent 70%);
  border-radius: 50%;
  animation: slogan-pulse-anim 4s infinite alternate;
}

@keyframes slogan-pulse-anim {
  from { scale: 0.8; opacity: 0.5; }
  to { scale: 1.2; opacity: 1; }
}

.slogan-logo {
  width: 80px;
  height: 80px;
  margin-bottom: 24px;
  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.1));
}

.slogan-text {
  font-size: 1.5rem;
  font-weight: 900;
  color: #1E293B;
  letter-spacing: 0.1em;
  margin-bottom: 12px;
}

.slogan-sub {
  font-size: 0.95rem;
  color: #64748B;
  font-weight: 500;
  margin-bottom: 24px;
}

.slogan-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
  flex-wrap: wrap;
}

.slogan-btn {
  background: #F1F5F9;
  border: 1px solid #E2E8F0;
  padding: 10px 20px;
  border-radius: 99px;
  font-size: 0.9rem;
  font-weight: 700;
  color: #1E293B;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s;
}

.slogan-btn:hover {
  background: white;
  border-color: #3B82F6;
  color: #3B82F6;
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.1);
}

/* Confetti Cannon Effect */
.confetti-cannon {
  position: fixed;
  top: 50%;
  left: 50%;
  width: 1px;
  height: 1px;
  z-index: 9999;
  pointer-events: none;
}

.confetti-bit {
  position: absolute;
  width: 10px;
  height: 10px;
  background-color: #fce18a;
  top: 0;
  left: 0;
  opacity: 0;
  border-radius: 50%;
  animation: confetti-float 2s ease-out forwards;
}

@keyframes confetti-float {
  0% {
    transform: translate(0, 0) rotate(0deg);
    opacity: 1;
  }
  100% {
    transform: translate(calc(var(--x, 0) * 1px), calc(var(--y, 0) * 1px)) rotate(calc(var(--r, 0) * 1deg));
    opacity: 0;
  }
}

.animate-up {
  animation: fadeInUp 0.6s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes fadeInUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.chat-header-spirit {
  position: sticky;
  top: 0;
  left: 0;
  right: 0;
  height: 60px;
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
  pointer-events: none;
  background: linear-gradient(180deg, rgba(250, 251, 252, 0.9) 0%, rgba(250, 251, 252, 0) 100%);
  backdrop-filter: blur(10px);
}

.fixed-slogan-band {
  pointer-events: auto;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 18px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(59, 130, 246, 0.3);
  border-radius: 99px;
  box-shadow: 0 4px 15px rgba(59, 130, 246, 0.08);
  transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
  font-weight: 700;
  font-size: 0.8rem;
  letter-spacing: 0.12em;
  color: #3B82F6;
  white-space: nowrap;
  position: relative;
  overflow: hidden;
}

.fixed-slogan-band:hover {
  transform: translateY(-2px) scale(1.05);
  box-shadow: 0 15px 30px rgba(59, 130, 246, 0.2);
  background: white;
}

.breathing-indicator {
  width: 10px;
  height: 10px;
  background: #10B981;
  border-radius: 50%;
  box-shadow: 0 0 10px rgba(16, 185, 129, 0.5);
  animation: breathe 2s infinite ease-in-out;
}

@keyframes breathe {
  0% { transform: scale(1); opacity: 1; box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
  50% { transform: scale(1.4); opacity: 0.6; box-shadow: 0 0 0 10px rgba(16, 185, 129, 0); }
  100% { transform: scale(1); opacity: 1; box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
}

.spirit-sparkles {
  position: absolute;
  top: 0;
  left: -100%;
  width: 50%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.8), transparent);
  transform: skewX(-20deg);
  animation: sparkle-sweep 3s infinite;
}

@keyframes sparkle-sweep {
  0% { left: -100%; }
  20% { left: 150%; }
  100% { left: 150%; }
}

@media (max-width: 768px) {
  .chat-header-spirit {
    height: 50px;
  }
  .fixed-slogan-band {
    font-size: 0.75rem;
    padding: 6px 16px;
    letter-spacing: 0.1em;
  }
}

/* Quick Actions Style */
.quick-action-chips {
  display: flex;
  gap: 12px;
  margin-top: 2rem;
  flex-wrap: wrap;
  justify-content: center;
}

.action-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 24px;
  border-radius: 16px;
  border: 1px solid #E2E8F0;
  background: #fff;
  font-weight: 600;
  color: #1E293B;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.action-chip:hover {
  transform: translateY(-5px) scale(1.05);
  border-color: var(--agent-button-bg-color, #A78BFA);
  box-shadow: 0 10px 25px rgba(167, 139, 250, 0.15);
}

.game-chip { color: #A78BFA; }
.trend-chip { color: #4ADE80; }
.plan-chip { color: #60A5FA; }

.hero-decorative-blobs {
  position: absolute;
  width: 100%;
  height: 100%;
  top: 0;
  left: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: -1;
}

.hero-decorative-blobs::after {
  content: '';
  position: absolute;
  top: 20%;
  left: 10%;
  width: 300px;
  height: 300px;
  background: radial-gradient(circle, rgba(167, 139, 250, 0.15) 0%, rgba(167, 139, 250, 0) 70%);
  filter: blur(40px);
  animation: float-blob 10s infinite alternate;
}

@keyframes float-blob {
  from { transform: translate(0, 0); }
  to { transform: translate(50px, 30px); }
}

@keyframes spin {
  0% {
    transform: rotate(0deg);
  }

  100% {
    transform: rotate(360deg);
  }
}

.suggestion-wrapper {
  width: 100%;
  max-width: var(--content-max-width);
  margin: 0 auto;
  padding: 0 var(--content-padding-horizontal);
  box-sizing: border-box;
  flex-shrink: 0;
}

.chat-container :deep(.user-input-container) {
  flex-shrink: 0;
}
.fixed-slogan-band {
  position: sticky;
  top: 0;
  z-index: 1000;
  background: var(--bg-primary, rgba(248, 250, 255, 0.9));
  backdrop-filter: blur(8px);
  text-align: center;
  padding: 10px 0;
  font-weight: 800;
  color: var(--fin-speak-accent, #4ADE80);
  font-size: 0.95rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  border-bottom: 1px solid var(--border-color);
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.online-indicator {
  width: 10px;
  height: 10px;
  background-color: var(--fin-speak-accent, #4ADE80);
  border-radius: 50%;
  display: inline-block;
  box-shadow: 0 0 8px var(--fin-speak-accent, #4ADE80);
  animation: pulse-online 2s infinite cubic-bezier(0.66, 0, 0, 1);
}

@keyframes pulse-online {
  0% { box-shadow: 0 0 0 0 rgba(74, 222, 128, 0.7); }
  70% { box-shadow: 0 0 0 8px rgba(74, 222, 128, 0); }
  100% { box-shadow: 0 0 0 0 rgba(74, 222, 128, 0); }
}

:global(html.dark-mode) .fixed-slogan-band {
  background: var(--bg-primary, #1e1e2e);
}
.confetti-cannon {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 10000;
}

.confetti-bit {
  position: absolute;
  width: 12px;
  height: 12px;
  background: #A78BFA;
  top: -20px;
  border-radius: 2px;
  animation: confettiFall 4s linear infinite;
}

.confetti-bit:nth-child(3n) { background: #4ADE80; }
.confetti-bit:nth-child(3n+1) { background: #FF7A7A; }
.confetti-bit:nth-child(3n+2) { background: #60A5FA; }

@keyframes confettiFall {
  0% { transform: translateY(0) rotate(0deg); opacity: 1; }
  100% { transform: translateY(100vh) rotate(720deg); opacity: 0; }
}

/* Randomize positions */
.confetti-bit:nth-child(1) { left: 10%; animation-delay: 0s; }
.confetti-bit:nth-child(2) { left: 20%; animation-delay: 0.5s; }
.confetti-bit:nth-child(3) { left: 30%; animation-delay: 1s; }
.confetti-bit:nth-child(4) { left: 40%; animation-delay: 0.2s; }
.confetti-bit:nth-child(5) { left: 50%; animation-delay: 1.5s; }
.confetti-bit:nth-child(6) { left: 60%; animation-delay: 0.8s; }
.confetti-bit:nth-child(7) { left: 70%; animation-delay: 2s; }
.confetti-bit:nth-child(8) { left: 80%; animation-delay: 0.4s; }
.confetti-bit:nth-child(9) { left: 90%; animation-delay: 1.2s; }
.confetti-bit:nth-child(10) { left: 5%; animation-delay: 1.8s; }
</style>
