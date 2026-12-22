import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { ViewQueryContext } from '../context/useViewQueryState';
import type { Invoice, ServiceOrder, Tariff, TariffRule } from '../types';
import { BillingView } from './BillingView';

const invoice = (status: Invoice['status']): Invoice => ({
  id: `inv-${status}`, invoiceNo: `INV-${status}`, serviceOrderId: 'so-1', containerVisitId: 'v-1',
  containerNumber: 'UXTU7712012', consigneeName: 'Hòa Phát', issuedAt: '2026-12-22', dueAt: '2026-12-29',
  totalAmountVnd: 990000, paidAmountVnd: status === 'PAID' ? 990000 : 0, status,
});

const order = (status: ServiceOrder['status']): ServiceOrder => ({
  id: `so-${status}`, orderCode: `SO-${status}`, containerVisitId: 'v-1', containerNumber: 'UXTU7712012',
  consigneeName: 'Hòa Phát', totalAmountVnd: 250000, status, createdAt: '2026-12-22',
  items: [
    { id: 'i-1', serviceType: 'STORAGE', serviceName: 'Lưu bãi container', quantity: 1, unit: 'DAY', unitPriceVnd: 70000, amountVnd: 70000 },
    { id: 'i-2', serviceType: 'SHIFTING', serviceName: 'Đảo chuyển nội bãi', quantity: 1, unit: 'MOVE', unitPriceVnd: 180000, amountVnd: 180000 },
  ],
});

const tariff = (status: Tariff['status']): Tariff => ({
  id: `t-${status}`, name: `Biểu phí ${status}`, status, effectiveFrom: '2026-01-01', ruleIds: [],
});

const rule: TariffRule = {
  id: 'r-1', serviceType: 'LIFT_ON', serviceName: 'Tiếp nhận container', unitPriceVnd: 450000, unit: 'CONTAINER',
};

function render(section: 'INVOICES' | 'ORDERS' | 'TARIFFS'): string {
  const context = {
    currentUser: { id: 'billing', name: 'Billing', role: 'ADMIN', permissionCodes: ['*'] },
    containerVisits: [],
    serviceOrders: (['DRAFT', 'CONFIRMED', 'INVOICED', 'PAID', 'CANCELLED'] as const).map(order),
    invoices: (['UNPAID', 'PARTIALLY_PAID', 'PAID', 'VOID'] as const).map(invoice),
    payments: [],
    tariffRules: [rule],
    tariffs: (['DRAFT', 'ACTIVE', 'RETIRED'] as const).map(tariff),
    serviceTypes: [],
    resourceStatus: {},
    isLoading: false,
    previewServiceOrder: async () => ({ items: [], totalAmountVnd: 0 }),
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <ViewQueryContext.Provider value={{ view: 'billing', search: `section=${section}`, replaceSearch: () => undefined }}>
        <BillingView onNavigate={() => undefined} />
      </ViewQueryContext.Provider>
    </AppContext.Provider>,
  );
}

const shown = (html: string, text: string) => new RegExp(`>\\s*${text}\\s*<`).test(html);

test('invoice statuses read in Vietnamese instead of raw codes', () => {
  const html = render('INVOICES');
  for (const label of ['Chưa thanh toán', 'Thanh toán một phần', 'Đã thanh toán', 'Đã hủy']) {
    assert.ok(shown(html, label), `label: ${label}`);
  }
  for (const code of ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'VOID']) assert.ok(!shown(html, code), `raw code: ${code}`);
});

test('service order statuses and item units read in Vietnamese instead of raw codes', () => {
  const html = render('ORDERS');
  for (const label of ['Nháp', 'Đã xác nhận', 'Đã xuất hóa đơn', 'Đã thanh toán', 'Đã hủy', 'Ngày', 'Lượt']) {
    assert.ok(shown(html, label), `label: ${label}`);
  }
  for (const code of ['DRAFT', 'CONFIRMED', 'INVOICED', 'PAID', 'CANCELLED', 'DAY', 'MOVE']) {
    assert.ok(!shown(html, code), `raw code: ${code}`);
  }
});

test('tariff statuses and rule units read in Vietnamese instead of raw codes', () => {
  const html = render('TARIFFS');
  for (const label of ['Nháp', 'Đang áp dụng', 'Ngừng áp dụng', 'Container']) {
    assert.ok(shown(html, label), `label: ${label}`);
  }
  for (const code of ['DRAFT', 'ACTIVE', 'RETIRED', 'CONTAINER']) assert.ok(!shown(html, code), `raw code: ${code}`);
});
