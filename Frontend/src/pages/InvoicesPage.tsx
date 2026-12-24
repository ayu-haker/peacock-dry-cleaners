import { Card } from '../components/Card';

export default function InvoicesPage() {
  return (
    <div>
      <h1 className="mb-6 text-2xl">Invoices</h1>
      <Card>
        <p className="text-ink/70">GST invoices (immutable once issued) land in Phase 2, alongside order intake and barcode tags.</p>
      </Card>
    </div>
  );
}
