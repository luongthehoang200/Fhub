import { HumanMessage, ToolMessage } from "@langchain/core/messages";
import { messageText, toolOutputText, truncate } from "./text.js";
import { tokensOf } from "../../modules/llm/budget.js";

/**
 * A ReAct-style tool-calling loop: the model either calls tools or answers.
 * Written out (instead of a prebuilt agent) so limits are explicit:
 * - at most `maxSteps` model turns, then one forced final answer without tools
 * - every tool call and its (truncated) output is recorded as evidence
 *
 * @returns {{ answer: string, evidence: Array<{tool,args,output}>, tokens: number, steps: number }}
 */
export async function runToolLoop({ model, tools, messages, maxSteps = 6, onToolCall, signal }) {
  const bound = model.bindTools(tools);
  const byName = new Map(tools.map((t) => [t.name, t]));
  const transcript = [...messages];
  const evidence = [];
  let tokens = 0;

  for (let step = 1; step <= maxSteps; step += 1) {
    const ai = await bound.invoke(transcript, { signal });
    tokens += tokensOf(ai);
    transcript.push(ai);
    const calls = ai.tool_calls || [];
    if (!calls.length) return { answer: messageText(ai), evidence, tokens, steps: step };

    const results = await Promise.all(
      calls.map(async (call) => {
        onToolCall?.({ name: call.name, args: call.args });
        const tool = byName.get(call.name);
        let output;
        if (!tool) output = `Error: unknown tool "${call.name}"`;
        else {
          try {
            output = toolOutputText(await tool.invoke(call.args, { signal }));
          } catch (err) {
            output = `Error: ${err.message}`;
          }
        }
        evidence.push({ tool: call.name, args: call.args, output: truncate(output, 8000) });
        return new ToolMessage({ content: truncate(output, 12_000), tool_call_id: call.id, name: call.name });
      })
    );
    transcript.push(...results);
  }

  // Step limit reached: answer from what was gathered, with no more tool calls.
  const final = await model.invoke(
    [...transcript, new HumanMessage("Step limit reached. Answer now using only the tool results above.")],
    { signal }
  );
  tokens += tokensOf(final);
  return { answer: messageText(final), evidence, tokens, steps: maxSteps + 1 };
}
