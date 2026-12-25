import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const componentsDir = dirname(fileURLToPath(import.meta.url));
const srcDir = dirname(componentsDir);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

// Code comments may talk about the backend; text shown to operators should say "hệ thống".
function withoutComments(line: string): string {
  const trimmed = line.trim();
  if (/^(\/\/|\*|\/\*|\{\/\*)/.test(trimmed)) return '';
  return line.replace(/\s\/\/.*$/, '');
}

test('screens and messages never show the developer word "backend" to operators', () => {
  const offenders = sourceFiles(srcDir).flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) =>
        /\bbackend\b/i.test(withoutComments(line))
          ? [`${relative(srcDir, file)}:${index + 1}: ${line.trim()}`]
          : [],
      ),
  );
  assert.deepEqual(offenders, []);
});

test('release orders are called "lệnh xuất hàng" everywhere, never "Release Order" or "Lệnh giao"', () => {
  const offenders = sourceFiles(srcDir).flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) => {
        // COREOR is the EDIFACT message type literally named "Container Release Order".
        const text = withoutComments(line).replace('COREOR Release Order', '');
        return /Release Order|Lệnh giao/i.test(text) ? [`${relative(srcDir, file)}:${index + 1}: ${line.trim()}`] : [];
      }),
  );
  assert.deepEqual(offenders, []);
});

test('movement orders and handovers use their Vietnamese names on screen', () => {
  const offenders = sourceFiles(srcDir)
    // mockData.ts is not imported by the app.
    .filter((file) => !file.endsWith('mockData.ts'))
    .flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          /Movement Order|\bHandover\b|\bHolds\b|\bExited\b|Readiness Checklist|& Readiness|Release Hold|\(Hold\)/.test(withoutComments(line))
            ? [`${relative(srcDir, file)}:${index + 1}: ${line.trim()}`]
            : [],
        ),
    );
  assert.deepEqual(offenders, []);
});

test('a yard bay is called "Bay" everywhere, as on the yard map', () => {
  const offenders = sourceFiles(srcDir).flatMap((file) =>
    readFileSync(file, 'utf8').split('\n').flatMap((line, index) =>
      /\bVịnh\b/.test(withoutComments(line)) ? [`${relative(srcDir, file)}:${index + 1}: ${line.trim()}`] : []));
  assert.deepEqual(offenders, []);
});

test('Vietnamese labels are not followed by an English gloss in brackets', () => {
  const offenders = sourceFiles(srcDir)
    // mockData.ts is not imported by the app.
    .filter((file) => !file.endsWith('mockData.ts'))
    .flatMap((file) =>
      readFileSync(file, 'utf8').split('\n').flatMap((line, index) =>
        /\((Gate Pass|Readiness Pass|IN_YARD|Container Lifecycle Events|Gate-in|Gate-out|Yard Staff|Truck Visit|OVERDUE|HIGH|MEDIUM|NORMAL|Yard Assign|Billing|Review POD|Urgency|Consignee|Readiness|Retry Transmission|Partner|Warehouse|EXITED|State Machine Lifecycle)\)/.test(withoutComments(line))
          ? [`${relative(srcDir, file)}:${index + 1}: ${line.trim()}`]
          : []));
  assert.deepEqual(offenders, []);
});

test('the dashboard and EDI screens use Vietnamese words', () => {
  const offenders = sourceFiles(srcDir)
    // mockData.ts is not imported by the app.
    .filter((file) => !file.endsWith('mockData.ts'))
    .flatMap((file) =>
      readFileSync(file, 'utf8').split('\n').flatMap((line, index) =>
        /Gate Appointment|Shipping Lines|Đã release|Dispatcher|Gate-in và Gate-out|Outbox EDI|^\s*(Outbox|Routes|Alerts|Templates)\s*$|Idempotency Key|Partner Target|Outbound Format|>Transport<|Transport \$|'ENABLED'|'Copy'|Gate (In|Out)<|từ API/.test(withoutComments(line))
          ? [`${relative(srcDir, file)}:${index + 1}: ${line.trim()}`]
          : []));
  assert.deepEqual(offenders, []);
});

test('the handover screen names states in Vietnamese, never by their code', () => {
  const offenders = readFileSync(join(componentsDir, 'HandoversView.tsx'), 'utf8').split('\n').flatMap((line, index) => {
    // Quoted codes are values the program compares; anything else is text on screen.
    const text = withoutComments(line).replace(/'[A-Z_]+'/g, '');
    return /READY_FOR_HANDOVER|EXITED|State Machine|API token/.test(text) ? [`${index + 1}: ${line.trim()}`] : [];
  });
  assert.deepEqual(offenders, []);
});
