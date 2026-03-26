import { useEffect, useState } from 'react';
import { Plus, Users, X, Edit2, Trash2, Package, Send, Check, AlertCircle } from 'lucide-react';
import { getPeople, createPerson, updatePerson, deletePerson } from '../services/people';
import { getAssetsByPerson } from '../services/assets';
import { getSettings, getFunctionBaseUrl } from '../services/settings';

const EMPTY = { name: '', email: '', department: '', employeeId: '' };

export default function People() {
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [assetCounts, setAssetCounts] = useState({});
  const [sendingTo, setSendingTo] = useState({}); // { personId: 'sending' | 'sent' | 'error' }
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    load();
    getSettings().then(setSettings);
  }, []);

  async function load() {
    const data = await getPeople();
    setPeople(data);
    setLoading(false);
    const counts = {};
    await Promise.all(
      data.map(async (p) => {
        const assets = await getAssetsByPerson(p.id);
        counts[p.id] = assets.length;
      })
    );
    setAssetCounts(counts);
  }

  function openAdd() {
    setEditing(null);
    setForm(EMPTY);
    setShowModal(true);
  }

  function openEdit(person) {
    setEditing(person);
    setForm({
      name: person.name || '',
      email: person.email || '',
      department: person.department || '',
      employeeId: person.employeeId || '',
    });
    setShowModal(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    if (editing) {
      await updatePerson(editing.id, form);
    } else {
      await createPerson(form);
    }
    await load();
    setSaving(false);
    setShowModal(false);
  }

  async function handleDelete(person) {
    if (!window.confirm(`Remove ${person.name} from the team?`)) return;
    await deletePerson(person.id);
    await load();
  }

  async function handleSendInstaller(person) {
    if (!settings?.sendgridKey) {
      alert('Please configure your SendGrid API key and From Email in Settings first.');
      return;
    }
    setSendingTo((s) => ({ ...s, [person.id]: 'sending' }));
    try {
      const resp = await fetch(`${getFunctionBaseUrl()}/sendInstaller`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: settings.apiKey, personName: person.name, personEmail: person.email }),
      });
      const data = await resp.json();
      if (!data.success) {
        setSendingTo((s) => ({ ...s, [person.id]: 'error' }));
        alert(`Failed to send installer: ${data.error || 'Unknown error'}`);
      } else {
        setSendingTo((s) => ({ ...s, [person.id]: 'sent' }));
      }
      setTimeout(() => setSendingTo((s) => { const n = { ...s }; delete n[person.id]; return n; }), 3000);
    } catch (err) {
      setSendingTo((s) => ({ ...s, [person.id]: 'error' }));
      alert(`Failed to send installer: ${err.message || 'Unknown error'}`);
      setTimeout(() => setSendingTo((s) => { const n = { ...s }; delete n[person.id]; return n; }), 3000);
    }
  }

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">People</h1>
          <p className="text-gray-500 mt-0.5">{people.length} team members</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition-colors"
        >
          <Plus size={16} />
          Add Person
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
          </div>
        ) : people.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-400">
            <Users size={32} className="mb-2" />
            <p className="text-sm">No team members added yet</p>
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Name</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Email</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Department</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Employee ID</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Assets</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {people.map((person) => (
                <tr key={person.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-700 text-sm font-semibold flex-shrink-0">
                        {person.name[0].toUpperCase()}
                      </div>
                      <span className="font-medium text-gray-900 text-sm">{person.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-sm text-gray-600">{person.email || '—'}</td>
                  <td className="px-4 py-3.5 text-sm text-gray-600">{person.department || '—'}</td>
                  <td className="px-4 py-3.5 text-sm text-gray-600 font-mono">{person.employeeId || '—'}</td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5 text-sm text-gray-600">
                      <Package size={14} className="text-gray-400" />
                      {assetCounts[person.id] ?? 0}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center justify-end gap-1">
                      {person.email && (() => {
                        const st = sendingTo[person.id];
                        return (
                          <button
                            onClick={() => handleSendInstaller(person)}
                            disabled={st === 'sending'}
                            title="Send installer to employee"
                            className={`p-1.5 rounded-lg transition-colors ${
                              st === 'sent'  ? 'text-green-600 bg-green-50' :
                              st === 'error' ? 'text-red-500 bg-red-50' :
                              'text-gray-400 hover:text-purple-600 hover:bg-purple-50'
                            }`}
                          >
                            {st === 'sent'    ? <Check size={14} /> :
                             st === 'error'   ? <AlertCircle size={14} /> :
                             st === 'sending' ? <Send size={14} className="animate-pulse" /> :
                             <Send size={14} />}
                          </button>
                        );
                      })()}
                      <button
                        onClick={() => openEdit(person)}
                        className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        onClick={() => handleDelete(person)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-semibold text-gray-900">{editing ? 'Edit Person' : 'Add Person'}</h3>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={set('name')}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={set('email')}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                <input
                  type="text"
                  value={form.department}
                  onChange={set('department')}
                  placeholder="Engineering, IT, HR..."
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Employee ID</label>
                <input
                  type="text"
                  value={form.employeeId}
                  onChange={set('employeeId')}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-indigo-600 text-white py-2.5 rounded-lg text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60 transition-colors"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Person'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 border border-gray-300 text-gray-700 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
