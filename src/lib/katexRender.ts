import katex from 'katex';

export type MathSegment =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'inline-math'; value: string; html: string }
  | { type: 'display-math'; value: string; html: string };

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return tex;
  }
}

/**
 * Tokenizes worksheet text into safe text, inline code (`...`), inline math ($...$),
 * and display math ($$...$$) segments without allowing arbitrary HTML injection.
 */
export function parseMathText(input: string): MathSegment[] {
  const segments: MathSegment[] = [];
  // Matches $$...$$ (multiline), $...$ (single line, non-empty), or `...`
  const tokenRegex = /(\$\$[\s\S]+?\$\$|\$(?!\s)([^\n$]+?)(?<!\s)\$|`([^`\n]+)`)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        value: input.slice(lastIndex, match.index),
      });
    }

    const raw = match[0];
    if (raw.startsWith('$$') && raw.endsWith('$$')) {
      const tex = raw.slice(2, -2).trim();
      segments.push({
        type: 'display-math',
        value: tex,
        html: renderKatexSafe(tex, true),
      });
    } else if (raw.startsWith('$') && raw.endsWith('$')) {
      const tex = raw.slice(1, -1).trim();
      segments.push({
        type: 'inline-math',
        value: tex,
        html: renderKatexSafe(tex, false),
      });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      segments.push({
        type: 'code',
        value: raw.slice(1, -1),
      });
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      type: 'text',
      value: input.slice(lastIndex),
    });
  }

  return segments;
}
