"use client";

import { useEffect, useRef, useState } from "react";
import { Keyboard } from "lucide-react";
import { num } from "./ui";

/**
 * Camera barcode scanner (UPC/EAN). Uses the ZXing decoder, which works in iPhone Safari and the
 * home-screen app (camera needs HTTPS). Falls back to typing the digits.
 */
export function BarcodeScanner({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [typed, setTyped] = useState("");
  const done = useRef(false);

  useEffect(() => {
    let controls: { stop: () => void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't open the camera.");
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import("@zxing/browser"),
          import("@zxing/library"),
        ]);
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.EAN_8]);
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
        if (cancelled || !videoRef.current) return;
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
          videoRef.current,
          (result) => {
            if (result && !done.current) {
              done.current = true;
              navigator.vibrate?.(40);
              controls?.stop();
              onCode(result.getText());
            }
          },
        );
        if (cancelled) controls.stop();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(/denied|NotAllowed|Permission/i.test(msg) ? "Camera access was blocked. Allow it in Settings → Safari → Camera, or type the code below." : msg);
      } finally {
        setStarting(false);
      }
    })();
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [onCode]);

  const digits = typed.replace(/\D/g, "");
  return (
    <div className="stack">
      {!error && (
        <div className="scanner">
          <video ref={videoRef} playsInline muted autoPlay />
          <div className="aim" />
          {starting && (
            <div className="ring-center">
              <span className="spinner" />
            </div>
          )}
        </div>
      )}
      {error && <div className="note danger">{error}</div>}
      <div className="small muted center">Point at the barcode — it scans on its own.</div>
      <div className="row">
        <div className="input-icon grow">
          <Keyboard />
          <input
            className="input num"
            inputMode="numeric"
            placeholder="Or type the barcode number"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && digits.length >= 8 && onCode(digits)}
          />
        </div>
        <button className="btn" disabled={digits.length < 8 || num(digits) == null} onClick={() => onCode(digits)}>
          Look up
        </button>
      </div>
    </div>
  );
}

/** Variants FDC might store a code under (UPC-A 12, EAN-13, GTIN-14). */
export function barcodeVariants(code: string): string[] {
  const d = code.replace(/\D/g, "");
  // USDA's branded data mostly stores GTIN-14 (zero-padded) — try that first, then shorter forms.
  const out = new Set<string>([d.padStart(14, "0"), d]);
  if (d.length === 13 && d.startsWith("0")) out.add(d.slice(1));
  if (d.length === 12) out.add("0" + d);
  return [...out];
}
