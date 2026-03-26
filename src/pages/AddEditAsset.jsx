import { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { createAsset, getAsset, updateAsset } from '../services/assets';
import { useAuth } from '../contexts/AuthContext';

const TYPES = [
  { value: 'mac', label: 'Mac' },
  { value: 'windows', label: 'Windows PC' },
  { value: 'printer', label: 'Printer' },
  { value: 'mfa_key', label: 'MFA Key' },
  { value: 'monitor', label: 'Monitor' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'phone', label: 'Phone' },
  { value: 'other', label: 'Other' },
];

const STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'in_stock', label: 'In Stock' },
  { value: 'in_repair', label: 'In Repair' },
  { value: 'retired', label: 'Retired' },
];

const EMPTY = {
  name: '',
  type: 'mac',
  serialNumber: '',
  model: '',
  manufacturer: '',
  purchaseDate: '',
  warrantyExpiry: '',
  status: 'active',
  location: '',
  notes: '',
};

export default function AddEditAsset() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const isEdit = !!id;
  const [form, setForm] = useState(EMPTY);
  const [original, setOriginal] = useState(null);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isEdit) {
      getAsset(id).then((asset) => {
        setOriginal(asset);
        setForm({
          name: asset.name || '',
          type: asset.type || 'mac',
          serialNumber: asset.serialNumber || '',
          model: asset.model || '',
          manufacturer: asset.manufacturer || '',
          purchaseDate: asset.purchaseDate || '',
          warrantyExpiry: asset.warrantyExpiry || '',
          status: asset.status || 'active',
          location: asset.location || '',
          notes: asset.notes || '',
        });
        setLoading(false);
      });
    }
  }, [id, isEdit]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (isEdit) {
        await updateAsset(id, form, currentUser, original);
        navigate(`/assets/${id}`);
      } else {
        const newId = await createAsset(form, currentUser);
        navigate(`/assets/${newId}`);
      }
    } catch {
      setError('Failed to save asset. Please try again.');
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="p-8 max-w-2xl">
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 text-sm text-gray-500 mb-6">
        <Link to="/assets" className="hover:text-indigo-600">Assets</Link>
        {isEdit && (
          <>
            <ChevronRight size={14} />
            <Link to={`/assets/${id}`} className="hover:text-indigo-600">{original?.name}</Link>
          </>
        )}
        <ChevronRight size={14} />
        <span className="text-gray-900">{isEdit ? 'Edit' : 'New Asset'}</span>
      </div>

      <h1 className="text-2xl font-bold text-gray-900 mb-6">
        {isEdit ? `Edit ${original?.name}` : 'Add New Asset'}
      </h1>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-6">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Asset Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={set('name')}
              placeholder="e.g. MacBook Pro 14 — John's"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Type *</label>
            <select
              value={form.type}
              onChange={set('type')}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Status *</label>
            <select
              value={form.status}
              onChange={set('status')}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Serial Number</label>
            <input
              type="text"
              value={form.serialNumber}
              onChange={set('serialNumber')}
              placeholder="SN000123"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Model</label>
            <input
              type="text"
              value={form.model}
              onChange={set('model')}
              placeholder="MacBook Pro 14-inch"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Manufacturer</label>
            <input
              type="text"
              value={form.manufacturer}
              onChange={set('manufacturer')}
              placeholder="Apple"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Location</label>
            <input
              type="text"
              value={form.location}
              onChange={set('location')}
              placeholder="Office A, Desk 12"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Purchase Date</label>
            <input
              type="date"
              value={form.purchaseDate}
              onChange={set('purchaseDate')}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Warranty Expiry</label>
            <input
              type="date"
              value={form.warrantyExpiry}
              onChange={set('warrantyExpiry')}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <textarea
              value={form.notes}
              onChange={set('notes')}
              rows={3}
              placeholder="Any additional notes about this asset..."
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pt-5 mt-5 border-t border-gray-100">
          <button
            type="submit"
            disabled={saving}
            className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60 transition-colors"
          >
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Asset'}
          </button>
          <Link
            to={isEdit ? `/assets/${id}` : '/assets'}
            className="px-6 py-2.5 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
