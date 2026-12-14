import React, { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { apiClient, tokenStorage } from '../services/api/client';

interface ExportButtonProps {
  /** Button label text */
  label: string;
  /**
   * Full API path to fetch the blob from (e.g. "/reports/export.xlsx").
   * Mutually exclusive with `fetchUrl`.
   */
  path?: string;
  /** Query parameters to append to the path request. */
  params?: Record<string, string | number | boolean | undefined>;
  /**
   * Fully-qualified fetch URL. Use when path routing is not suitable.
   * Mutually exclusive with `path`.
   */
  fetchUrl?: string;
  /** Downloaded filename (e.g. "bao-cao-2026-12.xlsx") */
  filename: string;
  className?: string;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * ExportButton — Tải xuống tệp từ API (blob).
 *
 * Sử dụng apiClient để fetch, sau đó trigger tải xuống qua createObjectURL.
 */
export const ExportButton: React.FC<ExportButtonProps> = ({
  label,
  path,
  params,
  fetchUrl,
  filename,
  className = '',
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(tokenStorage.getSessionVersion());

  const handleExport = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      let blob: Blob;
      if (fetchUrl) {
        const response = await fetch(fetchUrl, {
          headers: { Authorization: `Bearer ${tokenStorage.getAccessToken() ?? ''}` },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        blob = await response.blob();
      } else if (path) {
        blob = await apiClient.get<Blob>(path, { params, responseType: 'blob' });
      } else {
        throw new Error('Thiếu path hoặc fetchUrl');
      }
      if (version.current === tokenStorage.getSessionVersion()) {
        download(blob, filename);
      }
    } catch {
      setError('Không xuất được tệp. Kiểm tra kết nối và thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={busy}
        onClick={handleExport}
        className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" />
        {busy ? 'Đang xuất...' : label}
      </button>
      {error && <span className="text-xs text-red-500">{error}</span>}
    </div>
  );
};
