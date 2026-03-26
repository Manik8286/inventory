import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, CheckCircle, Archive, Wrench, Users, ShieldCheck } from 'lucide-react';
import { getAssets } from '../services/assets';
import { getPeople } from '../services/people';
import StatusBadge from '../components/StatusBadge';
import ComplianceBadge from '../components/ComplianceBadge';

const TYPE_LABELS = {
  mac: 'Mac',
  windows: 'Windows PC',
  printer: 'Printer',
  mfa_key: 'MFA Key',
  monitor: 'Monitor',
  tablet: 'Tablet',
  phone: 'Phone',
  other: 'Other',
};

export default function Dashboard() {
  const [assets, setAssets] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([getAssets(), getPeople()]).then(([a, p]) => {
      setAssets(a);
      setPeople(p);
      setLoading(false);
    });
  }, []);

  const stats = {
    total: assets.length,
    active: assets.filter((a) => a.status === 'active').length,
    inStock: assets.filter((a) => a.status === 'in_stock').length,
    inRepair: assets.filter((a) => a.status === 'in_repair').length,
    assigned: assets.filter((a) => a.assignedTo).length,
  };

  const agentAssets = assets.filter((a) => a.compliance);
  const complianceStats = {
    compliant:     agentAssets.filter((a) => a.compliance?.overall === 'compliant').length,
    warning:       agentAssets.filter((a) => a.compliance?.overall === 'warning').length,
    non_compliant: agentAssets.filter((a) => a.compliance?.overall === 'non_compliant').length,
  };

  const byType = Object.entries(
    assets.reduce((acc, a) => {
      acc[a.type] = (acc[a.type] || 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => b[1] - a[1]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-500 mt-1">Overview of your organisation's assets</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Total Assets', value: stats.total, icon: Package, color: 'bg-indigo-50 text-indigo-600' },
          { label: 'Active', value: stats.active, icon: CheckCircle, color: 'bg-green-50 text-green-600' },
          { label: 'In Stock', value: stats.inStock, icon: Archive, color: 'bg-blue-50 text-blue-600' },
          { label: 'In Repair', value: stats.inRepair, icon: Wrench, color: 'bg-amber-50 text-amber-600' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
            <div className={`inline-flex p-2.5 rounded-lg ${color} mb-3`}>
              <Icon size={20} />
            </div>
            <p className="text-2xl font-bold text-gray-900">{value}</p>
            <p className="text-sm text-gray-500 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Compliance row — only shown if any agent-managed devices exist */}
      {agentAssets.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 mb-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck size={18} className="text-indigo-600" />
            <h2 className="font-semibold text-gray-900">Compliance Overview</h2>
            <span className="text-xs text-gray-400 ml-1">({agentAssets.length} agent-managed devices)</span>
          </div>
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Compliant',     value: complianceStats.compliant,     status: 'compliant',     bar: 'bg-green-500' },
              { label: 'Warning',       value: complianceStats.warning,       status: 'warning',       bar: 'bg-amber-400' },
              { label: 'Non-Compliant', value: complianceStats.non_compliant, status: 'non_compliant', bar: 'bg-red-500' },
            ].map(({ label, value, status, bar }) => (
              <div key={status} className="text-center">
                <p className="text-2xl font-bold text-gray-900">{value}</p>
                <div className="flex justify-center mt-1 mb-1.5">
                  <ComplianceBadge status={value > 0 ? status : 'unknown'} size="sm" />
                </div>
                <div className="w-full bg-gray-100 rounded-full h-1.5">
                  <div
                    className={`${bar} rounded-full h-1.5 transition-all`}
                    style={{ width: `${agentAssets.length > 0 ? (value / agentAssets.length) * 100 : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* By type */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <h2 className="font-semibold text-gray-900 mb-4">Assets by Type</h2>
          <div className="space-y-3">
            {byType.length === 0 && (
              <p className="text-sm text-gray-400">No assets yet</p>
            )}
            {byType.map(([type, count]) => (
              <div key={type} className="flex items-center justify-between">
                <span className="text-sm text-gray-600">{TYPE_LABELS[type] || type}</span>
                <div className="flex items-center gap-2">
                  <div className="w-24 bg-gray-100 rounded-full h-1.5">
                    <div
                      className="bg-indigo-500 rounded-full h-1.5"
                      style={{ width: `${stats.total > 0 ? (count / stats.total) * 100 : 0}%` }}
                    />
                  </div>
                  <span className="text-sm font-medium text-gray-900 w-5 text-right">{count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* People summary */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900">People</h2>
            <Link to="/people" className="text-indigo-600 text-sm hover:underline">View all</Link>
          </div>
          <div className="flex items-center gap-3 mb-4">
            <div className="bg-blue-50 p-3 rounded-lg">
              <Users size={20} className="text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{people.length}</p>
              <p className="text-sm text-gray-500">Team members</p>
            </div>
          </div>
          <div className="border-t pt-4 space-y-1">
            <p className="text-sm text-gray-600">
              <span className="font-semibold text-gray-900">{stats.assigned}</span> assets assigned
            </p>
            <p className="text-sm text-gray-600">
              <span className="font-semibold text-gray-900">{stats.total - stats.assigned}</span> assets unassigned
            </p>
          </div>
        </div>

        {/* Recent assets */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900">Recent Assets</h2>
            <Link to="/assets" className="text-indigo-600 text-sm hover:underline">View all</Link>
          </div>
          <div className="space-y-2">
            {assets.length === 0 && (
              <p className="text-sm text-gray-400">No assets yet</p>
            )}
            {assets.slice(0, 5).map((asset) => (
              <Link
                key={asset.id}
                to={`/assets/${asset.id}`}
                className="flex items-center justify-between -mx-2 px-2 py-1.5 rounded-lg hover:bg-gray-50"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{asset.name}</p>
                  <p className="text-xs text-gray-500">{TYPE_LABELS[asset.type] || asset.type}</p>
                </div>
                <StatusBadge status={asset.status} />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
