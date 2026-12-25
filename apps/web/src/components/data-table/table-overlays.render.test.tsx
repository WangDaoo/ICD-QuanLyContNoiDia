// apps/web/src/components/data-table/table-overlays.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfirmDialog, confirmInputError } from './ConfirmDialog';
import { RowDrawer } from './RowDrawer';
import { TableNotice } from './TableNotice';

test('the row drawer labels its dialog with the title', () => {
  const html = renderToStaticMarkup(
    <RowDrawer title="Chuyến TV-001" onClose={() => {}} footer={<button type="button">Lưu</button>}>
      <p>Nội dung chuyến</p>
    </RowDrawer>,
  );
  const labelledBy = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)?.[1];
  assert.ok(labelledBy, 'dialog is labelled');
  assert.ok(html.includes(`<h3 id="${labelledBy}"`));
  assert.ok(html.includes('Chuyến TV-001'));
  assert.ok(html.includes('>Đóng</button>'));
  assert.ok(html.includes('Nội dung chuyến'));
  assert.match(html, /<footer[^>]*><button type="button">Lưu<\/button><\/footer>/);
  assert.doesNotMatch(
    renderToStaticMarkup(<RowDrawer title="X" onClose={() => {}}>x</RowDrawer>),
    /<footer/,
  );
});

test('the confirm dialog asks for a labelled reason with a danger button', () => {
  const html = renderToStaticMarkup(
    <ConfirmDialog
      title="Huỷ chuyến xe"
      message="Chuyến TV-001 sẽ bị huỷ."
      confirmLabel="Huỷ chuyến"
      tone="danger"
      input={{ label: 'Lý do huỷ', required: true, multiline: true, maxLength: 255 }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  const inputId = html.match(/<label for="([^"]+)"[^>]*>Lý do huỷ\*<\/label>/)?.[1];
  assert.ok(inputId, 'reason has a label');
  assert.match(html, new RegExp(`<textarea id="${inputId}"`));
  assert.ok(html.includes('>Quay lại</button>'));
  assert.match(html, /<button type="submit"[^>]*bg-rose-600[^>]*>Huỷ chuyến<\/button>/);
});

test('the confirm dialog locks its buttons while pending', () => {
  const html = renderToStaticMarkup(
    <ConfirmDialog title="Xác nhận" message="?" confirmLabel="Đồng ý" pending onConfirm={() => {}} onCancel={() => {}} />,
  );
  assert.ok(html.includes('Đang xử lý…'));
  assert.equal((html.match(/disabled=""/g) ?? []).length, 2);
});

test('notices use alert for errors, status otherwise, and can be closed', () => {
  const error = renderToStaticMarkup(<TableNotice tone="error" message="Lỗi" onClose={() => {}} />);
  assert.match(error, /role="alert"/);
  const success = renderToStaticMarkup(
    <TableNotice
      tone="success"
      message="Đã nhập cổng."
      onClose={() => {}}
      action={{ label: 'Mở EIR', onClick: () => {} }}
    />,
  );
  assert.match(success, /role="status"/);
  assert.ok(success.includes('aria-label="Đóng thông báo"'));
  assert.ok(success.includes('>Mở EIR</button>'));
});

test('the confirm dialog renders datetime-local input and skips type when unset', () => {
  const withType = renderToStaticMarkup(
    <ConfirmDialog
      title="Duyệt lệnh"
      message="Duyệt?"
      confirmLabel="Duyệt"
      input={{ label: 'Hạn lệnh', type: 'datetime-local', required: true }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  assert.match(withType, /<input[^>]*type="datetime-local"/);

  const withoutType = renderToStaticMarkup(
    <ConfirmDialog
      title="Huỷ"
      message="?"
      confirmLabel="Huỷ"
      input={{ label: 'Lý do', required: true }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  // Chỉ tìm trong thẻ <input ... > (không phải <button type="submit">)
  const inputTag = withoutType.match(/<input\s[^>]+>/)?.[0] ?? '';
  assert.doesNotMatch(inputTag, /\btype="/);
});

test('confirmInputError: required checked before validate; validate receives trimmed value; no input → null', () => {
  const validate = (v: string): string | null => (v === 'ok' ? null : 'không hợp lệ');
  // required ngăn trước khi validate được gọi
  assert.equal(
    confirmInputError({ label: 'Lý do', required: true, validate }, '  '),
    'Vui lòng nhập lý do.',
  );
  // validate nhận giá trị đã trim
  assert.equal(confirmInputError({ label: 'Lý do', validate }, '  ok  '), null);
  assert.equal(confirmInputError({ label: 'Lý do', validate }, '  bad  '), 'không hợp lệ');
  // null khi không có input
  assert.equal(confirmInputError(undefined, 'bất kỳ'), null);
  // null khi hợp lệ và không validate
  assert.equal(confirmInputError({ label: 'Ghi chú' }, 'x'), null);
});

test('confirmInputError: maxLength không áp cho datetime-local', () => {
  // Chỉ kiểm tra maxLength attribute qua markup: datetime-local → undefined maxLength
  const withDt = renderToStaticMarkup(
    <ConfirmDialog
      title="T"
      message="M"
      confirmLabel="OK"
      input={{ label: 'Hạn', type: 'datetime-local', maxLength: 10 }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  // maxLength không được render khi type=datetime-local
  assert.doesNotMatch(withDt, /maxlength/i);

  const withText = renderToStaticMarkup(
    <ConfirmDialog
      title="T"
      message="M"
      confirmLabel="OK"
      input={{ label: 'Chú thích', maxLength: 50 }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  assert.match(withText, /maxlength="50"/i);
});

test('notices float above the page so they never shift the table', () => {
  const html = renderToStaticMarkup(<TableNotice tone="success" message="Đã lưu." onClose={() => {}} />);
  const className = html.match(/<div role="status" class="([^"]+)"/)?.[1] ?? '';
  const classes = className.split(/\s+/);
  assert.ok(classes.includes('fixed'), 'notice is taken out of the document flow');
  assert.ok(classes.includes('z-[70]'), 'notice stays above everything inside the page or its dialog');
  assert.ok(classes.includes('shadow-lg'), 'a floating notice needs a shadow to read as a layer');
});
