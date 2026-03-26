import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Key, Copy, RefreshCw, Check, Terminal, ExternalLink, ShieldCheck, Mail } from 'lucide-react';
import { getSettings, saveSettings, generateApiKey, getFunctionBaseUrl } from '../services/settings';

export default function Settings() {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const functionBaseUrl = getFunctionBaseUrl();
  const checkinUrl = `${functionBaseUrl}/checkin`;

  useEffect(() => {
    getSettings().then((s) => {
      setSettings(s);
      setLoading(false);
    });
  }, []);

  async function handleGenerateKey() {
    if (settings.apiKey && !window.confirm('Regenerating the API key will break any agents using the current key. Continue?')) return;
    setSaving(true);
    const newKey = generateApiKey();
    await saveSettings({ apiKey: newKey });
    setSettings((s) => ({ ...s, apiKey: newKey }));
    setSaving(false);
  }

  async function copy(text, setter) {
    await navigator.clipboard.writeText(text);
    setter(true);
    setTimeout(() => setter(false), 2000);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="p-8 max-w-3xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-500 mt-1">Configure your OrgInventory workspace</p>
      </div>

      {/* API Key */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="bg-indigo-50 p-2.5 rounded-lg">
            <Key size={18} className="text-indigo-600" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">Agent API Key</h2>
            <p className="text-sm text-gray-500">Authenticates device agents when they check in</p>
          </div>
        </div>

        {settings.apiKey ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
              <code className="flex-1 text-sm text-gray-800 font-mono break-all">{settings.apiKey}</code>
              <button
                onClick={() => copy(settings.apiKey, setCopiedKey)}
                className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                {copiedKey ? <Check size={13} className="text-green-600" /> : <Copy size={13} />}
                {copiedKey ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <button
              onClick={handleGenerateKey}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors disabled:opacity-60"
            >
              <RefreshCw size={14} className={saving ? 'animate-spin' : ''} />
              Regenerate Key
            </button>
            <p className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-lg">
              Regenerating the key will require re-deploying agents on all devices.
            </p>
          </div>
        ) : (
          <div>
            <p className="text-sm text-gray-500 mb-3">No API key generated yet. Generate one to enable device agents.</p>
            <button
              onClick={handleGenerateKey}
              disabled={saving}
              className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60 transition-colors"
            >
              <Key size={15} />
              {saving ? 'Generating...' : 'Generate API Key'}
            </button>
          </div>
        )}
      </div>

      {/* Endpoint URL */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="bg-green-50 p-2.5 rounded-lg">
            <Terminal size={18} className="text-green-600" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">Agent Endpoint</h2>
            <p className="text-sm text-gray-500">The URL agents POST device data to</p>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 mb-3">
          <code className="flex-1 text-sm text-gray-800 font-mono break-all">{checkinUrl}</code>
          <button
            onClick={() => copy(checkinUrl, setCopiedUrl)}
            className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            {copiedUrl ? <Check size={13} className="text-green-600" /> : <Copy size={13} />}
            {copiedUrl ? 'Copied!' : 'Copy'}
          </button>
        </div>
        <p className="text-xs text-gray-500">
          This URL is only active after deploying Firebase Cloud Functions. See{' '}
          <Link to="/agent" className="text-indigo-600 hover:underline">Agent Setup</Link> for deployment instructions.
        </p>
      </div>

      {/* Dell API Key */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="bg-blue-50 p-2.5 rounded-lg">
            <ShieldCheck size={18} className="text-blue-600" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">Dell Warranty API Key</h2>
            <p className="text-sm text-gray-500">Required to auto-check warranty for Dell devices</p>
          </div>
        </div>
        <input
          type="text"
          placeholder="Paste your Dell API key here"
          defaultValue={settings.dellApiKey || ''}
          onBlur={async (e) => {
            if (e.target.value !== (settings.dellApiKey || '')) {
              await saveSettings({ dellApiKey: e.target.value });
              setSettings((s) => ({ ...s, dellApiKey: e.target.value }));
            }
          }}
          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 mb-2"
        />
        <p className="text-xs text-gray-500">
          Get a free key at{' '}
          <a href="https://developer.dell.com" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline inline-flex items-center gap-0.5">
            developer.dell.com <ExternalLink size={10} />
          </a>
          {' '}→ Register → Create API Key (select Warranty API)
        </p>
      </div>

      {/* Email (SendGrid) */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="bg-purple-50 p-2.5 rounded-lg">
            <Mail size={18} className="text-purple-600" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">Email — SendGrid</h2>
            <p className="text-sm text-gray-500">Required to send installer files to new employees</p>
          </div>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">SendGrid API Key</label>
            <input
              type="text"
              placeholder="SG.xxxxxx..."
              defaultValue={settings.sendgridKey || ''}
              onBlur={async (e) => {
                if (e.target.value !== (settings.sendgridKey || '')) {
                  await saveSettings({ sendgridKey: e.target.value });
                  setSettings((s) => ({ ...s, sendgridKey: e.target.value }));
                }
              }}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">From Email Address</label>
            <input
              type="email"
              placeholder="it@yourcompany.com"
              defaultValue={settings.fromEmail || ''}
              onBlur={async (e) => {
                if (e.target.value !== (settings.fromEmail || '')) {
                  await saveSettings({ fromEmail: e.target.value });
                  setSettings((s) => ({ ...s, fromEmail: e.target.value }));
                }
              }}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <p className="text-xs text-gray-500">
            Free SendGrid account at{' '}
            <a href="https://sendgrid.com" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline inline-flex items-center gap-0.5">
              sendgrid.com <ExternalLink size={10} />
            </a>
            {' '}→ 100 emails/day free. The From address must be verified in SendGrid.
          </p>
        </div>
      </div>

      {/* Deploy instructions */}
      <div className="bg-slate-50 rounded-xl border border-slate-200 p-6">
        <h2 className="font-semibold text-gray-900 mb-3">Deploy Cloud Functions</h2>
        <p className="text-sm text-gray-600 mb-4">Run these commands to deploy the agent API endpoint:</p>
        <div className="space-y-2">
          {[
            'npm install -g firebase-tools',
            'firebase login',
            'cd functions && npm install && cd ..',
            'firebase deploy --only functions',
          ].map((cmd) => (
            <div key={cmd} className="bg-slate-900 text-green-400 font-mono text-sm px-4 py-2.5 rounded-lg">
              $ {cmd}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
