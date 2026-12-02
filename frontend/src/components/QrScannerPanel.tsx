import QrScanner from 'qr-scanner';
import { useEffect, useRef, useState } from 'react';
import admin from '../pages/admin/admin.module.css';
import styles from '../pages/matrix.module.css';

/** Lector de QR con la cámara. El navegador solo la permite en HTTPS o localhost. */
export default function QrScannerPanel({ onResult }: { onResult: (data: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!video.current) return;
    const scanner = new QrScanner(video.current, (r) => onResult(r.data), {
      highlightScanRegion: true,
    });
    scanner
      .start()
      .catch(() => setError('No se pudo abrir la cámara. Revisa el permiso del navegador.'));
    return () => scanner.destroy();
  }, [onResult]);

  return (
    <div className={`${admin.panel} ${admin.stack}`} style={{ marginBottom: 22 }}>
      <p className="hint">Apunta la cámara al QR de la credencial del colaborador.</p>
      {error && (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      )}
      <video ref={video} className={styles.video} muted playsInline />
    </div>
  );
}
