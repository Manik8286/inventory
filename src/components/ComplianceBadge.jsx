export default function ComplianceBadge({ status, size = 'md' }) {
  const map = {
    compliant:     { label: 'Compliant',     class: 'bg-green-100 text-green-800' },
    non_compliant: { label: 'Non-Compliant', class: 'bg-red-100 text-red-800' },
    warning:       { label: 'Warning',       class: 'bg-amber-100 text-amber-800' },
    unknown:       { label: 'Unknown',       class: 'bg-gray-100 text-gray-600' },
  };

  const { label, class: cls } = map[status] || map.unknown;
  const sizeClass = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs font-semibold';

  return (
    <span className={`inline-flex items-center rounded-full font-medium ${sizeClass} ${cls}`}>
      {label}
    </span>
  );
}
