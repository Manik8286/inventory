import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Edit2, Trash2, ChevronRight, UserPlus, UserX, X, Wifi, ShieldCheck, CheckCircle2, XCircle, AlertTriangle, Package, Search } from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { getAsset, assignAsset, deleteAsset, updateAsset } from '../services/assets';
import { getPeople } from '../services/people';
import { getAssetAuditLogs } from '../services/auditLog';
import { getSettings, getFunctionBaseUrl } from '../services/settings';
import { getSoftwareInventory } from '../services/software';
import { useAuth } from '../contexts/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ComplianceBadge from '../components/ComplianceBadge';
import { decodeAppleSerial, isAppleDevice, isDellDevice } from '../utils/warrantyCheck';

const TYPE_LABELS = {
  mac: 'Mac', windows: 'Windows PC', printer: 'Printer',
  mfa_key: 'MFA Key', monitor: 'Monitor', tablet: 'Tablet',
  phone: 'Phone', other: 'Other',
};

const ACTION_STYLES = {
  created: 'bg-green-100 text-green-700',
  updated: 'bg-blue-100 text-blue-700',
  assigned: 'bg-indigo-100 text-indigo-700',
  unassigned: 'bg-orange-100 text-orange-700',
  deleted: 'bg-red-100 text-red-700',
  checkin: 'bg-teal-100 text-teal-700',
};

const FIELD_LABELS = {
  status: 'Status', name: 'Name', type: 'Type', serialNumber: 'Serial Number',
  model: 'Model', manufacturer: 'Manufacturer', location: 'Location',
  notes: 'Notes', purchaseDate: 'Purchase Date', warrantyExpiry: 'Warranty Expiry',
};

function formatTs(ts) {
  if (!ts) return '—';
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  return format(date, 'MMM d, yyyy HH:mm');
}

function timeAgo(ts) {
  if (!ts) return null;
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  return formatDistanceToNow(date, { addSuffix: true });
}

function describeLog(log) {
  switch (log.action) {
    case 'created': return 'Asset created';
    case 'deleted': return 'Asset deleted';
    case 'assigned': return `Assigned to ${log.newValue}`;
    case 'unassigned': return `Unassigned from ${log.previousValue}`;
    case 'checkin': return `Agent checkin — ${log.newValue}`;
    case 'updated':
      return log.field
        ? `${FIELD_LABELS[log.field] || log.field}: "${log.previousValue}" → "${log.newValue}"`
        : 'Updated';
    default: return log.action;
  }
}

export default function AssetDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [asset, setAsset] = useState(null);
  const [people, setPeople] = useState([]);
  const [logs, setLogs] = useState([]);
  const [software, setSoftware] = useState([]);
  const [softwareSearch, setSoftwareSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [warrantyChecking, setWarrantyChecking] = useState(false);
  const [warrantyResult, setWarrantyResult] = useState(null);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    Promise.all([
      getAsset(id),
      getPeople(),
      getAssetAuditLogs(id).catch(() => []),
      getSoftwareInventory(id).catch(() => []),
    ]).then(([a, p, l, sw]) => {
      console.log('asset raw:', a);
      console.log('software raw:', sw);
      setAsset(a);
      setPeople(p);
      setLogs(l);
      setSoftware(Array.isArray(sw) ? sw.filter((app) => app && app.name) : []);
      setLoading(false);
    }).catch((err) => {
      console.error('AssetDetail load error:', err);
      setLoadError(err?.message || 'Failed to load asset');
      setLoading(false);
    });
  }, [id]);

  async function handleAssign(person) {
    setAssigning(true);
    await assignAsset(id, person, currentUser);
    const [updated, newLogs] = await Promise.all([getAsset(id), getAssetAuditLogs(id)]);
    setAsset(updated);
    setLogs(newLogs);
    setAssigning(false);
    setShowAssignModal(false);
  }

  async function handleUnassign() {
    setAssigning(true);
    await assignAsset(id, null, currentUser);
    const [updated, newLogs] = await Promise.all([getAsset(id), getAssetAuditLogs(id)]);
    setAsset(updated);
    setLogs(newLogs);
    setAssigning(false);
  }

  async function handleDelete() {
    if (!window.confirm(`Delete "${asset.name}"? This cannot be undone.`)) return;
    setDeleting(true);
    await deleteAsset(id, currentUser);
    navigate('/assets');
  }

  async function handleCheckWarranty() {
    setWarrantyChecking(true);
    setWarrantyResult(null);
    try {
      if (isAppleDevice(asset)) {
        // Try serial decode first (pre-2021 12-char serials)
        const result = decodeAppleSerial(asset.serialNumber);
        if (result) {
          await updateAsset(id, { warrantyExpiry: result.warrantyExpiry }, currentUser, asset);
          setAsset((a) => ({ ...a, warrantyExpiry: result.warrantyExpiry }));
          setWarrantyResult({ success: true, ...result });
        } else if (asset.purchaseDate) {
          // Use purchase date + 1 year for newer Macs
          const expiry = new Date(asset.purchaseDate);
          expiry.setFullYear(expiry.getFullYear() + 1);
          const expiryStr = expiry.toISOString().split('T')[0];
          await updateAsset(id, { warrantyExpiry: expiryStr }, currentUser, asset);
          setAsset((a) => ({ ...a, warrantyExpiry: expiryStr }));
          setWarrantyResult({ success: true, warrantyExpiry: expiryStr, source: 'estimated', note: 'Estimated: 1 year from purchase date. AppleCare+ extends to 3 years.' });
        } else {
          // Open Apple coverage page for manual lookup
          window.open(`https://checkcoverage.apple.com/?sn=${encodeURIComponent(asset.serialNumber)}`, '_blank');
          setWarrantyResult({ success: false, message: 'Opened Apple Coverage Check in a new tab — copy the expiry date and update this asset manually, or set a Purchase Date to enable auto-estimation.' });
        }
      } else if (isDellDevice(asset)) {
        const settings = await getSettings();
        const resp = await fetch(`${getFunctionBaseUrl()}/checkWarranty`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: settings.apiKey, assetId: id }),
        });
        const data = await resp.json();
        if (data.success) {
          setAsset((a) => ({ ...a, warrantyExpiry: data.warrantyExpiry }));
          setWarrantyResult({ success: true, warrantyExpiry: data.warrantyExpiry, source: 'dell_api', note: 'Verified via Dell Warranty API.' });
        } else {
          setWarrantyResult({ success: false, message: data.message });
        }
      } else {
        setWarrantyResult({ success: false, message: `Automatic warranty check is not available for ${asset.manufacturer || 'this vendor'}. Please check manually on the vendor's support website.` });
      }
    } catch {
      setWarrantyResult({ success: false, message: 'Warranty check failed. Please try again.' });
    } finally {
      setWarrantyChecking(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  if (loadError) return <div className="p-8 text-red-500">Error: {loadError}</div>;
  if (!asset) return <div className="p-8 text-gray-500">Asset not found.</div>;

  function safeStr(val) {
    if (val == null) return '—';
    if (typeof val === 'string') return val || '—';
    if (typeof val === 'number') return String(val);
    if (val.toDate) {
      try { return format(val.toDate(), 'MMM d, yyyy'); } catch { return '—'; }
    }
    return '—';
  }

  function safeFormatDate(val) {
    if (!val) return '—';
    try {
      const d = val.toDate ? val.toDate() : new Date(val);
      return isNaN(d.getTime()) ? '—' : format(d, 'MMM d, yyyy');
    } catch { return '—'; }
  }

  const infoFields = [
    { label: 'Type', value: TYPE_LABELS[asset.type] || asset.type || '—' },
    { label: 'Serial Number', value: safeStr(asset.serialNumber) },
    { label: 'Model', value: safeStr(asset.model) },
    { label: 'Manufacturer', value: safeStr(asset.manufacturer) },
    { label: 'Location', value: safeStr(asset.location) },
    { label: 'Purchase Date', value: safeFormatDate(asset.purchaseDate) },
    { label: 'Warranty Expiry', value: safeFormatDate(asset.warrantyExpiry) },
    { label: 'Added by', value: safeStr(asset.createdByEmail) },
  ];

  // Agent-collected fields — only show if present (string values only)
  const agentFields = [
    { label: 'OS Version', value: asset.osVersion },
    { label: 'CPU', value: asset.cpu },
    { label: 'RAM', value: asset.ram },
    { label: 'IP Address', value: asset.ipAddress },
    { label: 'MAC Address', value: asset.macAddress },
    { label: 'Logged-in User', value: asset.currentUser },
  ].filter((f) => f.value && typeof f.value === 'string');

  const hasAgentData = agentFields.length > 0 || asset.lastSeen;

  return (
    <div className="p-8 max-w-5xl">
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 text-sm text-gray-500 mb-6">
        <Link to="/assets" className="hover:text-indigo-600">Assets</Link>
        <ChevronRight size={14} />
        <span className="text-gray-900 font-medium">{asset.name}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{asset.name}</h1>
          <div className="flex items-center gap-3 mt-2">
            <StatusBadge status={asset.status} />
            {hasAgentData && (
              <span className="inline-flex items-center gap-1 text-xs text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full font-medium">
                <Wifi size={11} />
                Agent managed
              </span>
            )}
            <span className="text-sm text-gray-400">Added {formatTs(asset.createdAt)}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {asset.serialNumber && (
            <button
              onClick={handleCheckWarranty}
              disabled={warrantyChecking}
              className="flex items-center gap-2 px-4 py-2 border border-green-300 text-green-700 rounded-lg text-sm font-medium hover:bg-green-50 transition-colors disabled:opacity-60"
            >
              <ShieldCheck size={14} className={warrantyChecking ? 'animate-spin' : ''} />
              {warrantyChecking ? 'Checking...' : 'Check Warranty'}
            </button>
          )}
          <Link
            to={`/assets/${id}/edit`}
            className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            <Edit2 size={14} />
            Edit
          </Link>
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 transition-colors disabled:opacity-60"
          >
            <Trash2 size={14} />
            Delete
          </button>
        </div>
      </div>

      {/* Warranty result banner */}
      {warrantyResult && (
        <div className={`flex items-start gap-3 px-4 py-3 rounded-xl mb-6 text-sm ${warrantyResult.success ? 'bg-green-50 border border-green-200 text-green-800' : 'bg-amber-50 border border-amber-200 text-amber-800'}`}>
          <ShieldCheck size={16} className="flex-shrink-0 mt-0.5" />
          <div>
            {warrantyResult.success ? (
              <>
                <p className="font-semibold">Warranty updated — expires {warrantyResult.warrantyExpiry}</p>
                {warrantyResult.note && <p className="text-xs mt-0.5 opacity-80">{warrantyResult.note}</p>}
              </>
            ) : (
              <p>{warrantyResult.message}</p>
            )}
          </div>
          <button onClick={() => setWarrantyResult(null)} className="ml-auto opacity-60 hover:opacity-100"><X size={14} /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: details + agent data + history */}
        <div className="lg:col-span-2 space-y-6">
          {/* Details */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <h2 className="font-semibold text-gray-900 mb-4">Asset Details</h2>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
              {infoFields.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">{label}</dt>
                  <dd className="text-sm text-gray-900">{value}</dd>
                </div>
              ))}
            </dl>
            {asset.notes && (
              <div className="mt-4 pt-4 border-t">
                <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Notes</dt>
                <dd className="text-sm text-gray-700 whitespace-pre-wrap">{asset.notes}</dd>
              </div>
            )}
          </div>

          {/* Agent live data */}
          {hasAgentData && (
            <div className="bg-white rounded-xl border border-teal-200 shadow-sm p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                  <Wifi size={16} className="text-teal-600" />
                  Live Device Info
                </h2>
                {asset.lastSeen && (
                  <span className="text-xs text-gray-500">
                    Last seen {timeAgo(asset.lastSeen)}
                  </span>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
                {agentFields.map(({ label, value }) => (
                  <div key={label}>
                    <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">{label}</dt>
                    <dd className="text-sm text-gray-900 font-mono">{value}</dd>
                  </div>
                ))}
                {asset.lastSeen && (
                  <div>
                    <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Last Checkin</dt>
                    <dd className="text-sm text-gray-900">{formatTs(asset.lastSeen)}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {/* Compliance */}
          {asset.compliance && (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                  <ShieldCheck size={16} className="text-indigo-600" />
                  Compliance Status
                </h2>
                <ComplianceBadge status={asset.compliance.overall} />
              </div>
              <div className="space-y-2">
                {Object.entries(asset.compliance.checks || {}).map(([key, check]) => {
                  const icon =
                    check.status === 'pass' ? <CheckCircle2 size={15} className="text-green-500 flex-shrink-0" /> :
                    check.status === 'fail' ? <XCircle size={15} className="text-red-500 flex-shrink-0" /> :
                    <AlertTriangle size={15} className="text-amber-500 flex-shrink-0" />;
                  return (
                    <div key={key} className="flex items-center gap-3 py-2 border-b border-gray-50 last:border-0">
                      {icon}
                      <span className="text-sm text-gray-700 flex-1">{check.label}</span>
                      <span className={`text-xs font-medium capitalize ${
                        check.status === 'pass' ? 'text-green-600' :
                        check.status === 'fail' ? 'text-red-600' : 'text-amber-600'
                      }`}>{check.status}</span>
                    </div>
                  );
                })}
              </div>
              {asset.compliance.evaluatedAt && (
                <p className="text-xs text-gray-400 mt-3">
                  Last evaluated {timeAgo(new Date(asset.compliance.evaluatedAt))}
                </p>
              )}
            </div>
          )}

          {/* Software Inventory */}
          {software.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                  <Package size={16} className="text-purple-600" />
                  Installed Software
                  <span className="text-xs font-normal text-gray-400">({software.length})</span>
                </h2>
              </div>
              <div className="relative mb-3">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search apps..."
                  value={softwareSearch}
                  onChange={(e) => setSoftwareSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-gray-50">
                {software
                  .filter((app) => !softwareSearch || app?.name?.toLowerCase().includes(softwareSearch.toLowerCase()))
                  .map((app, i) => (
                    <div key={i} className="flex items-center justify-between py-2 px-1">
                      <span className="text-sm text-gray-800">{app.name}</span>
                      {app.version && <span className="text-xs text-gray-400 ml-2 shrink-0">{app.version}</span>}
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* History */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <h2 className="font-semibold text-gray-900 mb-4">History</h2>
            {logs.length === 0 ? (
              <p className="text-sm text-gray-400">No history available.</p>
            ) : (
              <div className="space-y-4">
                {logs.map((log) => (
                  <div key={log.id} className="flex gap-3">
                    <div className="flex-shrink-0 pt-0.5">
                      <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${ACTION_STYLES[log.action] || 'bg-gray-100 text-gray-600'}`}>
                        {log.action}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-700">{describeLog(log)}</p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {log.performedByEmail} · {formatTs(log.performedAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: assignment */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 h-fit">
          <h2 className="font-semibold text-gray-900 mb-4">Assignment</h2>
          {asset.assignedTo ? (
            <div>
              <div className="flex items-center gap-3 bg-gray-50 rounded-lg p-3 mb-3">
                <div className="w-9 h-9 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700 font-semibold text-sm flex-shrink-0">
                  {asset.assignedToName?.[0]?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-gray-900 text-sm truncate">{asset.assignedToName}</p>
                  {asset.assignedAt && (
                    <p className="text-xs text-gray-500">Since {formatTs(asset.assignedAt)}</p>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowAssignModal(true)}
                  disabled={assigning}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 transition-colors disabled:opacity-60"
                >
                  <UserPlus size={13} />
                  Reassign
                </button>
                <button
                  onClick={handleUnassign}
                  disabled={assigning}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 border border-red-200 text-red-600 rounded-lg text-xs font-medium hover:bg-red-50 transition-colors disabled:opacity-60"
                >
                  <UserX size={13} />
                  Unassign
                </button>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-sm text-gray-400 mb-3">Not assigned to anyone</p>
              <button
                onClick={() => setShowAssignModal(true)}
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 text-white px-3 py-2.5 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition-colors"
              >
                <UserPlus size={15} />
                Assign Asset
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Assign Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-900">Select Person</h3>
              <button onClick={() => setShowAssignModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            <div className="space-y-1 max-h-72 overflow-y-auto">
              {people.filter((p) => p.active).length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-6">
                  No people added yet.{' '}
                  <Link to="/people" className="text-indigo-600 hover:underline">Add people first.</Link>
                </p>
              ) : (
                people.filter((p) => p.active).map((person) => (
                  <button
                    key={person.id}
                    onClick={() => handleAssign(person)}
                    disabled={assigning}
                    className="w-full flex items-center gap-3 p-3 rounded-lg hover:bg-indigo-50 text-left disabled:opacity-60 transition-colors"
                  >
                    <div className="w-9 h-9 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700 font-semibold text-sm flex-shrink-0">
                      {person.name[0].toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 text-sm">{person.name}</p>
                      <p className="text-xs text-gray-500 truncate">{person.department || person.email || 'No department'}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
