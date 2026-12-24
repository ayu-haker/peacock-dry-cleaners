import { useNavigate } from 'react-router-dom';
import { Card } from '../components/Card';
import { CustomerForm } from '../features/customers/components/CustomerForm';
import * as customersApi from '../api/customers';
import type { CustomerInput } from '../api/customers';

export default function CustomerFormPage() {
  const navigate = useNavigate();

  async function handleCreate(input: CustomerInput) {
    const customer = await customersApi.createCustomer(input);
    // Straight into building their order — picking items from the price list.
    navigate(`/orders/new/${customer._id}`);
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl">Add Customer</h1>
        <button type="button" onClick={() => navigate('/customers')} className="text-sm font-medium text-ink/60 hover:text-ink">
          ← Back
        </button>
      </div>
      <Card>
        <CustomerForm onSubmit={handleCreate} submitLabel="Create & add order" />
      </Card>
    </div>
  );
}
