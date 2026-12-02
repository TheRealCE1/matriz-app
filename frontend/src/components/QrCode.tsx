import { Download } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useRef } from 'react';
import styles from '../pages/matrix.module.css';

/** QR de la credencial: abre el perfil del colaborador (pide iniciar sesión). */
export default function QrCode({ id }: { id: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const url = new URL(`personas/${id}`, document.baseURI).toString();
    void QRCode.toCanvas(canvas.current, url, { width: 150, margin: 1 });
  }, [id]);

  const download = () => {
    if (!canvas.current) return;
    const a = document.createElement('a');
    a.download = `qr-${id}.png`;
    a.href = canvas.current.toDataURL('image/png');
    a.click();
  };

  return (
    <div className={styles.qr}>
      <canvas ref={canvas} role="img" aria-label={`Código QR de la nómina ${id}`} />
      <button type="button" className="btn btn-sm" onClick={download}>
        <Download size={15} aria-hidden="true" /> Descargar QR
      </button>
    </div>
  );
}
