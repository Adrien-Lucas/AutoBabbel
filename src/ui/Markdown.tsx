import type { ComponentChildren } from 'preact';

/**
 * A small, safe Markdown renderer for text written by the AI: paragraphs, line
 * breaks, headings, lists, tables, quotes, code, bold and italics. It builds
 * elements, never HTML strings, so nothing in the text can inject markup.
 * Links and images are left as plain text.
 */

const INLINE = /(`[^`\n]+`|\*\*(?:[^*\n]|\*(?!\*))+?\*\*|\*[^*\s](?:[^*\n]*[^*\s])?\*)/g;

export function inline(text: string): ComponentChildren[] {
  return text.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**')) return <strong key={i}>{inline(part.slice(2, -2))}</strong>;
    return <em key={i}>{inline(part.slice(1, -1))}</em>;
  });
}

const BULLET = /^\s*[-*•·–]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*(#{1,4})\s+(.*)$/;
const ROW = /^\s*\|(.+)\|\s*$/;
const DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const RULE = /^\s*([-*_])\s*(\1\s*){2,}$/;
const FENCE = /^\s*```/;

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'h'; text: string }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'code'; lines: string[] }
  | { kind: 'hr' };

export function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  const isStart = (line: string) =>
    !line.trim() || FENCE.test(line) || HEADING.test(line) || BULLET.test(line) || NUMBER.test(line) || line.trimStart().startsWith('>') || RULE.test(line);

  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
    } else if (FENCE.test(line)) {
      const code: string[] = [];
      for (i++; i < lines.length && !FENCE.test(lines[i]!); i++) code.push(lines[i]!);
      i++;
      blocks.push({ kind: 'code', lines: code });
    } else if (RULE.test(line)) {
      blocks.push({ kind: 'hr' });
      i++;
    } else if (HEADING.test(line)) {
      blocks.push({ kind: 'h', text: HEADING.exec(line)![2]! });
      i++;
    } else if (ROW.test(line) && DIVIDER.test(lines[i + 1] ?? '')) {
      const head = cells(line);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && ROW.test(lines[i]!); i++) rows.push(cells(lines[i]!));
      blocks.push({ kind: 'table', head, rows });
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const pattern = BULLET.test(line) ? BULLET : NUMBER;
      const items: string[] = [];
      for (; i < lines.length && lines[i]!.trim(); i++) {
        const match = pattern.exec(lines[i]!);
        if (match) items.push(match[1]!);
        else if (isStart(lines[i]!)) break;
        // A wrapped line belongs to the item above.
        else items[items.length - 1] += `\n${lines[i]!.trim()}`;
      }
      blocks.push({ kind: pattern === BULLET ? 'ul' : 'ol', items });
    } else if (line.trimStart().startsWith('>')) {
      const quote: string[] = [];
      for (; i < lines.length && lines[i]!.trimStart().startsWith('>'); i++) quote.push(lines[i]!.trimStart().replace(/^>\s?/, ''));
      blocks.push({ kind: 'quote', lines: quote });
    } else {
      const para: string[] = [line.trim()];
      for (i++; i < lines.length && !isStart(lines[i]!) && !(ROW.test(lines[i]!) && DIVIDER.test(lines[i + 1] ?? '')); i++) para.push(lines[i]!.trim());
      blocks.push({ kind: 'p', lines: para });
    }
  }
  return blocks;
}

/** Lines of one block, with a line break between them. */
function withBreaks(lines: string[]): ComponentChildren[] {
  return lines.flatMap((l, i) => (i === 0 ? inline(l) : [<br key={`br${i}`} />, ...inline(l)]));
}

export function Markdown({ text, lang }: { text: string; lang?: string }) {
  return (
    <div class="md" lang={lang}>
      {parseBlocks(text).map((b, i) => {
        switch (b.kind) {
          case 'p':
            return <p key={i}>{withBreaks(b.lines)}</p>;
          case 'h':
            return <h3 key={i}>{inline(b.text)}</h3>;
          case 'ul':
            return <ul key={i}>{b.items.map((item, j) => <li key={j}>{withBreaks(item.split('\n'))}</li>)}</ul>;
          case 'ol':
            return <ol key={i}>{b.items.map((item, j) => <li key={j}>{withBreaks(item.split('\n'))}</li>)}</ol>;
          case 'quote':
            return <blockquote key={i}>{withBreaks(b.lines)}</blockquote>;
          case 'code':
            return <pre key={i}>{b.lines.join('\n')}</pre>;
          case 'hr':
            return <hr key={i} />;
          case 'table':
            return (
              <div class="md-table" key={i}>
                <table>
                  <thead>
                    <tr>{b.head.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r}>{b.head.map((_, j) => <td key={j}>{inline(row[j] ?? '')}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
