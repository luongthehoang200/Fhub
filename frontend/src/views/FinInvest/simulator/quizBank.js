// A small, fixed question bank for the simulator's Quiz tab. Each question has
// English and Vietnamese text; `answer` is the index of the correct option.
export const QUIZ = [
  {
    en: { q: "What does buying one share of a company give you?", options: ["A loan to the company", "A small piece of ownership", "A fixed interest payment", "A guaranteed dividend"], why: "A share is a slice of ownership; dividends are never guaranteed." },
    vi: { q: "Mua một cổ phiếu của công ty mang lại cho bạn điều gì?", options: ["Một khoản cho công ty vay", "Một phần nhỏ quyền sở hữu", "Lãi suất cố định", "Cổ tức được đảm bảo"], why: "Cổ phiếu là một phần quyền sở hữu; cổ tức không bao giờ được đảm bảo." },
    answer: 1,
  },
  {
    en: { q: "A stock's P/E ratio of 30 means…", options: ["It pays 30% dividends", "Its price is 30 times its yearly earnings per share", "It rose 30% this year", "It has 30 million shares"], why: "P/E = price ÷ earnings per share." },
    vi: { q: "Hệ số P/E bằng 30 nghĩa là…", options: ["Cổ tức 30%", "Giá gấp 30 lần lợi nhuận mỗi cổ phiếu trong năm", "Tăng 30% trong năm nay", "Có 30 triệu cổ phiếu"], why: "P/E = giá ÷ lợi nhuận trên mỗi cổ phiếu." },
    answer: 1,
  },
  {
    en: { q: "Why do investors diversify?", options: ["To guarantee profits", "To lower the damage any single holding can do", "To avoid paying taxes", "To trade more often"], why: "Spreading money across holdings reduces the impact of one bad pick." },
    vi: { q: "Vì sao nhà đầu tư đa dạng hóa?", options: ["Để chắc chắn có lãi", "Để giảm thiệt hại từ một khoản đầu tư", "Để tránh thuế", "Để giao dịch nhiều hơn"], why: "Chia tiền ra nhiều khoản giúp giảm ảnh hưởng của một lựa chọn tồi." },
    answer: 1,
  },
  {
    en: { q: "You buy at $100 and the price is now $80. What is your unrealized loss per share?", options: ["$0, until you sell", "$20", "$80", "20% of $80"], why: "Unrealized means not sold yet: the loss is $20 per share on paper." },
    vi: { q: "Bạn mua ở $100 và giá hiện tại là $80. Lỗ chưa thực hiện mỗi cổ phiếu là bao nhiêu?", options: ["$0, cho đến khi bán", "$20", "$80", "20% của $80"], why: "Chưa thực hiện nghĩa là chưa bán: trên giấy bạn lỗ $20 mỗi cổ phiếu." },
    answer: 1,
  },
  {
    en: { q: "What is an index fund?", options: ["A fund that picks a few hot stocks", "A fund that tracks a market index like the S&P 500", "A savings account", "A government bond"], why: "Index funds hold the stocks in an index, usually at low cost." },
    vi: { q: "Quỹ chỉ số là gì?", options: ["Quỹ chọn vài cổ phiếu nóng", "Quỹ mô phỏng một chỉ số như S&P 500", "Tài khoản tiết kiệm", "Trái phiếu chính phủ"], why: "Quỹ chỉ số nắm giữ các cổ phiếu trong chỉ số, thường với chi phí thấp." },
    answer: 1,
  },
  {
    en: { q: "A 50% loss needs what gain to get back to even?", options: ["50%", "75%", "100%", "25%"], why: "From $50 back to $100 is a 100% gain." },
    vi: { q: "Lỗ 50% cần tăng bao nhiêu để hòa vốn?", options: ["50%", "75%", "100%", "25%"], why: "Từ $50 về lại $100 là tăng 100%." },
    answer: 2,
  },
];

/** The question at `index` in the given language, with options and the correct index. */
export function quizQuestion(index, lang = "en") {
  const item = QUIZ[((index % QUIZ.length) + QUIZ.length) % QUIZ.length];
  const t = item[lang] || item.en;
  return { text: t.q, options: t.options, answer: item.answer, why: t.why };
}
