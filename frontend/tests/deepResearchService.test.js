import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import { DeepResearchService } from '../src/services/deepResearchService.js';
import { MECE_JSON_RESPONSE_SIMPLE, RESEARCH_BRIEF } from './mockData.js';

vi.mock('axios');
// LLM calls go through the backend client (follow-up questions); stubbed here.
vi.mock('../src/utils/api.js', () => ({
  default: { post: vi.fn(async () => ({ data: { text: '["Q1?","Q2?"]' } })), get: vi.fn() },
  API_BASE_URL: 'http://test',
}));
vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({ on: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: true })),
}));

const leaves = (node) => (node.goal ? [node] : (node.children || []).flatMap(leaves));

describe('DeepResearchService - MECE pipeline', () => {
  let service;
  let log;

  beforeEach(() => {
    vi.clearAllMocks();
    log = vi.fn();
    service = new DeepResearchService(log);
    service.finalArchitecture = MECE_JSON_RESPONSE_SIMPLE;
    service.researchBrief = RESEARCH_BRIEF;
    axios.post.mockImplementation(async (url, body) => {
      if (url.endsWith('/agents/search')) return { data: { links: ['http://mockurl.com/a'] } };
      if (url.endsWith('/agents/scrape')) return { data: { source: body.url, content: 'Scraped content.' } };
      if (url.endsWith('/agents/summarize-leaf')) return { data: { summary: 'Leaf summary.' } };
      if (url.endsWith('/agents/synthesize-branch')) return { data: { synthesis: 'Branch synthesis.' } };
      if (url.endsWith('/agents/compile-report')) return { data: { report: '## Mock Master Report' } };
      throw new Error(`No mock for ${url}`);
    });
  });

  it('searches and scrapes once per leaf task, then compiles the report', async () => {
    const result = await service.runMECEPipeline();
    const n = leaves(MECE_JSON_RESPONSE_SIMPLE.root).length;
    const calls = (suffix) => axios.post.mock.calls.filter(([u]) => u.endsWith(suffix)).length;

    expect(n).toBeGreaterThan(0);
    expect(calls('/agents/search')).toBe(n);
    expect(calls('/agents/scrape')).toBe(n);
    expect(calls('/agents/summarize-leaf')).toBeGreaterThanOrEqual(n);
    expect(calls('/agents/compile-report')).toBeGreaterThanOrEqual(1); // merge + final compile
    expect(axios.post).toHaveBeenCalledWith('http://test/agents/search', expect.objectContaining({ numLinks: 3 }));

    expect(log).toHaveBeenCalledWith('🚀 **Starting Deep Research Pipeline**');
    expect(log).toHaveBeenCalledWith('Step 6: Compiling Master Report...');
    expect(log).toHaveBeenCalledWith('✅ **Research Complete!**');
    expect(result.report).toContain('## Mock Master Report');
    expect(result.relevantQuestions).toEqual(['Q1?', 'Q2?']);
  });

  it('skips a task whose search fails and still finishes', async () => {
    let first = true;
    const base = axios.post.getMockImplementation();
    axios.post.mockImplementation(async (url, body) => {
      if (url.endsWith('/agents/search') && first) {
        first = false;
        throw new Error('search down');
      }
      return base(url, body);
    });
    const result = await service.runMECEPipeline();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Task failed'));
    expect(result.report).toContain('## Mock Master Report');
  });
});
