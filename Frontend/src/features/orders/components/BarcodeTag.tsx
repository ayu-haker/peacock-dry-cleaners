import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { formatTagDateRange } from '../../../lib/datetime';

interface BarcodeTagProps {
  storeName: string;
  /** Raw ISO pickup date string or Date. */
  pickupDate: string | Date;
  /** Raw ISO delivery date string or Date. */
  deliveryDate?: string | Date | null;
  /** Stable identifier encoded in the QR code — {storeCode}/{FY}/{orderSeq}-{garmentSeq}. */
  barcodeValue: string;
  serviceAbbr: string;
  itemName: string;
  /** 1-based position of this garment within the order. */
  position: number;
  /** Total garments in the order. */
  total: number;
  /** Challan number, same for every garment of this order — {storeCode}-{seq}, e.g. NL04-1. */
  challanNo: string;
  customerName: string;
  /** Add-ons tagged to this garment (e.g. Stain removal) — shown so the plant sees the extra work. */
  addons?: string[];
}

export function BarcodeTag({
  storeName,
  pickupDate,
  deliveryDate,
  barcodeValue,
  serviceAbbr,
  itemName,
  position,
  total,
  challanNo,
  customerName,
  addons,
}: BarcodeTagProps) {
  // QR as a data-URL <img>, not <canvas>: thermal print pipelines reliably print
  // an <img> but can drop a canvas (which also paints async). 96px for crisp
  // thermal contrast + 360° scanner readability.
  const [qrDataUrl, setQrDataUrl] = useState('');
  useEffect(() => {
    void QRCode.toDataURL(barcodeValue, {
      width: 96,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    }).then(setQrDataUrl);
  }, [barcodeValue]);

  // Fixed 3.5 cm width so it fits a thermal label roll.
  // Compact, scannable, zero wasted vertical space.
  return (
    <div className="w-[3.5cm] rounded border border-ink/20 bg-white p-1.5 text-center leading-tight print:mx-auto print:mb-[8mm] print:break-inside-avoid">
      <p className="text-[11px] font-bold uppercase tracking-tight text-ink">{storeName}</p>
      <p className="text-[9px] font-semibold text-ink/80">
        {formatTagDateRange(pickupDate, deliveryDate)}
      </p>

      {/* 2D QR Code: fast 360-degree scanning for 2D scanner / smartphone camera */}
      <div className="my-1 flex justify-center">
        {qrDataUrl ? <img src={qrDataUrl} alt="" className="h-24 w-24" /> : <div className="h-24 w-24" />}
      </div>

      <p className="mt-0.5 text-[11px] font-bold text-ink leading-tight">
        {serviceAbbr} - {itemName} {position}/{total}
      </p>
      {/* Add-ons for this garment. */}
      {addons && addons.length > 0 ? (
        <p className="text-[9px] font-bold break-words text-ink leading-tight">+ {addons.join(', ')}</p>
      ) : null}
      <p className="mt-0.5 text-[13px] font-extrabold text-ink leading-tight">Cn. : {challanNo}</p>
      <p className="text-[11px] font-bold text-ink leading-tight">{customerName}</p>
    </div>
  );
}
