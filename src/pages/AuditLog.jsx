import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import { format } from 'date-fns';
import { getAuditLogs } from '../services/auditLog';

const ACTION_STYLES = {
  created: 'bg-green-100 text-green-700',
  updated: 'bg-blue-100 text-blue-700',
  assigned: 'bg-indigo-100 text-indigo-700',
  unassigned: 'bg-orange-100 text-orange-700',
  deleted: 'bg-red-100 text-red-700',
};

const FIELD_LABELS = {
  status: 'Status',
  name: 'Name',
  type: 'Type',
  serialNumber: 'Serial Number',
  model: 'Model',
  manufacturer: 'Manufacturer',
  location: 'Location',
  notes: 'Notes',
  purchaseDate: 'Purchase Date',
  warrantyExpiry: 'Warranty Expiry',
};

function formatTs(ts) {
  if (!ts) return '—';
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  return format(date, 'MMM d, yyyy HH:mm');
}

function describeLog(log) {
  switch (log.action) {
    case 'created': return 'Asset created';
    case 'deleted': return 'Asset deleted';
    case 'assigned': return `Assigned to ${log.newValue}`;
    case 'unassigned': return `Unassigned from ${log.previousValue}`;
    case 'updated':
      return log.field
        ? `${FIELD_LABELS[log.field] || log.field}: "${log.previousValue}" → "${log.newValue}"`
        : 'Updated';
    default: return log.action;
  }
}

const ACTION_OPTIONS = ['all', 'created', 'updated', 'assigned', 'unassigned', 'deleted'];

export default function AuditLog() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    getAuditLogs(500).then((data) => {
      setLogs(data);
      setLoading(false);
    });
  }, []);

  const filtered = filter === 'all' ? logs : logs.filter((l) => l.action === filter);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Audit Log</h1>
          <p className="text-gray-500 mt-0.5">Complete history of all asset changes</p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          {ACTION_OPTIONS.map((a) => (
            <option key={a} value={a}>
              {a === 'all' ? 'All Actions' : a.charAt(0).toUpperCase() + a.slice(1)}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-400">
            <ClipboardList size={32} className="mb-2" />
            <p className="text-sm">No audit entries found</p>
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Action</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Asset</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Description</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">By</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3.5">
                    <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${ACTION_STYLES[log.action] || 'bg-gray-100 text-gray-600'}`}>
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    {log.action !== 'deleted' ? (
                      <Link to={`/assets/${log.assetId}`} className="text-sm text-indigo-600 hover:underline font-medium">
                        {log.assetName}
                      </Link>
                    ) : (
                      <span className="text-sm text-gray-500">{log.assetName}</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-sm text-gray-700 max-w-xs">{describeLog(log)}</td>
                  <td className="px-4 py-3.5 text-sm text-gray-500">{log.performedByEmail}</td>
                  <td className="px-4 py-3.5 text-sm text-gray-500 whitespace-nowrap">{formatTs(log.performedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {!loading && (
        <p className="text-xs text-gray-400 mt-2 text-right">
          {filtered.length} entr{filtered.length !== 1 ? 'ies' : 'y'}
        </p>
      )}
    </div>
  );
}
