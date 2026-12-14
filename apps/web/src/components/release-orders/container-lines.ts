// apps/web/src/components/release-orders/container-lines.ts
import { validateISO6346 } from '../../lib/iso6346';

export interface ContainerLinesResult {
  numbers: string[];
  errors: string[];
}

export function parseContainerLines(text: string): ContainerLinesResult {
  const rawLines = text.split('\n');
  const numbers: string[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    const cleaned = rawLines[i].replace(/\s/g, '').toUpperCase();
    if (!cleaned) continue;

    const { isValid, message } = validateISO6346(cleaned);
    if (!isValid) {
      errors.push(`Dòng ${lineNo}: ${message}`);
      continue;
    }
    if (seen.has(cleaned)) {
      errors.push(`Dòng ${lineNo}: ${cleaned} bị trùng.`);
      continue;
    }
    seen.set(cleaned, lineNo);
    numbers.push(cleaned);
  }

  return { numbers, errors };
}
