import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import overviewDoc from '../../docs/01-project-overview.md?raw';
import userGuideDoc from '../../docs/02-user-guide.md?raw';
import techArchDoc from '../../docs/03-tech-architecture.md?raw';
import skillsDoc from '../../docs/04-engineering-skills.md?raw';
import type { Locale } from '../i18n/translations';

export interface ProjectDocsDrawerProps {
  readonly locale?: Locale;
}

export interface ProjectDocItem {
  readonly id: string;
  readonly fileName: string;
  readonly tabLabel: string;
  readonly tabSubEn: string;
  readonly content: string;
}

export const PROJECT_DOCS: readonly ProjectDocItem[] = [
  {
    id: 'overview',
    fileName: 'docs/01-project-overview.md',
    tabLabel: '01 Tổng Quan',
    tabSubEn: 'Overview',
    content: overviewDoc,
  },
  {
    id: 'user-guide',
    fileName: 'docs/02-user-guide.md',
    tabLabel: '02 Hướng Dẫn',
    tabSubEn: 'User Guide',
    content: userGuideDoc,
  },
  {
    id: 'tech-arch',
    fileName: 'docs/03-tech-architecture.md',
    tabLabel: '03 Công Nghệ',
    tabSubEn: 'Tech & Arch',
    content: techArchDoc,
  },
  {
    id: 'skills',
    fileName: 'docs/04-engineering-skills.md',
    tabLabel: '04 Kỹ Năng',
    tabSubEn: 'Skills Matrix',
    content: skillsDoc,
  },
];

type TableAlign = 'left' | 'center' | 'right';

type MarkdownBlock =
  | { readonly type: 'heading'; readonly level: 1 | 2 | 3 | 4; readonly text: string; readonly slug: string }
  | { readonly type: 'hr' }
  | { readonly type: 'code'; readonly lang: string; readonly code: string }
  | { readonly type: 'blockquote'; readonly lines: readonly string[] }
  | { readonly type: 'table'; readonly headers: readonly string[]; readonly aligns: readonly TableAlign[]; readonly rows: ReadonlyArray<readonly string[]> }
  | { readonly type: 'ul'; readonly items: readonly string[] }
  | { readonly type: 'ol'; readonly items: readonly string[] }
  | { readonly type: 'paragraph'; readonly text: string };

interface ParsedDocument {
  readonly blocks: readonly MarkdownBlock[];
  readonly sections: ReadonlyArray<{ readonly slug: string; readonly label: string }>;
}

function slugifyHeading(text: string, index: number): string {
  const cleaned = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned ? `doc-sec-${cleaned}-${index}` : `doc-sec-${index}`;
}

function splitTableRow(rawLine: string): string[] {
  const trimmed = rawLine.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let buf = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      buf += '|';
      i += 1;
    } else if (ch === '|') {
      cells.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  cells.push(buf.trim());
  return cells;
}

function isTableSeparatorRow(line: string): boolean {
  const t = line.trim();
  if (!t.includes('|') || !t.includes('-')) return false;
  const cells = splitTableRow(t);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c.trim()));
}

function parseTableAligns(line: string): TableAlign[] {
  return splitTableRow(line).map((cell) => {
    const c = cell.trim();
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function parseMarkdownDocument(rawMarkdown: string): ParsedDocument {
  const normalized = rawMarkdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  const sections: Array<{ slug: string; label: string }> = [];

  let i = 0;
  let secCounter = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([a-zA-Z0-9_-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // ATX Headings (#..####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      const slug = slugifyHeading(text, secCounter);
      secCounter += 1;
      blocks.push({ type: 'heading', level, text, slug });
      if (level === 2) {
        const shortLabel = text.split(' / ')[0].trim();
        sections.push({ slug, label: shortLabel });
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Markdown pipe table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorRow(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const aligns = parseTableAligns(lines[i + 1]);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes('|')) break;
        rows.push(splitTableRow(rowLine));
        i += 1;
      }
      blocks.push({ type: 'table', headers, aligns, rows });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (join consecutive plain text lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        /^```/.test(next) ||
        /^#{1,4}\s+/.test(next) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        next.startsWith('>') ||
        /^[-*]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        (next.includes('|') && i + 1 < lines.length && isTableSeparatorRow(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return { blocks, sections };
}

function isSafeHref(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('#');
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx}`;
    tokenIdx += 1;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={key} className="docs-inline-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="docs-strong">
          {renderInlineMarkdown(token.slice(2, -2), `${key}-b`)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="docs-em">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        if (isSafeHref(href)) {
          const isExternal = href.startsWith('http://') || href.startsWith('https://');
          nodes.push(
            <a
              key={key}
              href={href}
              className="docs-link"
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noopener noreferrer' : undefined}
            >
              {label}
            </a>,
          );
        } else {
          nodes.push(label);
        }
      } else {
        nodes.push(token);
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export const ProjectDocsDrawer: React.FC<ProjectDocsDrawerProps> = ({ locale = 'en' }) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  const isVi = locale === 'vi';
  const activeDoc = PROJECT_DOCS[activeIndex] ?? PROJECT_DOCS[0];

  const parsedDoc = useMemo(() => parseMarkdownDocument(activeDoc.content), [activeDoc.content]);

  // Dispatch WebGL background pause so reading docs consumes 0% GPU
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }));
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }));
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }));
      }
    };
  }, []);

  // Lock body scroll & close cleanly on Escape while drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen]);

  // Reset scroll top when switching tabs
  useEffect(() => {
    if (isOpen && bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [activeIndex, isOpen]);

  const handleCopyMarkdown = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(activeDoc.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleJumpSection = (slug: string): void => {
    const container = bodyScrollRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`#${CSS.escape(slug)}`);
    if (target) {
      target.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  };

  const drawerModal = isOpen ? (
    <div
      className="docs-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setIsOpen(false);
        }
      }}
    >
      <section
        className="docs-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={isVi ? 'Tài Liệu Kỹ Thuật Dự Án' : 'Project Technical Documentation Reader'}
        data-testid="project-docs-drawer"
      >
        <header className="docs-modal-header">
          <div className="docs-header-meta">
            <span className="docs-eyebrow">
              {isVi ? 'HỒ SƠ KỸ THUẬT // AETHER VOICE DUPLEX' : 'ENGINEERING DOSSIER // AETHER VOICE DUPLEX'}
            </span>
            <span className="docs-file-pill">{activeDoc.fileName}</span>
          </div>

          <div className="docs-header-actions">
            <button
              type="button"
              className={`docs-action-btn ${copied ? 'copied' : ''}`}
              onClick={() => void handleCopyMarkdown()}
            >
              {copied
                ? isVi
                  ? 'Đã sao chép'
                  : 'Copied MD'
                : isVi
                  ? 'Sao chép Markdown'
                  : 'Copy Markdown'}
            </button>
            <button
              type="button"
              className="docs-close-btn"
              onClick={() => setIsOpen(false)}
              aria-label={isVi ? 'Đóng tài liệu' : 'Close documentation'}
            >
              ESC
            </button>
          </div>
        </header>

        <nav className="docs-tab-strip" role="tablist" aria-label="Documentation Sections">
          {PROJECT_DOCS.map((doc, idx) => {
            const selected = idx === activeIndex;
            return (
              <button
                key={doc.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`docs-tab-btn ${selected ? 'active' : ''}`}
                data-testid={`project-docs-tab-${idx}`}
                onClick={() => {
                  setActiveIndex(idx);
                  setCopied(false);
                }}
              >
                <span className="docs-tab-main">{doc.tabLabel}</span>
                <span className="docs-tab-sub">{doc.tabSubEn}</span>
              </button>
            );
          })}
        </nav>

        {parsedDoc.sections.length > 0 && (
          <div className="docs-jump-strip" aria-label="Quick Section Navigation">
            <span className="docs-jump-kicker">{isVi ? 'ĐI NHANH:' : 'JUMP:'}</span>
            {parsedDoc.sections.map((sec) => (
              <button
                key={sec.slug}
                type="button"
                className="docs-jump-chip"
                onClick={() => handleJumpSection(sec.slug)}
              >
                {sec.label}
              </button>
            ))}
          </div>
        )}

        <div ref={bodyScrollRef} className="docs-body-scroll">
          <article className="docs-markdown-body">
            {parsedDoc.blocks.map((block, bIdx) => {
              const key = `${activeDoc.id}-b-${bIdx}`;
              switch (block.type) {
                case 'heading': {
                  if (block.level === 1) {
                    return (
                      <h1 key={key} id={block.slug} className="docs-h1">
                        {renderInlineMarkdown(block.text, key)}
                      </h1>
                    );
                  }
                  if (block.level === 2) {
                    return (
                      <h2 key={key} id={block.slug} className="docs-h2">
                        {renderInlineMarkdown(block.text, key)}
                      </h2>
                    );
                  }
                  if (block.level === 3) {
                    return (
                      <h3 key={key} id={block.slug} className="docs-h3">
                        {renderInlineMarkdown(block.text, key)}
                      </h3>
                    );
                  }
                  return (
                    <h4 key={key} id={block.slug} className="docs-h4">
                      {renderInlineMarkdown(block.text, key)}
                    </h4>
                  );
                }
                case 'hr':
                  return <hr key={key} className="docs-hr" />;
                case 'blockquote':
                  return (
                    <blockquote key={key} className="docs-blockquote">
                      {block.lines.map((line, lIdx) => (
                        <p key={`${key}-q-${lIdx}`} className="docs-quote-line">
                          {renderInlineMarkdown(line, `${key}-q-${lIdx}`)}
                        </p>
                      ))}
                    </blockquote>
                  );
                case 'code':
                  return (
                    <div key={key} className="docs-code-wrap">
                      <div className="docs-code-lang">{block.lang.toUpperCase()}</div>
                      <pre className="docs-code-block">
                        <code>{block.code}</code>
                      </pre>
                    </div>
                  );
                case 'table':
                  return (
                    <div key={key} className="docs-table-wrap">
                      <table className="docs-table">
                        <thead>
                          <tr>
                            {block.headers.map((h, cIdx) => (
                              <th
                                key={`${key}-th-${cIdx}`}
                                style={{ textAlign: block.aligns[cIdx] ?? 'left' }}
                              >
                                {renderInlineMarkdown(h, `${key}-th-${cIdx}`)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {block.rows.map((row, rIdx) => (
                            <tr key={`${key}-tr-${rIdx}`}>
                              {block.headers.map((_, cIdx) => (
                                <td
                                  key={`${key}-td-${rIdx}-${cIdx}`}
                                  style={{ textAlign: block.aligns[cIdx] ?? 'left' }}
                                >
                                  {renderInlineMarkdown(row[cIdx] ?? '', `${key}-td-${rIdx}-${cIdx}`)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                case 'ul':
                  return (
                    <ul key={key} className="docs-ul">
                      {block.items.map((item, iIdx) => (
                        <li key={`${key}-li-${iIdx}`}>
                          {renderInlineMarkdown(item, `${key}-li-${iIdx}`)}
                        </li>
                      ))}
                    </ul>
                  );
                case 'ol':
                  return (
                    <ol key={key} className="docs-ol">
                      {block.items.map((item, iIdx) => (
                        <li key={`${key}-oli-${iIdx}`}>
                          {renderInlineMarkdown(item, `${key}-oli-${iIdx}`)}
                        </li>
                      ))}
                    </ol>
                  );
                case 'paragraph':
                default:
                  return (
                    <p key={key} className="docs-p">
                      {renderInlineMarkdown(block.text, key)}
                    </p>
                  );
              }
            })}
          </article>
        </div>

        <footer className="docs-modal-footer">
          <span>
            {isVi
              ? 'WebGL 3D tự động tạm dừng (0% GPU) khi đang đọc tài liệu'
              : 'Background WebGL2 paused (0% GPU) while reading dossier'}
          </span>
          <span>4 / 4 STANDALONE MARKDOWN DOCS</span>
        </footer>
      </section>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        className={`docs-launcher-btn ${isOpen ? 'active' : ''}`}
        data-testid="project-docs-launcher"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title={isVi ? 'Mở Hồ Sơ Kỹ Thuật & Hướng Dẫn (4 Tài Liệu)' : 'Open Project Docs & Engineering Dossier'}
        onClick={() => setIsOpen(true)}
      >
        <span className="docs-launcher-dot" aria-hidden="true" />
        <span>{isVi ? 'Tài Liệu' : 'Docs & Tech'}</span>
      </button>
      {drawerModal && typeof document !== 'undefined' ? createPortal(drawerModal, document.body) : null}
    </>
  );
};

export default ProjectDocsDrawer;
