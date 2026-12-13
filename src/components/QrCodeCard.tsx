// src/components/QrCodeCard.tsx
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';

interface QrCodeCardProps {
  url: string;
  tableNumber: number;
  size?: number;
  className?: string;
}

export function QrCodeCard({ url, tableNumber, size = 148, className = '' }: QrCodeCardProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    QRCode.toDataURL(url, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#0B1120',
        light: '#F8FAFC',
      },
      errorCorrectionLevel: 'M',
    })
      .then((generated) => {
        if (mounted) setDataUrl(generated);
      })
      .catch(() => {
        if (mounted) setDataUrl(null);
      });

    return () => {
      mounted = false;
    };
  }, [url, size]);

  return (
    <div
      className={`inline-flex items-center justify-center rounded-xl bg-[#F8FAFC] p-2 border border-white/10 ${className}`}
      style={{ width: size, height: size }}
    >
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR code for Table ${tableNumber}`}
          width={size - 16}
          height={size - 16}
          className="h-full w-full object-contain rounded-lg"
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-1 text-[#0B1120]/60">
          <QrCode className="h-8 w-8" />
          <span className="text-[11px] font-mono-tabular">Table {tableNumber}</span>
        </div>
      )}
    </div>
  );
}
