import { Card } from '../components/Card';

export default function PackagesPage() {
  return (
    <div>
      <h1 className="mb-6 text-2xl">Packages</h1>
      <Card>
        <p className="text-ink/70">
          Kg-based packages with validity — sale and redemption as separate transactions (AGENTS.md §6). Backend
          model exists (Package, PackageRedemption); sale/redeem UI lands in Phase 3.
        </p>
      </Card>
    </div>
  );
}
