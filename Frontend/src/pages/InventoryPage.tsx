import { Card } from '../components/Card';

export default function InventoryPage() {
  return (
    <div>
      <h1 className="mb-6 text-2xl">Inventory</h1>
      <Card>
        <p className="text-ink/70">
          Consumables and stock tracking (detergent, hangers, poly covers, etc). Not yet in AGENTS.md — scope and a
          Mongoose model land once requirements are confirmed.
        </p>
      </Card>
    </div>
  );
}
