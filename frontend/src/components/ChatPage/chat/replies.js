// Fixed assistant replies in the two languages FinBud is used in. These used to
// be sent to the model to translate, one extra round-trip per reply; now only
// languages missing here are translated (see makeSay).
const REPLIES = {
  en: {
    signInToChat: "Sign in to chat with FinBud. Your conversations and money tools are saved to your account.",
    aiUnavailable: "I can't reach the AI service right now. Please try again in a moment.",
    playCatch: "Catch as many coins as you can! 💰",
    playTrivia: "Let's test your financial knowledge!",
    chart: "Here is the {symbol} chart you asked for.",
    needSymbol: "Which stock do you mean? Try a ticker like AAPL or TSLA.",
    needTrade: "Tell me the stock and the number of shares, for example \"buy 10 TSLA\".",
    trade: "I'll help you {side} {quantity} shares of {symbol}. Opening the stock simulator for you!",
    needAmount: "How much was it? For example: \"I spent 12 on lunch\".",
    signInForMoney: "Sign in to record income and expenses.",
    txSaved: "Recorded {kind} of {amount} for \"{description}\" ({category}). Your balance is now {balance}.",
    txFailed: "I couldn't save that transaction. Please try again from the Goals page.",
    income: "income",
    expense: "an expense",
    price: "{symbol} is trading at ${price} as of {time}. Would you like a detailed analysis?",
    priceFailed: "I couldn't get a price for {symbol} right now.",
    cryptoTitle: "Top 10 cryptocurrencies by market cap",
    cryptoFailed: "I couldn't load cryptocurrency prices right now.",
    realEstateTitle: "Sample listings near {area}",
    realEstateNote: "These are example listings for illustration, not live market data.",
    actions: "Here's what I can help with! Pick an action or ask me anything.",
    quizFailed: "I couldn't make a quiz on that topic. Let's try another one!",
    goal: "Opening your Goals page so you can add a goal.",
    signInForPortfolio: "Sign in to analyze your portfolio.",
    portfolioEmpty: "There's no portfolio data to analyze yet. Add holdings or transactions first.",
    portfolioFailed: "I couldn't analyze your portfolio right now. Please try again later.",
    followUp: "How can I save more?",
  },
  vi: {
    signInToChat: "Hãy đăng nhập để trò chuyện với FinBud. Cuộc trò chuyện và công cụ tài chính sẽ được lưu vào tài khoản của bạn.",
    aiUnavailable: "Mình chưa kết nối được dịch vụ AI. Bạn thử lại sau ít phút nhé.",
    playCatch: "Bắt càng nhiều đồng xu càng tốt nhé! 💰",
    playTrivia: "Cùng kiểm tra kiến thức tài chính của bạn nào!",
    chart: "Đây là biểu đồ {symbol} mà bạn yêu cầu.",
    needSymbol: "Bạn muốn xem cổ phiếu nào? Hãy thử mã như AAPL hoặc TSLA.",
    needTrade: "Hãy cho mình biết mã cổ phiếu và số lượng, ví dụ \"mua 10 TSLA\".",
    trade: "Mình sẽ giúp bạn {side} {quantity} cổ phiếu {symbol}. Đang mở trình mô phỏng giao dịch!",
    needAmount: "Khoản đó là bao nhiêu tiền? Ví dụ: \"Tôi tiêu 12 đô cho bữa trưa\".",
    signInForMoney: "Hãy đăng nhập để ghi lại thu nhập và chi tiêu.",
    txSaved: "Đã ghi {kind} {amount} cho \"{description}\" ({category}). Số dư hiện tại là {balance}.",
    txFailed: "Mình chưa lưu được giao dịch này. Bạn thử lại ở trang Mục tiêu nhé.",
    income: "thu nhập",
    expense: "chi tiêu",
    price: "{symbol} đang giao dịch ở mức ${price} lúc {time}. Bạn có muốn xem phân tích chi tiết không?",
    priceFailed: "Mình chưa lấy được giá của {symbol} lúc này.",
    cryptoTitle: "Top 10 tiền mã hóa theo vốn hóa",
    cryptoFailed: "Mình chưa tải được giá tiền mã hóa lúc này.",
    realEstateTitle: "Danh sách bất động sản mẫu gần {area}",
    realEstateNote: "Đây là danh sách minh họa, không phải dữ liệu thị trường thực.",
    actions: "Đây là những việc mình có thể giúp! Chọn một tác vụ hoặc hỏi mình bất cứ điều gì.",
    quizFailed: "Mình chưa tạo được câu đố về chủ đề này. Thử chủ đề khác nhé!",
    goal: "Đang mở trang Mục tiêu để bạn thêm mục tiêu mới.",
    signInForPortfolio: "Hãy đăng nhập để phân tích danh mục đầu tư.",
    portfolioEmpty: "Chưa có dữ liệu danh mục để phân tích. Hãy thêm cổ phiếu hoặc giao dịch trước.",
    portfolioFailed: "Mình chưa phân tích được danh mục lúc này. Bạn thử lại sau nhé.",
    followUp: "Làm sao để mình tiết kiệm được nhiều hơn?",
  },
};

const SIDES = { en: { buy: "buy", sell: "sell" }, vi: { buy: "mua", sell: "bán" } };

const fill = (template, vars = {}) => template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

/** Language code from a route ("vi", "en", ...); anything else is treated as English text to translate. */
export function langOf(route) {
  const code = (route?.languageCode || "").toLowerCase();
  if (code) return code;
  return /vietnam/i.test(route?.language || "") ? "vi" : "en";
}

/** Synchronous lookup: the reply in `lang` if available, else English. */
export function reply(key, lang = "en", vars = {}) {
  const table = REPLIES[lang] || REPLIES.en;
  const v = { ...vars };
  if (v.side) v.side = (SIDES[lang] || SIDES.en)[v.side] || v.side;
  if (key === "txSaved" && v.kind) v.kind = table[v.kind] || v.kind;
  return fill(table[key] ?? REPLIES.en[key] ?? key, v);
}

/**
 * Returns say(key, vars): the reply in the user's language. Only languages
 * without a table (not en/vi) cost a translation call.
 */
export function makeSay(lang, language, translate) {
  return async (key, vars) => {
    const text = reply(key, lang, vars);
    if (REPLIES[lang] || !translate) return text;
    try {
      const out = await translate(text, language);
      return out?.trim() || text;
    } catch {
      return text;
    }
  };
}

/** "$1,234.50", "-$12.50" */
export const formatMoney = (n) => {
  const x = Number(n);
  if (!Number.isFinite(x)) return "?";
  const abs = Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${x < 0 ? "-" : ""}$${abs}`;
};

export const hasReplies = (lang) => Boolean(REPLIES[lang]);

// Vietnamese letters with tone marks or ă/â/đ/ê/ô/ơ/ư. Used only when the router
// can't run (signed-out users, AI unavailable).
const VI_CHARS = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
export const guessLang = (text) => (VI_CHARS.test(String(text || "")) ? "vi" : "en");
