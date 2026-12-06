import { describe, expect, it } from 'vitest';
import overviewDoc from '../../../docs/01-project-overview.md?raw';
import userGuideDoc from '../../../docs/02-user-guide.md?raw';
import techArchDoc from '../../../docs/03-tech-architecture.md?raw';
import skillsDoc from '../../../docs/04-engineering-skills.md?raw';
import { PROJECT_DOCS } from '../ProjectDocsDrawer';

const EMOJI_OR_DINGBAT_RX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\p{Extended_Pictographic}]/u;
const RAW_HTML_INJECTION_RX = /<(script|iframe|object|embed|svg|img)\b|javascript:|on(error|load|click)\s*=/i;

describe('Wave 18 Project Documentation Dossier (4 Standalone Markdown Docs)', () => {
  const docs = [
    { name: '01-project-overview.md', content: overviewDoc },
    { name: '02-user-guide.md', content: userGuideDoc },
    { name: '03-tech-architecture.md', content: techArchDoc },
    { name: '04-engineering-skills.md', content: skillsDoc },
  ] as const;

  it('loads all 4 standalone markdown docs non-empty and registers them in PROJECT_DOCS', () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    for (let i = 0; i < docs.length; i += 1) {
      const text = docs[i].content.replace(/^\uFEFF/, '');
      expect(text.trim().length, `${docs[i].name} should be substantial`).toBeGreaterThan(2000);
      expect(text.startsWith('# '), `${docs[i].name} should begin with an H1 heading`).toBe(true);
      expect(PROJECT_DOCS[i].content).toBe(docs[i].content);
    }
  });

  it('contains factual project-specific architecture, Living World, and DSP sections', () => {
    expect(overviewDoc).toContain('aether-voice-duplex');
    expect(overviewDoc).toContain('255.0 ms');
    expect(overviewDoc).toContain('980.0 ms');
    expect(overviewDoc).toContain('Human Caller Booth');
    expect(overviewDoc).toContain('AI Voice Host');

    expect(userGuideDoc).toContain('Human Caller');
    expect(userGuideDoc).toContain('AI Voice Host');
    expect(userGuideDoc).toContain('<300ms');
    expect(userGuideDoc).toContain('NetEQ');
    expect(userGuideDoc).toContain('26 dB');
    expect(userGuideDoc).toContain('Native S2S');

    expect(techArchDoc).toContain('^18.3.1');
    expect(techArchDoc).toContain('^0.170.0');
    expect(techArchDoc).toContain('0` PointLights');
    expect(techArchDoc).toContain('SwiftShader');
    expect(techArchDoc).toContain('tvt:pause-bg-webgl');
    expect(techArchDoc).toContain('Content-Security-Policy');

    expect(skillsDoc).toContain('ITU-T G.107');
    expect(skillsDoc).toContain('RFC 3550');
    expect(skillsDoc).toContain('Lehmer LCG');
    expect(skillsDoc).toContain('Semantic EOQ');
  });

  it('contains zero UI emojis, zero dingbats, and zero raw HTML injection vectors', () => {
    for (const doc of docs) {
      expect(EMOJI_OR_DINGBAT_RX.test(doc.content), `Emoji/dingbat found in ${doc.name}`).toBe(false);
      expect(RAW_HTML_INJECTION_RX.test(doc.content), `Raw HTML vector found in ${doc.name}`).toBe(false);
    }
  });

  it('structures every standalone doc with multiple H2 sections and Markdown tables', () => {
    for (const doc of docs) {
      const h2Matches = doc.content.match(/^##\s+.+$/gm) ?? [];
      expect(h2Matches.length, `${doc.name} should have >= 3 H2 sections`).toBeGreaterThanOrEqual(3);
      expect(doc.content.includes('| --- |'), `${doc.name} should include structured comparison tables`).toBe(true);
    }
  });
});
