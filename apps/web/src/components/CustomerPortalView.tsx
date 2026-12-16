import React, { useCallback, useEffect, useState } from 'react';
import { Globe, Search, AlertCircle, Package, FileText, PackageCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { hasWebPermission } from '../services/permissions';
import { portalScope } from '../services/customer-scope';
import { portalService } from '../services/api/portal.service';

type PortalTab = 'CONTAINERS' | 'INVOICES' | 'RELEASE_ORDERS';

const TAB_LABELS: Record<PortalTab, string> = {
  CONTAINERS: 'Container',
  INVOICES: 'Hóa đơn',
  RELEASE_ORDERS: 'Lệnh xuất',
};

export const CustomerPortalView: React.FC = () => {
  const { currentUser } = useApp();
  const can = (p: string) => hasWebPermission(currentUser, p);
  // Customer accounts only ever see their own consignee; staff look one up by id.
  const scope = portalScope(currentUser);

  const [activeTab, setActiveTab] = useState<PortalTab>('CONTAINERS');
  const [searchedId, setSearchedId] = useState('');
  const [inputId, setInputId] = useState('');
  const consigneeId = scope.kind === 'customer' ? scope.consigneeId : scope.kind === 'staff' ? searchedId : '';

  const [data, setData] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!consigneeId) return;
    setLoading(true);
    setError(null);
    try {
      const params = { consigneeId, page: 1, pageSize: 50 };
      let res: { data: unknown[] };
      if (activeTab === 'CONTAINERS') {
        res = (await portalService.getContainers(params)) as { data: unknown[] };
      } else if (activeTab === 'INVOICES') {
        res = (await portalService.getInvoices(params)) as { data: unknown[] };
      } else {
        res = (await portalService.getReleaseOrders(params)) as { data: unknown[] };
      }
      setData((res as { data: unknown[] }).data ?? []);
    } catch {
      setError(
        scope.kind === 'staff'
          ? 'Không tải được dữ liệu. Kiểm tra mã chủ hàng và thử lại.'
          : 'Không tải được dữ liệu. Vui lòng thử lại sau.',
      );
    } finally {
      setLoading(false);
    }
  }, [consigneeId, activeTab, scope.kind]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchedId(inputId.trim());
  };

  const containers = activeTab === 'CONTAINERS' ? (data as Array<Record<string, unknown>>) : [];
  const invoices = activeTab === 'INVOICES' ? (data as Array<Record<string, unknown>>) : [];
  const releaseOrders = activeTab === 'RELEASE_ORDERS' ? (data as Array<Record<string, unknown>>) : [];

  if (!can('portal.read')) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-slate-500">
        <AlertCircle className="w-10 h-10 text-rose-300" />
        <p className="text-base font-medium">Không có quyền truy cập</p>
        <p className="text-sm">Liên hệ quản trị viên để được cấp quyền portal.read.</p>
      </div>
    );
  }

  if (scope.kind === 'unlinked') {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-slate-500">
        <AlertCircle className="w-10 h-10 text-amber-400" />
        <p className="text-base font-medium">Tài khoản chưa được liên kết với chủ hàng</p>
        <p className="text-sm">Vui lòng liên hệ quản trị viên để liên kết tài khoản trước khi dùng cổng khách hàng.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="page-heading">
        <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
          <Globe className="w-5 h-5 text-blue-600" />
          <span>Cổng thông tin khách hàng</span>
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          {scope.kind === 'customer'
            ? 'Tình trạng container, hóa đơn và lệnh xuất hàng của chủ hàng được liên kết với tài khoản.'
            : 'Tra cứu tình trạng container, hóa đơn và lệnh xuất hàng theo mã chủ hàng.'}
        </p>
      </div>

      {/* Consignee ID search (staff only) */}
      {scope.kind === 'staff' && (
        <form onSubmit={handleSearch} className="flex items-center gap-2 max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Nhập mã chủ hàng (UUID)..."
              value={inputId}
              onChange={(e) => setInputId(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Tra cứu
          </button>
        </form>
      )}

      {/* Tabs */}
      {consigneeId && (
        <>
          <div className="flex border-b border-slate-200 gap-1">
            {(Object.keys(TAB_LABELS) as PortalTab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 text-xs font-semibold transition-colors ${
                  activeTab === tab
                    ? 'border-b-2 border-blue-600 text-blue-700'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {TAB_LABELS[tab]}
              </button>
            ))}
          </div>

          {/* Error */}
          {error && (
            <div className="text-sm text-rose-600 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" /> {error}
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="text-sm text-slate-400 py-8 text-center">Đang tải...</div>
          )}

          {/* Content */}
          {!loading && !error && (
            <>
              {/* Containers tab */}
              {activeTab === 'CONTAINERS' && (
                containers.length === 0 ? (
                  <div className="text-sm text-slate-400 py-12 text-center flex flex-col items-center gap-2">
                    <Package className="w-10 h-10 text-slate-200" />
                    Không có container nào.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-full text-xs divide-y divide-slate-100">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Số container</th>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Loại</th>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Trạng thái</th>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Nhập bãi</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-50">
                        {containers.map((c) => (
                          <tr key={String(c['id'])} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-mono font-semibold">
                              {String((c['container'] as Record<string, unknown>)?.['containerNumber'] ?? c['id'])}
                            </td>
                            <td className="px-4 py-2.5 text-slate-500">
                              {String((c['container'] as Record<string, unknown>)?.['isoCode'] ?? '—')}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">{String(c['state'] ?? '—')}</td>
                            <td className="px-4 py-2.5 text-slate-500">
                              {c['gateInAt'] ? new Date(String(c['gateInAt'])).toLocaleDateString('vi-VN') : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {/* Invoices tab */}
              {activeTab === 'INVOICES' && (
                invoices.length === 0 ? (
                  <div className="text-sm text-slate-400 py-12 text-center flex flex-col items-center gap-2">
                    <FileText className="w-10 h-10 text-slate-200" />
                    Không có hóa đơn nào.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-full text-xs divide-y divide-slate-100">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Mã hóa đơn</th>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Trạng thái</th>
                          <th className="px-4 py-2.5 text-right text-slate-500 font-semibold">Tổng tiền</th>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Ngày phát hành</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-50">
                        {invoices.map((inv) => (
                          <tr key={String(inv['id'])} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-mono text-slate-800">{String(inv['invoiceNo'] ?? inv['id'])}</td>
                            <td className="px-4 py-2.5 text-slate-600">{String(inv['status'] ?? '—')}</td>
                            <td className="px-4 py-2.5 text-right font-semibold text-slate-800">
                              {inv['totalAmount']
                                ? Number(inv['totalAmount']).toLocaleString('vi-VN') + ' VND'
                                : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-slate-500">
                              {inv['issuedAt'] ? new Date(String(inv['issuedAt'])).toLocaleDateString('vi-VN') : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {/* Release orders tab */}
              {activeTab === 'RELEASE_ORDERS' && (
                releaseOrders.length === 0 ? (
                  <div className="text-sm text-slate-400 py-12 text-center flex flex-col items-center gap-2">
                    <PackageCheck className="w-10 h-10 text-slate-200" />
                    Không có lệnh xuất hàng nào.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-full text-xs divide-y divide-slate-100">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Mã lệnh</th>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Trạng thái</th>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Tham chiếu</th>
                          <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Ngày tạo</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-50">
                        {releaseOrders.map((ro) => (
                          <tr key={String(ro['id'])} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                              {String(ro['orderCode'] ?? ro['id'])}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">{String(ro['status'] ?? '—')}</td>
                            <td className="px-4 py-2.5 text-slate-500">{String(ro['referenceNumber'] ?? '—')}</td>
                            <td className="px-4 py-2.5 text-slate-500">
                              {ro['createdAt'] ? new Date(String(ro['createdAt'])).toLocaleDateString('vi-VN') : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}
            </>
          )}
        </>
      )}

      {!consigneeId && (
        <div className="text-sm text-slate-400 py-12 text-center flex flex-col items-center gap-2">
          <Globe className="w-10 h-10 text-slate-200" />
          Nhập mã chủ hàng để tra cứu thông tin.
        </div>
      )}
    </div>
  );
};
