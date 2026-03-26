const STATUS_STYLES = {
  active: 'bg-green-100 text-green-800',
  in_stock: 'bg-blue-100 text-blue-800',
  in_repair: 'bg-amber-100 text-amber-800',
  retired: 'bg-gray-100 text-gray-600',
};

const STATUS_LABELS = {
  active: 'Active',
  in_stock: 'In Stock',
  in_repair: 'In Repair',
  retired: 'Retired',
};

export default function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
        STATUS_STYLES[status] || 'bg-gray-100 text-gray-600'
      }`}
    >
      {STATUS_LABELS[status] || status}
    </span>
  );
}
