import { DateTime } from 'luxon';

export interface WhatsappOrderInput {
  orderId: string;
  orderRef: string;
  customerName: string;
  customerPhone: string;
  lines: Array<{ description: string; qty: number; lineTotal: number }>;
  totalPaise: number;
  amountPaidPaise?: number;
  paymentStatus?: string;
  expectedReadyAt?: Date | string | null;
  billToken: string;
  baseUrl?: string;
  upiId?: string;
  helpline?: string;
}

const DEFAULT_UPI_ID = process.env.PEACOCK_UPI_ID || 'namastelondonts4@okaxis';
const DEFAULT_HELPLINE = process.env.PEACOCK_HELPLINE || '7234081371';

export function buildWhatsappOrderMessage(input: WhatsappOrderInput): {
  message: string;
  whatsappUrl: string;
  billUrl: string;
} {
  const baseUrl = (input.baseUrl || process.env.PUBLIC_APP_URL || 'http://localhost:5173').replace(/\/$/, '');
  const billUrl = `${baseUrl}/bill/${input.orderId}?token=${encodeURIComponent(input.billToken)}`;

  const totalRs = Math.round((input.totalPaise || 0) / 100);
  const paidRs = Math.round((input.amountPaidPaise || 0) / 100);
  const dueRs = Math.max(0, totalRs - paidRs);
  const paymentLabel =
    input.paymentStatus === 'paid'
      ? `Paid (Rs ${totalRs})`
      : `Pending (Due: Rs ${dueRs})`;

  const estDate = input.expectedReadyAt
    ? DateTime.fromJSDate(new Date(input.expectedReadyAt)).setZone('Asia/Kolkata').toISODate()
    : DateTime.now().setZone('Asia/Kolkata').plus({ hours: 60 }).toISODate();

  const garmentLines =
    input.lines.length > 0
      ? input.lines
          .map((l, idx) => `${idx + 1}. ${l.qty}x ${l.description}: Rs ${Math.round(l.lineTotal / 100)}`)
          .join('\n')
      : '1. Garments to be counted at doorstep pickup';

  const upiId = input.upiId || DEFAULT_UPI_ID;
  const helpline = input.helpline || DEFAULT_HELPLINE;

  const message = [
    `Namaste ${input.customerName} ji,`,
    `Thank you for choosing Peacock Dry Cleaners! Your Order ${input.orderRef} is booked.`,
    '',
    'Garments:',
    garmentLines,
    '',
    `Total: Rs ${totalRs} | Est. Delivery: ${estDate}`,
    `Payment: ${paymentLabel} | UPI: ${upiId} | GPay: ${helpline}`,
    '',
    'Click below to view your Digital Bill, QR Code & Pay via UPI:',
    billUrl,
    '',
    `Need help? Call/WhatsApp: ${helpline}`,
    'Note: Item rates quoted at intake are provisional estimates. Final charges are subject to fabric, stain & work inspection by Peacock Dry Cleaners management.',
  ].join('\n');

  const digits = input.customerPhone.replace(/\D/g, '').slice(-10);
  const whatsappUrl = `https://wa.me/91${digits}?text=${encodeURIComponent(message)}`;

  return { message, whatsappUrl, billUrl };
}
